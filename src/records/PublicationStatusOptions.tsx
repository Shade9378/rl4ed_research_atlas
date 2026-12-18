import type { Row } from "../store";
import { publicationStatus, publicationStatuses } from "./publicationStatus";

export function PublicationStatusOptions({
  papers,
  current,
}: {
  papers?: Row[];
  current?: string;
}) {
  const available = papers && new Set(papers.map(publicationStatus));
  const statuses = new Set([
    ...publicationStatuses,
    ...(available ?? [current ?? ""]),
  ]);
  return (
    <>
      <option value="">
        {available ? "All publication statuses" : "Unspecified"}
      </option>
      {[...statuses]
        .filter((status) => status && (!available || available.has(status)))
        .map((status) => (
          <option key={status} value={status}>
            {status}
          </option>
        ))}
      {available?.has("") && <option value="Unspecified">Unspecified</option>}
    </>
  );
}
