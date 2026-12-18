import csv
import io
import json
import os
import re
import sqlite3
import uuid
from contextlib import contextmanager

import academic
import retrieval

DB = os.getenv("REVIEW_DB", "data/review.sqlite")


class RecordError(ValueError):
    def __init__(self, status_code, message):
        self.status_code = status_code
        super().__init__(message)


@contextmanager
def db():
    c = sqlite3.connect(DB, timeout=30)
    c.row_factory = sqlite3.Row
    try:
        with c:
            yield c
    finally:
        c.close()


def reject(message):
    raise RecordError(422, message)


def norm(key, value):
    v = str(value or "").strip().lower()
    if key == "doi":
        return re.sub(r"^(https?://(dx\.)?doi.org/|doi:\s*)", "", v)
    return re.sub(r"v\d+$", "", re.sub(r"^(https?://arxiv.org/abs/|arxiv:\s*)", "", v))


def decode(c):
    return {
        x["id"]: json.loads(x["doc"]) for x in c.execute("select id,doc from records")
    }


PAPER_NOTES = {
    "headline": "Key takeaway",
    "body": "Summary",
    "Problem and method": "Problem and method",
    "methodology": "Research methods",
    "Contribution and finding": "Contribution and finding",
    "Limits and lineage": "Limitations",
    "State / controller": "State / controller",
    "Objective / horizon": "Objective / horizon",
    "Data / comparator": "Data / comparator",
    "Evaluation": "Evaluation",
}


def paper_sections(record):
    remaining = PAPER_NOTES.copy()
    sections = record.get("sections", [])
    if not isinstance(sections, list):
        reject("Paper sections must be an array")
    for section in sections:
        if not isinstance(section, dict) or not isinstance(section.get("heading"), str):
            reject("Each section needs a heading")
        if "field" in section:
            field = section["field"]
            if field in ("Resume point", "Themes"):
                continue
            if (
                not isinstance(field, str)
                or field not in remaining
                or "text" in section
            ):
                reject("Invalid or duplicate paper section reference")
            default = remaining.pop(field)
            if (field, section["heading"]) in {
                ("headline", "Headline"),
                ("Limits and lineage", "Limits and lineage"),
            }:
                section = dict(section, heading=default)
            yield dict(section, text=record.get(field, ""))
        elif isinstance(section.get("text"), str):
            yield section
        else:
            reject("Each section needs text")
    for field, heading in remaining.items():
        if record.get(field) and isinstance(record[field], str):
            yield dict(heading=heading, text=record[field], field=field)


CHECKPOINT_NOTE = re.compile(
    r"\nThemes: [^\n]+(?:\n[^\n:]+)?(?=\nEvaluation:)|"
    r"\nResume point: [\w-]+\. Full byline and source identity appear in the references;"
    r" detailed claim locators\s+remain in\s+evidence/[\w-]+\.json\."
)


def display_record(record):
    if not record:
        return record
    record = record.copy()
    record.pop("eras", None)
    if record.get("source") == REVIEW_SOURCE:
        record.pop("source", None)
        record.pop("page", None)
        if isinstance(record.get("body"), str):
            record["body"] = CHECKPOINT_NOTE.sub("", record["body"])
    if record.get("kind") == "paper":
        record.pop("Resume point", None)
        record.pop("Themes", None)
        if record.get("year") and isinstance(record.get("headline"), str):
            record["headline"] = record["headline"].removeprefix(f"{record['year']}: ")
        record["sections"] = list(paper_sections(record))
        for field in PAPER_NOTES:
            if isinstance(record.get(field), str):
                record.pop(field)
    return record


def save_sections(record, old):
    previous = display_record(old).get("sections", [])
    if record["sections"] == previous:
        record.pop("sections")
        return
    if not isinstance(record["sections"], list):
        reject("Paper sections must be an array")
    removed = {s["field"] for s in previous if "field" in s}
    for section in record["sections"]:
        if isinstance(section, dict) and "field" in section:
            field = section["field"]
            if (
                not isinstance(field, str)
                or field not in removed
                or not isinstance(section.get("text"), str)
            ):
                reject("Invalid paper section reference")
            removed.remove(field)
            text = section.pop("text")
            if field != "body" or text != CHECKPOINT_NOTE.sub("", old.get("body", "")):
                record[field] = text
    for field in removed:
        record[field] = ""


def search_body(record):
    visible = display_record(record)
    visible.pop("title", None)
    if visible.get("kind") == "paper":
        visible["sections"] = " ".join(
            s["heading"] + " " + s["text"] for s in visible["sections"]
        )
    return " ".join(map(str, visible.values()))


def refresh_search_index(c):
    for key, doc, body in c.execute(
        "select r.id, r.doc, ft.body from records r join ft on ft.id=r.id "
        "where json_extract(r.doc,'$.kind') in ('paper','relationship') or json_type(r.doc,'$.eras') is not null"
    ).fetchall():
        updated = search_body(json.loads(doc))
        if updated != body:
            c.execute("update ft set body=? where id=?", (updated, key))
            c.execute("update records set vector=null where id=?", (key,))


def write(c, r, source, locks):
    k = r["id"]
    if not r.get("title") or not r.get("kind"):
        reject("Title and kind required for " + k)
    if r.get("kind") == "relationship":
        if (
            not r.get("origin")
            or not r.get("target")
            or not r.get("relation")
            or r["origin"] == r["target"]
        ):
            reject("Provide two distinct endpoints and a relation")
        if not (r.get("body") or r.get("source")):
            reject("Add relationship evidence or a source")
    if r.get("year"):
        try:
            r["year"] = int(r["year"])
        except (TypeError, ValueError):
            reject("Invalid year")
        if not 1 <= r["year"] <= 9999:
            reject("Invalid year")
    for key in ("themes", "eras", "supports"):
        if key in r and not isinstance(r[key], list):
            reject(key + " must be an array")
    doc = json.dumps(r, ensure_ascii=False)
    body = search_body(r)
    c.execute(
        "insert or replace into records values(?,?,?,?,?,null)",
        (
            k,
            doc,
            json.dumps(list(locks)),
            norm("doi", r.get("doi")),
            norm("arxiv", r.get("arxiv")),
        ),
    )
    c.execute("delete from ft where id=?", (k,))
    c.execute("insert into ft values(?,?,?)", (k, r["title"], body))
    c.execute("insert into history(id,doc,source) values(?,?,?)", (k, doc, source))


def remove(c, k, source):
    for table in ("ft", "records", "conflicts"):
        c.execute(f"delete from {table} where id=?", (k,))
    c.execute("insert into history(id,doc,source) values(?,?,?)", (k, "null", source))


REVIEW_SOURCE = "Literature review"


def legacy_source(value):
    return (
        isinstance(value, str)
        and value.startswith("rl4ed_review_")
        and value.endswith(".pdf")
    )


def normalize_source(record):
    if not record or not legacy_source(record.get("source")):
        return
    record["source"] = REVIEW_SOURCE
    if record.get("id") not in ("page-119", "page-123", "review") or not isinstance(
        record.get("body"), str
    ):
        return
    body = re.sub(
        r"(?m)^(?:Research cutoff: [^\n]+|Version [\d.]+, established [^\n]+before primary-paper screening\.)\n",
        "",
        record["body"],
    )
    body = re.sub(
        r" The cutoff is \w+ \d+, \d{4}\.\nRetrieval times are UTC\.", "", body
    )
    record["body"] = re.sub(
        r"Include the entire discoverable history through \d{4}-\d\d-\d\d\.",
        "Include the entire discoverable history.",
        body,
    )


def revision(row):
    doc = json.loads(row["doc"])
    normalize_source(doc)
    source = "Initial import" if legacy_source(row["source"]) else row["source"]
    return row["seq"], row["id"], json.dumps(doc, ensure_ascii=False), source


def upgrade_history(c):
    if not any(row[1] == "stamp" for row in c.execute("pragma table_info(history)")):
        return False
    c.execute("pragma secure_delete=on")
    c.execute("alter table history drop column stamp")
    c.executemany(
        "update history set doc=?, source=? where seq=?",
        (
            (doc, source, seq)
            for seq, _, doc, source in map(
                revision, c.execute("select * from history").fetchall()
            )
        ),
    )
    c.execute("delete from ft")
    for key, record in decode(c).items():
        original = record.get("body")
        normalize_source(record)
        c.execute(
            "update records set doc=?, vector=case when ? then null else vector end where id=?",
            (
                json.dumps(record, ensure_ascii=False),
                original != record.get("body"),
                key,
            ),
        )
        c.execute(
            "insert into ft values(?,?,?)", (key, record["title"], search_body(record))
        )
    c.execute("insert into ft(ft) values('optimize')")
    return True


def normalize_publication(r):
    normalize_source(r)
    if (
        r.get("kind") == "review"
        and r.get("id") == "review"
        and not any(r.get(k) for k in ("authors", "doi", "year", "venue"))
    ):
        r["kind"] = "atlas"
    elif r.get("kind") in ("review", "correction"):
        r["publicationType"] = r["kind"]
        r["kind"] = "paper"


def update(c, rows, source, manual=False):
    records = decode(c)
    aliases = {}
    ids = {
        (a, norm(a, r[a])): k
        for k, r in records.items()
        for a in ("doi", "arxiv")
        if r.get(a)
    }
    for r in rows:
        if not isinstance(r, dict):
            reject("Expected JSON records")
        normalize_publication(r)
        orig = str(r.get("id") or uuid.uuid4())
        found = {orig} if orig in records else set()
        for a in ("doi", "arxiv"):
            key = (a, norm(a, r.get(a)))
            if key[1] and key in ids:
                found.add(ids[key])
        if len(found) > 1:
            reject("Identifiers disagree for " + orig)
        k = next(iter(found), orig)
        if manual and k != orig:
            reject("Already exists as " + k)
        aliases[orig] = r["id"] = k
        for a in ("doi", "arxiv"):
            if r.get(a):
                ids[a, norm(a, r[a])] = k
    for r in rows:
        for a in ("themes", "eras", "supports"):
            if isinstance(r.get(a), list):
                r[a] = [aliases.get(str(v), v) for v in r[a]]
        for a in ("origin", "target"):
            if a in r:
                r[a] = aliases.get(str(r[a]), r[a])
        k = r["id"]
        old = records.get(k, {})
        if (
            r.get("kind", old.get("kind")) == "paper"
            and str(r.get("status", "")).strip().lower() == "technical report"
        ):
            r.setdefault("publicationFormat", "Technical report")
            r.pop("status")
        if (
            not manual
            and not old
            and c.execute(
                "select 1 from history where id=? and doc=?", (k, "null")
            ).fetchone()
        ):
            c.execute(
                "insert or replace into conflicts values(?,?,?,?)",
                (k, "__deleted__", json.dumps(r), source),
            )
            continue
        prev = c.execute("select locks from records where id=?", (k,)).fetchone()
        locks = set(json.loads(prev[0])) if prev else set()
        new = old.copy()
        for field, v in r.items():
            if old.get(field) == v:
                continue
            if manual:
                locks.add(field)
            elif field in locks:
                c.execute(
                    "insert or replace into conflicts values(?,?,?,?)",
                    (k, field, json.dumps(v), source),
                )
                continue
            new[field] = v
        if old != new:
            write(c, new, source, locks)
            records[k] = new


def restore(c, backup):
    if c.execute("select 1 from history").fetchone():
        reject("Restore requires an empty database")
    for r in backup["records"]:
        normalize_source(r)
        write(c, r, "Restore", backup["locks"].get(r["id"], []))
    c.execute("delete from history")
    c.executemany(
        "insert into history(seq,id,doc,source) values(?,?,?,?)",
        map(revision, backup["history"]),
    )
    c.executemany(
        "insert into conflicts values(:id,:field,:incoming,:source)",
        backup["conflicts"],
    )


def init(*, browser=False):
    with db() as c:
        if not browser:
            c.execute("pragma journal_mode=WAL")
        c.executescript("""
        create table if not exists records(id text primary key, doc text, locks text,doi text,arxiv text,vector blob);
        create virtual table if not exists ft using fts5(id UNINDEXED,title,body);
        create table if not exists history(seq integer primary key,id text,doc text,source text);
        create table if not exists conflicts(id text,field text,incoming text,source text,primary key(id,field));
        """)
        c.execute("begin immediate")
        migrated = upgrade_history(c)
        if (
            os.getenv("RESTORE_JSON")
            and not c.execute("select 1 from history").fetchone()
        ):
            restore(c, json.load(open(os.environ["RESTORE_JSON"])))
        elif not c.execute("select 1 from history").fetchone() and not os.getenv(
            "EMPTY_REVIEW"
        ):
            update(c, json.load(open("data/seed.json")), "Initial import")
        for row in c.execute(
            "select doc,locks from records where json_extract(doc,'$.kind') in ('review','correction')"
        ).fetchall():
            record = json.loads(row["doc"])
            normalize_publication(record)
            write(c, record, "Publication types", json.loads(row["locks"]))
        refresh_search_index(c)
        if migrated:
            c.commit()
            c.execute("vacuum")
            if not browser:
                c.execute("pragma wal_checkpoint(truncate)")


def data(state):
    with db() as c:
        return dict(
            records=[
                display_record(r)
                for r in decode(c).values()
                if r["kind"] not in retrieval.ARCHIVED
            ],
            conflicts=[
                dict(x)
                for x in c.execute(
                    "select c.* from conflicts c left join records r on r.id=c.id "
                    "where c.field!='eras' and coalesce(json_extract(r.doc,'$.kind'),'')!='era'"
                )
            ],
            state=state,
        )


def passages(doc):
    record = json.loads(doc)
    words = (record["title"] + " " + search_body(record)).split()
    return [
        record["title"] + " " + " ".join(words[i : i + 115])
        for i in range(0, len(words), 115)
    ]


def prepare_search(c, q, synthesis):
    structured = bool(academic.ADVANCED.search(q))
    if structured:
        tree = academic.Parser(q).parse()
        allowed, ranks, semantic = academic.evaluate(c, tree, synthesis)
    else:
        allowed = None
        ranks = [retrieval.keyword_rank(c, q)]
        semantic = q if re.search(r"\w", q) else ""
    records = decode(c)
    excluded = retrieval.ARCHIVED | {"atlas"}
    eligible = {k for k, r in records.items() if r["kind"] not in excluded}
    if structured:
        eligible.intersection_update(allowed)
    return semantic if eligible else "", records, ranks, eligible, allowed


def finish_search(c, plan, vector=None):
    _, records, ranks, eligible, allowed = plan
    if vector is not None:
        ranks.append(retrieval.semantic_rank(c, vector, eligible))
    ranked = retrieval.fuse(ranks, eligible, allowed)
    structured = allowed is not None
    ids = retrieval.result_ids(records, ranked, eligible, structured)
    return dict(ids=ids, structured=structured)


def save(record: dict):
    links = record.pop("_links", [])
    with db() as c:
        c.execute("begin immediate")
        if record.get("kind") == "paper" and "sections" in record:
            row = c.execute(
                "select doc from records where id=?", (record.get("id"),)
            ).fetchone()
            save_sections(record, json.loads(row[0]) if row else {})
        update(c, [record], "Manual", True)
        if links:
            save_links(c, record["id"], links)

    return record["id"]


def save_links(c, paper, changes):
    records = decode(c)
    if records[paper]["kind"] != "paper" or not isinstance(changes, list):
        reject("Only papers can have publication relationships")
    patches = []
    for change in changes:
        key = change.get("id")
        old = records.get(key, {})
        if key and (
            old.get("kind") != "relationship"
            or paper not in (old.get("origin"), old.get("target"))
        ):
            reject("Relationship changed. Reopen the paper.")
        if change.get("deleted"):
            if key:
                remove(c, key, "Removed from paper")
            continue
        other = change.get("other")
        if records.get(other, {}).get("kind") != "paper" or other == paper:
            reject("Choose another paper")
        a, b = (other, paper) if change.get("incoming") else (paper, other)
        relation = change.get("relation", "").strip()
        body = change.get("body", "").strip()
        if not body and not old.get("source"):
            reject("Add relationship evidence")
        patches.append(
            dict(
                id=key,
                kind="relationship",
                origin=a,
                target=b,
                title=f"{a} {relation} {b}",
                relation=relation,
                body=body,
            )
        )
    if patches:
        update(c, patches, "Manual", True)


def remove_records(c, records, ids):
    for k in ids:
        remove(c, k, "Manual deletion")
    patches = []
    for k, r in records.items():
        if k in ids:
            continue
        if r.get("origin") in ids or r.get("target") in ids:
            remove(c, k, "Endpoint deleted")
            continue
        patch = {
            a: [v for v in r[a] if v not in ids]
            for a in ("themes", "eras", "supports")
            if ids.intersection(r.get(a, []))
        }
        if patch:
            patches.append(dict(id=k, **patch))
    if patches:
        update(c, patches, "Removed link", True)


def delete(id: str):
    with db() as c:
        c.execute("begin immediate")
        remove_records(c, decode(c), {id})


def delete_year(year: int, ids: list[str]):
    with db() as c:
        c.execute("begin immediate")
        records = decode(c)
        targets = {
            k
            for k, r in records.items()
            if r["kind"] in ("paper", "year") and r.get("year") == year
        }
        if not targets or targets != set(ids):
            raise RecordError(409, "Year contents changed. Refresh before deleting.")
        remove_records(c, records, targets)


def load(filename: str, content: str):
    try:
        if filename.lower().endswith(".csv"):
            rows = []
            for r in csv.DictReader(io.StringIO(content)):
                rows.append(
                    {
                        k: json.loads(v)
                        if v.startswith(("[", "{")) or v in ("true", "false")
                        else v
                        for k, v in r.items()
                        if v
                    }
                )
        else:
            obj = json.loads(content)
            rows = obj["records"] if isinstance(obj, dict) else obj
        if not isinstance(rows, list):
            reject("Expected array")
        with db() as c:
            c.execute("begin immediate")
            update(c, rows, filename)

        return len(rows)
    except (ValueError, TypeError, KeyError, AttributeError) as e:
        reject(str(e))


def resolve(id: str, field: str, accept: bool):
    with db() as c:
        c.execute("begin immediate")
        if accept:
            v = c.execute(
                "select incoming from conflicts where id=? and field=?", (id, field)
            ).fetchone()
            if not v:
                reject("Conflict already resolved")
            if field == "__deleted__":
                update(c, [json.loads(v[0])], "Restored from import", True)
            else:
                update(
                    c, [{"id": id, field: json.loads(v[0])}], "Accepted import", True
                )
        c.execute("delete from conflicts where id=? and field=?", (id, field))


def history(id: str):
    with db() as c:
        return [
            dict(
                x,
                doc=json.dumps(display_record(json.loads(x["doc"]))),
            )
            for x in c.execute(
                "select * from history where id=? order by seq desc", (id,)
            )
        ]


def export():
    with db() as c:
        return dict(
            records=list(decode(c).values()),
            history=[dict(x) for x in c.execute("select * from history")],
            conflicts=[dict(x) for x in c.execute("select * from conflicts")],
            locks={
                k: json.loads(v) for k, v in c.execute("select id,locks from records")
            },
        )
