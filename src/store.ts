import { publicationStatus } from "./records/publicationStatus";
import { paperType } from "./records/paperTypes";
import { create } from "zustand";
export type Row = {
  id: string;
  title: string;
  kind: string;
  themes?: string[];
  supports?: string[];
  year?: number;
  [k: string]: any;
};
export const labels: Record<string, string> = {
  paper: "Paper",
  theme: "Theme",
  year: "Yearly synthesis",
  technical: "Technical synthesis",
  history: "Historical synthesis",
  problem: "Open problem",
  direction: "Author direction",
  projection: "Review projection",
};
export const kinds = Object.keys(labels);

export async function request(path: string, options?: RequestInit) {
  if (import.meta.env.MODE === "pages") {
    const { localRequest } = await import("./pages/client");
    return localRequest(path, options);
  }
  const response = await fetch("/api/" + path, options);
  if (!response.ok) {
    const err = await response.text();
    throw Error(err.slice(0, 350));
  }
  return response.json();
}
type State = {
  records: Row[];
  conflicts: any[];
  state: string;
  graph: boolean;
  sidebar: boolean;
  synthesisTheme: string;
  synthesisYear: number;
  synthesisKind: string;
  synthesisQuery: string;
  q: string;
  ids: string[] | null;
  structured: boolean;
  searchError: string;
  lo: number;
  hi: number;
  status: string;
  classification: string;
  themes: string[];
  focus: string[];
  edit?: Row;
  kind: string;
  stack: boolean;
  notice: string;
};
export const initialSynthesis = {
  synthesisTheme: "",
  synthesisYear: 0,
  synthesisKind: "",
  synthesisQuery: "",
};
const initialFilters = {
  q: "",
  ids: null,
  structured: false,
  searchError: "",
  lo: 0,
  hi: 0,
  status: "",
  classification: "",
  themes: [],
  stack: false,
};
export const useAtlas = create<State>(() => ({
  records: [],
  conflicts: [],
  state: "",
  graph: false,
  sidebar: window.innerWidth > 760,
  ...initialSynthesis,
  ...initialFilters,
  focus: [],
  kind: "paper",
  notice: "",
}));
export const set = useAtlas.setState;
export function inspect(id: string) {
  set((s) => ({ focus: [...s.focus, id], edit: undefined }));
}
export function reset() {
  set({
    ...initialFilters,
    focus: [],
    edit: undefined,
  });
}
export async function refresh() {
  set(await request("data"));
}
export function fail(e: Error) {
  set({ notice: e.message });
}
export function derive(s: State) {
  const { records, lo, hi, status, themes, ids } = s;
  const by = new Map(records.map((r) => [r.id, r]));
  const of = (kind: string) => records.filter((r) => r.kind === kind);
  const all = of("paper");
  const years = all.flatMap((p) => (p.year ? [p.year] : []));
  const min = years.length ? Math.min(...years) : new Date().getFullYear(),
    max = years.length ? Math.max(...years) : min;
  const related = (r: Row) =>
    [...(r.supports || []), r.origin, r.target]
      .map((id) => by.get(id))
      .filter(Boolean) as Row[];
  const themesFor = (r: Row) =>
    r.themes ?? Array.from(new Set(related(r).flatMap((x) => x.themes || [])));
  const base = (p: Row) =>
    (!s.classification ||
      (p.kind === "paper" &&
        (paperType(p) || "unspecified") === s.classification)) &&
    (!lo || Number(p.year) >= lo) &&
    (!hi || Number(p.year) <= hi) &&
    (!status ||
      (p.kind === "paper" &&
        (publicationStatus(p) || "Unspecified") === status));
  const thematic = (p: Row) =>
    !themes.length ||
    themes.some((t) => themesFor(p).includes(t) || p.id === t);
  const results = (
    ids ? (ids.map((id) => by.get(id)).filter(Boolean) as Row[]) : records
  ).filter(
    (r) =>
      kinds.includes(r.kind) &&
      thematic(r) &&
      (base(r) ||
        related(r).some(base) ||
        (r.kind === "theme" &&
          all.some((p) => p.themes?.includes(r.id) && base(p)))),
  );
  const direct = new Set(results.map((r) => r.id));
  const hits = new Set(
    results.flatMap((r) => [r.id, ...related(r).map((x) => x.id)]),
  );
  const papers = all.filter(
    (p) =>
      base(p) &&
      thematic(p) &&
      (!ids ||
        (s.structured
          ? direct.has(p.id)
          : hits.has(p.id) ||
            p.themes?.some((t) =>
              results.some((r) => r.kind === "theme" && r.id === t),
            ))),
  );
  const mapped = papers.filter((p) => p.mapped !== false);
  const technical = of("technical").filter(
    (r) =>
      results.includes(r) ||
      (!ids && related(r).some((x) => papers.includes(x))),
  );
  return {
    all,
    papers,
    mapped,
    by,
    min,
    max,
    of,
    results,
    related,
    themesFor,
    technical,
  };
}
export type Data = ReturnType<typeof derive>;
