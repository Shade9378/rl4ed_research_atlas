import { type Data, type Row, inspect, labels } from "../store";

export function RecordList({ rows, d }: { rows: Row[]; d: Data }) {
  return (
    <>
      {rows.map((p) => (
        <button key={p.id} className="entry" onClick={() => inspect(p.id)}>
          <small>
            {labels[p.kind]} {p.year}{" "}
            {p.themes?.map((t) => (
              <i key={t} style={{ background: d.by.get(t)?.color }} />
            ))}
          </small>
          {p.title}
        </button>
      ))}
    </>
  );
}
