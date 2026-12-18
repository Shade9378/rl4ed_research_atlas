import { LibraryActions } from "./pages/LibraryActions";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Upload,
  Download,
  Plus,
  ArrowUpRight,
  ChevronDown,
  X,
  ArrowLeft,
} from "lucide-react";
import {
  derive,
  useAtlas,
  reset,
  refresh,
  request,
  fail,
  set,
  inspect,
  initialSynthesis,
} from "./store";
import { MapView } from "./map/Map";

import { Filters, PanelToggle } from "./search/Filters";
import { useSearch } from "./search/SearchBox";
import { RecordTable } from "./records/RecordTable";
import { RecordEditor } from "./records/RecordEditor";
import { RecordDetail } from "./records/RecordDetail";
const views = ["Timeline", "Themes"];
function selectView(graph: boolean) {
  set({
    graph,
    focus: [],
    edit: undefined,
    ...(innerWidth <= 820 ? { sidebar: false } : {}),
  });
}
export function App() {
  const s = useAtlas(),
    { graph, sidebar, focus, edit } = s;
  const d = useMemo(
    () => derive(s),
    [
      s.records,
      s.ids,
      s.structured,
      s.lo,
      s.hi,
      s.themes,
      s.status,
      s.classification,
    ],
  );
  const title = d.of("atlas")[0]?.title;
  useEffect(() => {
    if (title) document.title = title;
  }, [title]);
  const [papersOpen, showPapers] = useState(true);
  const [tableVersion, resetTable] = useState(0);
  const [databaseOpen, showDatabase] = useState(true);
  const file = useRef<HTMLInputElement>(null);
  const id = focus.at(-1);
  const back = () =>
    set(edit ? { edit: undefined } : { focus: focus.slice(0, -1) });
  useEffect(() => {
    refresh().catch(fail);
  }, []);
  useEffect(() => {
    if (!s.state || s.state === "Hybrid" || s.state === "Keyword only") return;
    const timer = setInterval(
      () =>
        request("state")
          .then((state) => set({ state }))
          .catch(fail),
      2000,
    );
    return () => clearInterval(timer);
  }, [s.state]);
  const search = useSearch(s.q);
  useEffect(() => {
    if (search)
      set({
        ids: search.ids,
        structured: search.structured,
        searchError: search.error || "",
      });
  }, [search]);
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (document.querySelector(".query-help:popover-open")) return;
      if (e.key === "Escape") back();
      if (
        e.key === "/" &&
        !["INPUT", "TEXTAREA"].includes(document.activeElement?.tagName || "")
      ) {
        e.preventDefault();
        if (id === "#synthesis") {
          document
            .querySelector<HTMLInputElement>(".detail .search input")
            ?.focus();
          return;
        }
        if (graph) showDatabase(true);
        else set({ sidebar: true });
        setTimeout(
          () =>
            document
              .querySelector<HTMLInputElement>(
                graph ? ".table .search input" : "aside .search input",
              )
              ?.focus(),
          20,
        );
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  async function upload(f: File) {
    const form = new FormData();
    form.append("file", f);
    const n = await request("import", { method: "POST", body: form });
    await refresh();
    set({ notice: n + " records processed" });
  }
  return (
    <>
      {import.meta.env.MODE === "pages" && !s.state && !s.notice && (
        <span role="status" className="notice">
          Opening browser database…
        </span>
      )}
      <main>
        <article>
          <div className={graph ? "viewport graph" : "viewport chronology"}>
            <MapView
              d={d}
              onResetView={() => {
                reset();
                set({ kind: "paper", sidebar: innerWidth > 820 });
                showDatabase(true);
                resetTable((n) => n + 1);
              }}
            />
            {sidebar ? <Filters d={d} /> : <PanelToggle />}
            <div className="map-actions row">
              {s.conflicts.length > 0 && (
                <button onClick={() => inspect("#conflicts")}>
                  {s.conflicts.length} conflicts
                </button>
              )}
              <input
                hidden
                type="file"
                accept=".json,.csv"
                ref={file}
                onChange={(e) => {
                  if (e.target.files?.[0])
                    upload(e.target.files[0]).catch(fail);
                  e.target.value = "";
                }}
              />
              <details
                className="filemenu"
                onBlur={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget))
                    e.currentTarget.open = false;
                }}
                onKeyDown={(e) => {
                  if (e.key === "Escape") e.currentTarget.open = false;
                }}
              >
                <summary>
                  Library <ChevronDown />
                </summary>
                <div
                  onClick={(e) => {
                    e.currentTarget.closest("details")!.open = false;
                  }}
                >
                  <button
                    title="Import JSON or CSV"
                    onClick={() => file.current?.click()}
                  >
                    <Upload /> Import JSON or CSV
                  </button>
                  {import.meta.env.MODE === "pages" ? (
                    <LibraryActions />
                  ) : (
                    <a
                      title="Export database"
                      href="/api/export"
                      download="review.json"
                    >
                      <Download /> Export database
                    </a>
                  )}
                </div>
              </details>
              <button
                className="primary"
                aria-label="Add record"
                onClick={() =>
                  set({ edit: { kind: "paper", title: "", id: "" } })
                }
              >
                <Plus />
                <span>Add record</span>
              </button>

              <button
                className="synthesis"
                onClick={() =>
                  set({
                    focus: ["#synthesis"],
                    edit: undefined,
                    ...initialSynthesis,
                  })
                }
              >
                Synthesis <ArrowUpRight />
              </button>
            </div>
            <div className="intro">
              <h1>{title || document.title}</h1>
              <div className="views" role="group" aria-label="Literature views">
                {views.map((t, i) => (
                  <button
                    key={t}
                    aria-pressed={graph === !!i}
                    onClick={() => selectView(!!i)}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>
          </div>
          <RecordTable
            key={String(graph) + tableVersion}
            d={d}
            expanded={graph ? databaseOpen : papersOpen}
            toggle={() =>
              graph ? showDatabase(!databaseOpen) : showPapers(!papersOpen)
            }
          />
        </article>
        {(edit || id) && (
          <section className="detail" key={edit ? "edit" : id}>
            <div className="bar">
              <button onClick={back}>
                <ArrowLeft />
                Back
              </button>
              <button
                aria-label="Close"
                onClick={() => set({ focus: [], edit: undefined })}
              >
                <X />
              </button>
            </div>
            {edit ? (
              <RecordEditor d={d} item={edit} />
            ) : (
              <RecordDetail d={d} id={id!} />
            )}
          </section>
        )}
      </main>
      {s.notice && (
        <button className="notice" onClick={() => set({ notice: "" })}>
          {s.notice}
          <X />
        </button>
      )}
    </>
  );
}
