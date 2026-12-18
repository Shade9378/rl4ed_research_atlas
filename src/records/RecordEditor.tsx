import { publicationStatus } from "./publicationStatus";
import { PublicationStatusOptions } from "./PublicationStatusOptions";
import { paperType } from "./paperTypes";
import { PaperTypeOptions } from "./PaperTypeOptions";
import { useRef, useState } from "react";
import { Plus, Trash } from "lucide-react";
import {
  type Data,
  type Row,
  useAtlas,
  refresh,
  request,
  fail,
  set,
  kinds,
  labels,
} from "../store";
import {
  hiddenMetadata,
  isPaperMetadata,
  paperFields,
  fieldLabel,
  paperLinks,
  type PaperLink,
  deleteRecord,
} from "./fields";
import { BodyEditor } from "./PaperBody";
import { synthesisKinds } from "./Synthesis";

export function RecordEditor({ d, item }: { d: Data; item: Row }) {
  const [r, update] = useState({ ...item });
  const { focus, synthesisKind } = useAtlas();
  const [links, setLinks] = useState(() => paperLinks(d, item.id));
  function patchLink(i: number, patch: Partial<PaperLink>) {
    setLinks(
      links.map((link, index) =>
        index === i ? { ...link, ...patch, dirty: true } : link,
      ),
    );
  }
  const drafts = useRef(new Map<string, Row>());
  const choices =
    item.id || item.year
      ? [item.kind]
      : focus.at(-1) === "#synthesis" && synthesisKinds.includes(item.kind)
        ? synthesisKind
          ? [item.kind]
          : synthesisKinds
        : kinds;
  function switchType(kind: string) {
    drafts.current.set(r.kind, r);
    update(drafts.current.get(kind) ?? { id: "", title: "", kind });
  }
  const fields = Array.from(
    new Set([
      "title",
      ...(r.kind === "paper"
        ? paperFields
        : r.kind === "theme"
          ? ["color"]
          : ["year"]),
      ...Object.keys(r).filter((key) => !hiddenMetadata.has(key)),
      ...(r.kind === "paper" ? [] : ["body", "methodology"]),
    ]),
  );
  const change = (a: string, v: any) => update({ ...r, [a]: v });
  const save = async () => {
    const payload = { ...r };
    for (const k in item)
      if (item[k] && typeof item[k] === "object" && typeof r[k] === "string")
        payload[k] = JSON.parse(r[k]);
    if (r.kind === "paper") payload._links = links.filter((l) => l.dirty);
    const id = await request("save", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    await refresh();
    set({
      edit: undefined,
      focus: focus.at(-1) === id ? focus : [...focus, id],
    });
  };
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save().catch(fail);
      }}
    >
      <h2>{item.id ? "Edit" : "Create"} record</h2>
      <label>
        Record type
        <select
          value={r.kind}
          aria-label="Record type"
          disabled={choices.length === 1}
          onChange={(e) => switchType(e.target.value)}
        >
          {choices.map((k) => (
            <option key={k} value={k}>
              {labels[k]}
            </option>
          ))}
        </select>
      </label>
      {fields
        .filter(
          (a) =>
            (r.kind !== "paper" || isPaperMetadata(a)) &&
            !["id", "kind", "themes", "supports"].includes(a),
        )
        .map((a) => {
          const v = r[a] ?? "";
          return (
            <label key={a}>
              {fieldLabel(a, r)}
              {a === "publicationFormat" && r.kind === "paper" ? (
                <select
                  aria-label="Publication format"
                  value={v}
                  onChange={(e) => change(a, e.target.value)}
                >
                  <option value="">Unspecified</option>
                  {[
                    ...new Set(
                      [
                        "Journal article",
                        "Magazine article",
                        "Conference paper",
                        "Workshop paper",
                        "Technical report",
                        "Book",
                        "Book chapter",
                        "Thesis or dissertation",
                        "Manuscript",
                        v,
                      ].filter(Boolean),
                    ),
                  ].map((format) => (
                    <option key={format}>{format}</option>
                  ))}
                </select>
              ) : a === "status" && r.kind === "paper" ? (
                <select
                  aria-label="Publication status"
                  value={publicationStatus(r)}
                  onChange={(e) => change(a, e.target.value)}
                >
                  <PublicationStatusOptions current={publicationStatus(r)} />
                </select>
              ) : a === "paperType" && r.kind === "paper" ? (
                <select
                  aria-label="Paper type"
                  value={paperType(r)}
                  onChange={(e) => change(a, e.target.value)}
                >
                  <PaperTypeOptions />
                </select>
              ) : a === "landmark" ? (
                <input
                  type="checkbox"
                  checked={!!v}
                  onChange={(e) => change(a, e.target.checked)}
                />
              ) : ["body", "title", "abstract", "methodology"].includes(a) ||
                (r.kind === "paper"
                  ? ["citation", "authors"].includes(a)
                  : String(v).length > 90) ? (
                <textarea
                  aria-label={fieldLabel(a, r)}
                  rows={["title", "authors", "citation"].includes(a) ? 2 : 6}
                  required={a === "title"}
                  value={typeof v === "object" ? JSON.stringify(v) : v}
                  onChange={(e) => change(a, e.target.value)}
                />
              ) : (
                <input
                  type={
                    a === "year" ? "number" : a === "color" ? "color" : "text"
                  }
                  value={v}
                  required={a === "year" && r.kind === "year"}
                  onChange={(e) => change(a, e.target.value)}
                />
              )}
            </label>
          );
        })}
      {(["themes", "supports"] as const)
        .filter((a) => a !== "supports" || r.kind !== "paper")
        .map((a) => (
          <details key={a}>
            <summary>
              {a === "supports" ? "Supporting papers" : a} ·{" "}
              {r[a]?.length ?? (a === "supports" ? 0 : d.themesFor(r).length)}{" "}
              {a !== "supports" && !r[a] && "via sources"}
            </summary>
            {d.of(a === "themes" ? "theme" : "paper").map((t) => {
              const values = r[a] ?? (a === "supports" ? [] : d.themesFor(r));
              return (
                <label key={t.id}>
                  <input
                    type="checkbox"
                    checked={values.includes(t.id)}
                    onChange={(e) =>
                      change(
                        a,
                        e.target.checked
                          ? [...values, t.id]
                          : values.filter((x) => x !== t.id),
                      )
                    }
                  />
                  {t.title}
                </label>
              );
            })}
          </details>
        ))}
      {r.kind === "paper" && (
        <BodyEditor
          sections={r.sections ?? []}
          onChange={(sections) => change("sections", sections)}
        />
      )}
      {r.kind === "paper" && (
        <section className="paper-links">
          <h4>Relationships</h4>
          {links.map((link, i) =>
            link.deleted ? (
              <button
                type="button"
                className="action"
                key={i}
                onClick={() => patchLink(i, { deleted: false })}
              >
                Undo removal · {d.by.get(link.other)?.title}
              </button>
            ) : (
              <fieldset key={i}>
                <label>
                  Direction
                  <select
                    aria-label="Direction"
                    value={link.incoming ? "in" : "out"}
                    onChange={(e) =>
                      patchLink(i, { incoming: e.target.value === "in" })
                    }
                  >
                    <option value="out">{"This paper -> other paper"}</option>
                    <option value="in">{"Other paper -> this paper"}</option>
                  </select>
                </label>
                <label>
                  Relationship
                  <select
                    required
                    aria-label="Relationship"
                    value={link.relation}
                    onChange={(e) => patchLink(i, { relation: e.target.value })}
                  >
                    <option value="">Choose a relationship…</option>
                    {[
                      ...new Set(
                        [
                          "builds upon",
                          "extends",
                          "replicates",
                          "challenges",
                          "compares against",
                          "conceptual similarity",
                          link.relation,
                        ].filter(Boolean),
                      ),
                    ].map((t) => (
                      <option key={t}>{t}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Other paper
                  <select
                    required
                    aria-label="Other paper"
                    value={link.other}
                    onChange={(e) => patchLink(i, { other: e.target.value })}
                  >
                    <option value="">Choose a paper…</option>
                    {d.all
                      .filter((p) => p.id !== r.id)
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.year} · {p.title}
                        </option>
                      ))}
                  </select>
                </label>
                <label>
                  Relationship evidence
                  <textarea
                    rows={3}
                    required={!link.id || !!link.body}
                    value={link.body}
                    onChange={(e) => patchLink(i, { body: e.target.value })}
                  />
                </label>
                <button
                  type="button"
                  className="delete-action"
                  onClick={() =>
                    link.id
                      ? patchLink(i, { deleted: true })
                      : setLinks(links.filter((_, j) => j !== i))
                  }
                >
                  Remove relationship
                </button>
              </fieldset>
            ),
          )}
          <button
            type="button"
            className="action"
            onClick={() =>
              setLinks([
                ...links,
                {
                  id: "",
                  other: "",
                  incoming: false,
                  relation: "",
                  body: "",
                  dirty: true,
                  deleted: false,
                },
              ])
            }
          >
            <Plus />
            Add relationship
          </button>
        </section>
      )}
      <div className="record-buttons">
        {item.id && (
          <button
            type="button"
            className="delete-action"
            onClick={() => deleteRecord(item).catch(fail)}
          >
            <Trash />
            {item.kind === "paper"
              ? "Delete paper"
              : item.kind === "year"
                ? "Delete synthesis"
                : "Delete"}
          </button>
        )}
        <button type="submit" className="primary">
          Save record
        </button>
      </div>
    </form>
  );
}
