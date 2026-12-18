import { publicationStatus } from "./publicationStatus";
import { paperType, paperTypes } from "./paperTypes";
import React, { useState } from "react";
import { Plus, ArrowUpRight, Pencil, Trash, History } from "lucide-react";
import {
  type Data,
  useAtlas,
  refresh,
  request,
  fail,
  set,
  inspect,
  kinds,
  labels,
} from "../store";
import {
  paperFields,
  isPaperMetadata,
  hiddenMetadata,
  fieldLabel,
  paperLinks,
  deleteRecord,
} from "./fields";
import { Synthesis } from "./Synthesis";
import { PaperBody } from "./PaperBody";
import { RecordList } from "./RecordList";

function DeleteYear({ d, year }: { d: Data; year: number }) {
  const papers = d.all.filter((p) => p.year === year);
  const summaries = d.of("year").filter((r) => r.year === year);
  if (!papers.length && !summaries.length) return null;
  async function removeYear() {
    const targets = [...papers, ...summaries];
    if (
      !window.confirm(`Delete ${year}?

This permanently deletes all ${papers.length} paper(s) and ${summaries.length} yearly synthesis record(s) for ${year}, including papers hidden by filters. Their relationships and links will also be removed.

This cannot be undone.`)
    )
      return;
    await request("delete-year?year=" + year, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(targets.map((r) => r.id)),
    });
    await refresh();
    set({ focus: [], notice: "Deleted records for " + year });
  }
  return (
    <button className="delete-action" onClick={() => removeYear().catch(fail)}>
      <Trash />
      Delete year
    </button>
  );
}

export function RecordDetail({ d, id }: { d: Data; id: string }) {
  const s = useAtlas();
  const [showHistory, setShowHistory] = useState(false);
  const [log, history] = useState<any[]>();
  if (id === "#conflicts")
    return (
      <>
        <h2>Import conflicts</h2>
        {s.conflicts.map((c) => (
          <section key={c.id + c.field}>
            <h4>
              {d.by.get(c.id)?.title || c.id} · {c.field}
            </h4>
            <p>Local · {JSON.stringify(d.by.get(c.id)?.[c.field])}</p>
            <p>
              {c.source} · {c.incoming}
            </p>
            {[false, true].map((v) => (
              <button
                key={String(v)}
                className="action"
                onClick={() =>
                  request(
                    "resolve?" +
                      new URLSearchParams({
                        id: c.id,
                        field: c.field,
                        accept: String(v),
                      }),
                    { method: "POST" },
                  )
                    .then(refresh)
                    .catch(fail)
                }
              >
                {v ? "Accept import" : "Keep local"}
              </button>
            ))}
          </section>
        ))}
      </>
    );
  if (id === "#synthesis") return <Synthesis d={d} />;
  if (id.startsWith("@")) {
    const [y, t] = id.slice(1).split("|"),
      year = Number(y);
    const papers = d.papers.filter(
      (p) => p.year === year && (!t || p.themes?.includes(t)),
    );
    const yr = d.of("year").filter((p) => p.year === year);
    const ts = d
      .of("theme")
      .map((t) => ({
        t,
        n: papers.filter((p) => p.themes?.includes(t.id)).length,
      }))
      .filter((x) => x.n)
      .sort((a, b) => b.n - a.n);
    return (
      <>
        <h2>{year}</h2>
        <div className="row">
          {!yr.length && (
            <button
              onClick={() =>
                set({
                  edit: { kind: "year", year, title: String(year), id: "" },
                })
              }
            >
              <Plus />
              Add yearly synthesis
            </button>
          )}
          <DeleteYear d={d} year={year} />
        </div>
        {yr.map((x) => (
          <section key={x.id}>
            <button className="annual" onClick={() => inspect(x.id)}>
              {x.title === y ? "Yearly synthesis" : x.title}
              <ArrowUpRight />
            </button>
            {typeof x.body === "string" && x.body.startsWith(y + ": ") ? (
              <ul className="headlines">
                {x.body
                  .trim()
                  .split("\n")
                  .map((line, i) => (
                    <li key={i}>{line.replace(y + ": ", "")}</li>
                  ))}
              </ul>
            ) : (
              <p>{x.body}</p>
            )}
          </section>
        ))}
        {!papers.length && <p>No papers in the current selection.</p>}
        <h4>Themes by paper count</h4>
        {ts.map(({ t, n }) => (
          <button key={t.id} className="theme" onClick={() => inspect(t.id)}>
            <i style={{ background: t.color }} />
            {t.title}
            <small>{n}</small>
          </button>
        ))}
        <h4>Papers</h4>
        <RecordList rows={papers} d={d} />
        <h4>Technical synthesis</h4>
        <RecordList
          rows={d.technical.filter(
            (r) =>
              d.related(r).some((p) => papers.includes(p)) || r.year === year,
          )}
          d={d}
        />
      </>
    );
  }
  const r = d.by.get(id);
  if (!r) return <p>Record unavailable</p>;
  const linked = d.related(r),
    themes = d.themesFor(r);
  const links = r.kind === "paper" ? paperLinks(d, id) : [];
  const type = paperType(r);
  const keys =
    r.kind === "paper"
      ? [
          ...new Set([
            ...paperFields,
            ...Object.keys(r).filter(isPaperMetadata),
          ]),
        ]
      : Object.keys(r);
  const connections = s.records.filter(
    (x) =>
      x !== r &&
      kinds.includes(x.kind) &&
      (x.origin === id ||
        x.target === id ||
        x.supports?.includes(id) ||
        (r.kind === "theme" && d.themesFor(x).includes(id))),
  );
  return (
    <>
      <small>
        {labels[r.kind]} · {r.id}
      </small>
      <h2>{r.title}</h2>
      {r.kind === "paper" && r.venue && (
        <p className="paper-venue">{r.venue}</p>
      )}
      <div className="row">
        <button onClick={() => set({ edit: r })}>
          <Pencil />
          Edit
        </button>
        <button
          aria-expanded={showHistory}
          onClick={() => {
            setShowHistory(!showHistory);
            if (!showHistory && !log)
              request("history?id=" + encodeURIComponent(id))
                .then(history)
                .catch((error) => {
                  setShowHistory(false);
                  fail(error);
                });
          }}
        >
          <History />
          History
        </button>
      </div>
      {(r.kind === "paper" || r.kind === "year") && (
        <div className="row">
          <button
            className="delete-action"
            onClick={() => deleteRecord(r).catch(fail)}
          >
            <Trash />
            {r.kind === "paper" ? "Delete paper" : "Delete synthesis"}
          </button>
          {r.kind === "year" && r.year && <DeleteYear d={d} year={r.year} />}
        </div>
      )}
      {showHistory &&
        log?.map((l, index) => (
          <details key={l.seq}>
            <summary>
              Revision {log.length - index} · {l.source}
            </summary>
            <p>
              {JSON.stringify(
                JSON.parse(l.doc),
                (key, value) => (hiddenMetadata.has(key) ? undefined : value),
                2,
              )}
            </p>
          </details>
        ))}
      {themes.map((t) => (
        <button className="theme" key={t} onClick={() => inspect(t)}>
          <i style={{ background: d.by.get(t)?.color }} />
          {d.by.get(t)?.title}
        </button>
      ))}
      {linked.length > 0 && (
        <details open={linked.length <= 4}>
          <summary>Linked publications ({linked.length})</summary>
          <RecordList rows={linked} d={d} />
        </details>
      )}
      {keys
        .map(
          (k) =>
            [
              k,
              k === "paperType" && r.kind === "paper"
                ? type && paperTypes[type]
                : k === "status" && r.kind === "paper"
                  ? publicationStatus(r) || "Unspecified"
                  : k === "publicationFormat" && r.kind === "paper"
                    ? r[k] || "Unspecified"
                    : r[k],
            ] as const,
        )
        .filter(
          ([k, v]) =>
            !!v &&
            !hiddenMetadata.has(k) &&
            !(r.kind === "paper" && k === "venue") &&
            ![
              "themes",
              "supports",
              "title",
              "kind",
              "id",
              "color",
              "Themes",
            ].includes(k),
        )
        .map(([k, v]) => (
          <React.Fragment key={k}>
            <h4>{fieldLabel(k, r)}</h4>
            <p>
              {k === "url" && /^https?:/.test(v) ? (
                <a href={v} target="_blank">
                  {v}
                </a>
              ) : typeof v === "object" ? (
                JSON.stringify(v)
              ) : (
                String(v)
              )}
            </p>
          </React.Fragment>
        ))}
      {r.kind === "paper" && <PaperBody sections={r.sections ?? []} />}
      {connections.length > 0 && (
        <>
          <h4>Related records</h4>
          <RecordList
            rows={connections.sort(
              (a, b) =>
                Number(b.kind === "technical") - Number(a.kind === "technical"),
            )}
            d={d}
          />
        </>
      )}
      {links.length > 0 && (
        <>
          <h4>Relationships</h4>
          {links.map((link) => (
            <details key={link.id}>
              <summary>
                {link.relation === "conceptual similarity"
                  ? "Conceptual similarity"
                  : (link.incoming ? "Incoming" : "Outgoing") +
                    " · " +
                    link.relation}{" "}
                · {d.by.get(link.other)?.title}
              </summary>
              <button className="entry" onClick={() => inspect(link.other)}>
                Open linked paper <ArrowUpRight />
              </button>
              {link.body && <p>{link.body}</p>}
            </details>
          ))}
        </>
      )}
    </>
  );
}
