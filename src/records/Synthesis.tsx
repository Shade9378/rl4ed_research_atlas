import { hiddenMetadata } from "./fields";
import { Plus } from "lucide-react";
import {
  type Data,
  type Row,
  useAtlas,
  set,
  initialSynthesis,
  labels,
} from "../store";
import { RecordList } from "./RecordList";
import { SearchBox, useSearch } from "../search/SearchBox";

export const synthesisKinds = [
  "technical",
  "history",
  "year",
  "problem",
  "direction",
  "projection",
];

export function Synthesis({ d }: { d: Data }) {
  const {
    synthesisKind: kind,
    synthesisQuery: query,
    synthesisTheme: theme,
    synthesisYear: year,
    records,
  } = useAtlas();
  const result = useSearch(query, true);
  const matches = result?.ids;
  const term = query.trim().toLowerCase();
  const years = new Set<number>();
  for (const r of records) {
    if (r.year && (r.kind === "paper" || synthesisKinds.includes(r.kind)))
      years.add(r.year);
  }
  function applies(r: Row) {
    if (!theme && !year) return true;
    if (theme && r.themes && !r.themes.includes(theme)) return false;
    if (year && r.year && r.year !== year) return false;
    const needsTheme = theme && !r.themes;
    const needsYear = year && !r.year;
    if (!needsTheme && !needsYear) return true;
    return d
      .related(r)
      .some(
        (p) =>
          (!needsTheme || p.themes?.includes(theme)) &&
          (!needsYear || p.year === year),
      );
  }
  const rank = new Map(matches?.map((id, i) => [id, i]));
  const groups = synthesisKinds.map((k) => {
    const rows = d
      .of(k)
      .filter(
        (r) =>
          applies(r) &&
          (!term ||
            rank.has(r.id) ||
            (!result?.structured &&
              !result?.error &&
              Object.entries(r).some(
                ([key, value]) =>
                  !hiddenMetadata.has(key) &&
                  String(value).toLowerCase().includes(term),
              ))),
      );
    if (k === "year") rows.sort((a, b) => (b.year || 0) - (a.year || 0));
    return { k, rows };
  });
  const visible = groups
    .filter((g) => !kind || kind === g.k)
    .flatMap((g) => g.rows);
  if (term)
    visible.sort(
      (a, b) => (rank.get(a.id) ?? rank.size) - (rank.get(b.id) ?? rank.size),
    );
  return (
    <>
      <div className="row synthesis-heading">
        <h2>Synthesis</h2>
        <button
          className="action"
          onClick={() =>
            set({
              edit: { id: "", title: "", kind: kind || synthesisKinds[0] },
            })
          }
        >
          <Plus />
          Add record
        </button>
      </div>
      <SearchBox synthesis error={result?.error} />
      {result?.error && (
        <p role="alert" className="query-error">
          {result.error}
        </p>
      )}
      <div className="synthesis-filters">
        <select
          className="synthesis-filter"
          aria-label="Synthesis category"
          value={kind}
          onChange={(e) => set({ synthesisKind: e.target.value })}
        >
          <option value="">All categories</option>
          {groups.map(({ k, rows }) => (
            <option key={k} value={k}>
              {labels[k]} ({rows.length})
            </option>
          ))}
        </select>
        <select
          aria-label="Synthesis theme"
          value={theme}
          onChange={(e) => set({ synthesisTheme: e.target.value })}
        >
          <option value="">All themes</option>
          {d.of("theme").map((t) => (
            <option key={t.id} value={t.id}>
              {t.title}
            </option>
          ))}
        </select>
        <select
          aria-label="Synthesis year"
          value={year}
          onChange={(e) => set({ synthesisYear: Number(e.target.value) })}
        >
          <option value={0}>All years</option>
          {[...years]
            .sort((a, b) => b - a)
            .map((y) => (
              <option key={y}>{y}</option>
            ))}
        </select>
      </div>
      <div className="synthesis-status">
        <small role="status">
          {term && !matches
            ? "Searching…"
            : visible.length === 0
              ? "No matching entries"
              : visible.length +
                " " +
                (visible.length === 1 ? "entry" : "entries")}
        </small>
        {kind || theme || year || query ? (
          <button onClick={() => set(initialSynthesis)}>Clear all</button>
        ) : null}
      </div>
      <RecordList rows={visible} d={d} />
    </>
  );
}
