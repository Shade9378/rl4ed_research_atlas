import type { Row } from "../store";
import { paperType, paperTypes } from "./paperTypes";

export function PaperTypeOptions({ papers }: { papers?: Row[] }) {
  const available = papers && new Set<string>(papers.map(paperType));
  return (
    <>
      <option value="">{available ? "All paper types" : "Unspecified"}</option>
      {Object.entries(paperTypes).map(
        ([value, label]) =>
          (!available || available.has(value)) && (
            <option key={value} value={value}>
              {label}
            </option>
          ),
      )}
      {available?.has("") && <option value="unspecified">Unspecified</option>}
    </>
  );
}
