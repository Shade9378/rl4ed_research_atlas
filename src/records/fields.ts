import { type Data, type Row, useAtlas, refresh, request, set } from "../store";

export async function deleteRecord(r: Row) {
  const what =
    r.kind === "paper"
      ? "paper"
      : r.kind === "year"
        ? "yearly synthesis"
        : "record";
  if (
    !window.confirm(`Delete this ${what}?

${r.title}

${r.kind === "year" ? "All papers will be kept." : "Links to this record will also be removed."} This cannot be undone.`)
  )
    return;
  await request("record?id=" + encodeURIComponent(r.id), { method: "DELETE" });
  await refresh();
  set({
    edit: undefined,
    focus: useAtlas.getState().focus.filter((id) => id !== r.id),
    notice: "Record deleted",
  });
}

export const paperFields = [
  "venue",
  "status",
  "publicationFormat",
  "authors",
  "year",
  "paperType",
  "abstract",
  "citation",
  "url",
  "doi",
  "arxiv",
  "landmark",
];

export function isPaperMetadata(key: string) {
  return !["sections", "classification", "publicationType"].includes(key);
}

export const hiddenMetadata = new Set([
  "source",
  "verification",
  "page",
  "mapped",
  "incomplete",
]);

export function fieldLabel(key: string, row: Row) {
  if (row.kind === "paper" && key === "status") return "Publication status";
  if (key === "publicationFormat") return "Publication format";
  if (key === "paperType") return "Paper type";
  if (row.kind === "paper" && key === "venue") return "Venue";
  if (row.kind === "paper" && key === "abstract") return "Abstract";
  if (row.kind === "paper" && key === "citation") return "Citation";
  return key;
}
export function paperLinks(d: Data, id: string) {
  return d
    .of("relationship")
    .filter((x) => id && (x.origin === id || x.target === id))
    .map((x) => ({
      id: x.id,
      other: String(x.origin === id ? x.target : x.origin),
      incoming: x.target === id,
      relation: String(x.relation),
      body: String(x.body ?? ""),
      dirty: false,
      deleted: false,
    }));
}
export type PaperLink = ReturnType<typeof paperLinks>[number];
