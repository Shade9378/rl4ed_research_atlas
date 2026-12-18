import { publicationStatus } from "./publicationStatus";
import { useEffect, useRef, useState } from "react";
import { PanelBottomClose, PanelBottomOpen, Plus } from "lucide-react";
import { type Data, useAtlas, set, inspect, kinds, labels } from "../store";
import { SearchBox } from "../search/SearchBox";

export function RecordTable({
  d,
  expanded,
  toggle,
}: {
  d: Data;
  expanded: boolean;
  toggle: () => void;
}) {
  const { kind: selection, ids, graph, structured, searchError } = useAtlas();
  const kind = graph ? selection : "paper";
  const [sort, order] = useState("year");
  useEffect(() => order(ids ? "rank" : "year"), [ids]);
  const rank = new Map(d.results.map((record, i) => [record.id, i]));
  const table = useRef<HTMLElement>(null);
  useEffect(() => {
    table.current?.scrollTo(0, 0);
  }, [ids, kind, expanded]);
  const rows = [
    ...(kind === "technical"
      ? d.technical
      : kind === "paper"
        ? d.papers
        : d.results.filter((r) => r.kind === kind)),
  ].sort((a, b) =>
    sort === "rank"
      ? (rank.get(a.id) ?? rank.size) - (rank.get(b.id) ?? rank.size)
      : sort === "year"
        ? (b.year || 0) - (a.year || 0)
        : a.title.localeCompare(b.title),
  );
  return (
    <section
      className={
        "table " + (graph ? "database" : "papers") + (expanded ? "" : " closed")
      }
      ref={table}
    >
      <div className="records-bar">
        <button
          className="records-toggle"
          title={`${expanded ? "Hide" : "Show"} ${labels[kind].toLowerCase()} records`}
          aria-expanded={expanded}
          aria-controls="records"
          onClick={toggle}
        >
          <span className="panel-icon">
            {expanded ? <PanelBottomClose /> : <PanelBottomOpen />}
          </span>
          <span className="records-label">{labels[kind]} records</span>
        </button>
        <small className="record-count">
          {ids && !structured && kind === "paper"
            ? rows.filter((p) => rank.has(p.id)).length +
              " direct · " +
              rows.filter((p) => !rank.has(p.id)).length +
              " linked"
            : `${rows.length} ${kind === "paper" ? "paper" : "record"}${rows.length === 1 ? "" : "s"}`}
        </small>
        {graph && expanded && (
          <div className="record-actions">
            <SearchBox database />
            <select
              className="record-type"
              title="Change record type"
              aria-label="Record type"
              value={kind}
              onChange={(e) => set({ kind: e.target.value })}
            >
              {kinds.map((k) => (
                <option value={k} key={k}>
                  {labels[k]}
                </option>
              ))}
            </select>
            <button
              aria-label="Add record"
              title="Add record"
              onClick={() => set({ edit: { id: "", kind, title: "" } })}
            >
              <Plus />
              <span>Add record</span>
            </button>
          </div>
        )}
      </div>
      {graph && expanded && searchError && (
        <p role="alert" className="query-error">
          {searchError}
        </p>
      )}
      <table hidden={!expanded} id="records">
        <thead>
          <tr>
            <th>
              <button onClick={() => order("year")}>Year</button>
            </th>
            <th>
              <button onClick={() => order("title")}>Title</button>
            </th>
            <th>Themes</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((p) => (
            <tr key={p.id} onClick={() => inspect(p.id)}>
              <td>{p.year || "-"}</td>
              <td>
                <button>{p.title}</button>
              </td>
              <td>
                {d.themesFor(p).map((t) => (
                  <i
                    key={t}
                    title={d.by.get(t)?.title}
                    style={{ background: d.by.get(t)?.color }}
                  />
                ))}
              </td>
              <td>
                {(p.kind === "paper" ? publicationStatus(p) : p.status) || "-"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
