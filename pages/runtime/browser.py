import json
from pathlib import Path

from atlas_runtime import embed

import library

library.DB = "review.db"


def update_available():
    with library.db() as c:
        current = c.execute("select version from publication").fetchone()[0]
    return current != json.loads(Path("version.json").read_text())


def upgrade():
    version = json.loads(Path("version.json").read_text())
    with library.db() as c:
        c.execute("attach database 'initial.db' as seed")
        if c.execute("select version from seed.publication").fetchone()[0] != version:
            raise ValueError(
                "The published database is updating. Reload and try again."
            )
        c.execute("begin immediate")
        library.upgrade_history(c)
        rows = [json.loads(row[0]) for row in c.execute("select doc from seed.records")]
        library.update(c, rows, "Published atlas")
        library.refresh_search_index(c)
        c.execute("""update records set vector = (
            select vector from seed.records s where s.id=records.id and s.doc=records.doc
        ) where vector is null""")
        c.execute("update publication set version=?", (version,))
        return True


def restore_backup(content):
    backup = json.loads(content)
    if not all(
        isinstance(backup.get(key), kind)
        for key, kind in [
            ("records", list),
            ("locks", dict),
            ("history", list),
            ("conflicts", list),
        ]
    ):
        raise ValueError("Select a complete database export.")
    with library.db() as c:
        c.execute("begin immediate")
        c.execute("create temp table previous as select id,doc,vector from records")
        c.execute("create index previous_id on previous(id)")
        for table in ("records", "history", "ft", "conflicts"):
            c.execute(f"delete from {table}")
        for record in backup["records"]:
            library.normalize_publication(record)
        library.restore(c, backup)
        c.execute("""update records set vector = (
            select vector from previous p where p.id=records.id and p.doc=records.doc
        )""")
    return len(backup["records"])


def pending():
    with library.db() as c:
        return bool(
            c.execute("select 1 from records where vector is null limit 1").fetchone()
        )


async def index_batch():
    with library.db() as c:
        batch = c.execute(
            "select id,doc from records where vector is null limit 8"
        ).fetchall()
        for key, doc in batch:
            data = bytearray()
            for passage in library.passages(doc):
                vector = await embed(passage)
                data.extend(vector.to_py().tobytes())
            c.execute("update records set vector=? where id=?", (data, key))
    return pending()


async def search(query, state):
    with library.db() as c:
        try:
            plan = library.prepare_search(
                c, query["q"], query.get("synthesis") == "true"
            )
        except ValueError as error:
            return dict(ids=[], structured=True, error=str(error))
        vector = None
        if plan[0] and state in ("Hybrid", "Indexing"):
            vector = (await embed(plan[0])).to_py()
        return library.finish_search(c, plan, vector)


async def dispatch(message, state):
    request = json.loads(message)
    op = request["op"]
    query = request["query"]
    body = request.get("body")
    if op == "data":
        return library.data(state)
    if op == "state":
        return state
    if op == "search":
        return await search(query, state)
    if op == "history":
        return library.history(query["id"])
    if op == "save":
        return library.save(body)
    if op == "delete-year":
        return library.delete_year(int(query["year"]), body)
    if op == "record":
        return library.delete(query["id"])
    if op == "import":
        return library.load(body["name"], body["text"])
    if op == "restore":
        return restore_backup(body["text"])
    if op == "resolve":
        return library.resolve(query["id"], query["field"], query["accept"] == "true")
    if op == "export":
        return library.export()
    raise ValueError("Unknown operation")


async def handle(message, state):
    try:
        result = await dispatch(message, state)
        return json.dumps(dict(result=result))
    except (ValueError, KeyError, TypeError, AttributeError) as error:
        return json.dumps(dict(error=str(error)))
