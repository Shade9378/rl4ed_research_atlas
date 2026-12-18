import { PublicationStatusOptions } from "../records/PublicationStatusOptions";
import { PaperTypeOptions } from "../records/PaperTypeOptions";
import { useState } from "react";
import {
  PanelLeftClose,
  PanelLeftOpen,
  Layers,
  Check,
  ChevronDown,
} from "lucide-react";
import { type Data, useAtlas, reset, set } from "../store";
import { RecordList } from "../records/RecordList";
import { SearchBox } from "../search/SearchBox";

export function PanelToggle() {
  const open = useAtlas((s) => s.sidebar);
  return (
    <button
      className="collapse panel-icon"
      aria-label="Toggle search panel"
      aria-expanded={open}
      title={open ? "Hide search panel" : "Show search panel"}
      onClick={(e) => {
        const keyboard = e.detail === 0;
        set({ sidebar: !open });
        if (keyboard)
          requestAnimationFrame(() =>
            document.querySelector<HTMLButtonElement>(".collapse")?.focus(),
          );
      }}
    >
      {open ? <PanelLeftClose /> : <PanelLeftOpen />}
    </button>
  );
}
export function Filters({ d }: { d: Data }) {
  const s = useAtlas(),
    { lo, hi, themes, q } = s;
  const [toggled, setToggled] = useState(false);
  const searching = !!q.trim();
  const expanded = searching === toggled;
  const themeOptions = d.of("theme");
  const allSelected =
    themeOptions.length > 0 && themeOptions.every((t) => themes.includes(t.id));
  function selectThemes(next: string[]) {
    set({ themes: next, stack: next.length > 1 });
  }
  const a = lo || d.min,
    b = hi || d.max;
  const pct = (n: number) => (100 * (n - d.min)) / (d.max - d.min || 1) + "%";
  return (
    <aside aria-label="Search and filters">
      <div className="panel-top">
        <PanelToggle />
        <SearchBox />
      </div>
      <div className="filtertitle">
        <button aria-expanded={expanded} onClick={() => setToggled(!toggled)}>
          Filters <ChevronDown />
        </button>
        <button
          onClick={() => {
            setToggled(false);
            reset();
          }}
        >
          Reset
        </button>
      </div>
      {expanded && (
        <>
          <label className="range">
            Publication year{" "}
            <span>
              {a} – {b}
            </span>
          </label>
          <div className="slider">
            <div
              style={{ left: pct(a), right: "calc(100% - " + pct(b) + ")" }}
            />
            {[a, b].map((v, i) => (
              <input
                key={i}
                type="range"
                aria-label={i ? "End year" : "Start year"}
                min={d.min}
                max={d.max}
                value={v}
                onChange={(e) =>
                  set(
                    i
                      ? { hi: Math.max(a, +e.target.value) }
                      : { lo: Math.min(b, +e.target.value) },
                  )
                }
              />
            ))}
          </div>
          <select
            aria-label="Publication status"
            value={s.status}
            onChange={(e) => set({ status: e.target.value })}
          >
            <PublicationStatusOptions papers={d.all} />
          </select>
          <select
            aria-label="Paper type"
            value={s.classification}
            onChange={(e) => set({ classification: e.target.value })}
          >
            <PaperTypeOptions papers={d.all} />
          </select>
          <div className="themehead">
            Themes
            <button
              type="button"
              disabled={!themeOptions.length}
              onClick={() =>
                selectThemes(allSelected ? [] : themeOptions.map((t) => t.id))
              }
            >
              {allSelected ? "Clear all" : "Select all"}
            </button>
            <small aria-live="polite">
              {themes.length ? themes.length + " selected" : "Papers"}
            </small>
          </div>
          {themeOptions.map((t) => (
            <button
              key={t.id}
              className={"theme " + (themes.includes(t.id) ? "on" : "")}
              aria-pressed={themes.includes(t.id)}
              onClick={() => {
                const next = themes.includes(t.id)
                  ? themes.filter((x) => x !== t.id)
                  : [...themes, t.id];
                selectThemes(next);
              }}
            >
              <i style={{ background: t.color }} />
              {t.title}
              <small>
                {themes.includes(t.id) ? (
                  <Check />
                ) : (
                  d.papers.filter((p) => p.themes?.includes(t.id)).length
                )}
              </small>
            </button>
          ))}
          {!s.graph && themes.length > 1 && (
            <button className="action" onClick={() => set({ stack: !s.stack })}>
              <Layers />
              {s.stack ? "Combine timelines" : "Stack timelines"}
            </button>
          )}
        </>
      )}
      {s.searchError ? (
        <p role="alert" className="query-error">
          {s.searchError}
        </p>
      ) : (
        searching && (
          <>
            <h4>
              {d.results.length} results · {s.structured ? "Advanced" : s.state}
            </h4>
            <RecordList rows={d.results} d={d} />
          </>
        )
      )}
    </aside>
  );
}
