import type { Row } from "../store";
export const publicationStatuses = [
  "Published",
  "Accepted / in press",
  "Under review",
  "Preprint",
  "Unpublished",
  "Retracted",
];

const aliases = new Map(
  publicationStatuses.map((status) => [status.toLowerCase(), status]),
);
aliases.set("accepted", "Accepted / in press");
aliases.set("in press", "Accepted / in press");
aliases.set("arxiv version", "Preprint");
aliases.set("arxiv preprint", "Preprint");
aliases.set("arxiv", "Preprint");
aliases.set("preprint / arxiv", "Preprint");
aliases.set("unspecified", "");
aliases.set("technical report", "");

export function publicationStatus(paper: Row) {
  const raw = typeof paper.status === "string" ? paper.status.trim() : "";
  return aliases.get(raw.toLowerCase()) ?? raw;
}
