import { useId, useEffect, useRef, useState } from "react";
import { Search, X, CircleHelp } from "lucide-react";
import { useAtlas, request, set } from "../store";

type SearchResult = { ids: string[]; structured: boolean; error?: string };
export function useSearch(query: string, synthesis = false) {
  const records = useAtlas((s) => s.records);
  const state = useAtlas((s) => s.state);
  const [result, receive] = useState<SearchResult>();
  const term = query.trim();
  useEffect(() => {
    receive(undefined);
    if (!term) return;
    const ctrl = new AbortController();
    const timer = setTimeout(() => {
      const params = new URLSearchParams({
        q: term,
        details: "true",
        synthesis: String(synthesis),
      });
      request("search?" + params, { signal: ctrl.signal })
        .then((data) => {
          if (!ctrl.signal.aborted) receive(data);
        })
        .catch((e) => {
          if (!ctrl.signal.aborted)
            receive({ ids: [], structured: false, error: e.message });
        });
    }, 220);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [term, records, state, synthesis]);
  return result;
}
const examples = [
  '"reinforcement learning"',
  "education AND reinforcement",
  "tutoring OR sequencing",
  "education NOT robotics",
  "(tutoring OR sequencing) AND RL",
  "personaliz*",
  'title:"adaptive learning"',
  'author:"Emma Brunskill"',
  'abstract:"offline reinforcement learning"',
  "year:2020-2026",
  'theme:"Curriculum and sequencing"',
  "venue:AIED",
];
export function SearchBox({
  database = false,
  synthesis = false,
  error,
}: {
  database?: boolean;
  synthesis?: boolean;
  error?: string;
}) {
  const { q, synthesisQuery, searchError } = useAtlas();
  const value = synthesis ? synthesisQuery : q;
  const invalid = synthesis ? error : searchError;
  const helpId = useId();
  const input = useRef<HTMLInputElement>(null);
  const change = (text: string) =>
    synthesis
      ? set({ synthesisQuery: text })
      : set({
          q: text,
          searchError: "",
          ...(!text.trim() ? { ids: null, structured: false } : {}),
        });
  const label = synthesis
    ? "Search synthesis"
    : database
      ? "Search database and graph"
      : "Search the literature";
  return (
    <div className="search">
      <Search />
      <input
        ref={input}
        aria-label={label}
        aria-invalid={!!invalid}
        title={invalid || undefined}
        placeholder={database || synthesis ? label : "Search papers and topics"}
        value={value}
        onChange={(e) => change(e.target.value)}
      />
      {value && (
        <button
          aria-label={synthesis ? "Clear synthesis search" : "Clear search"}
          onClick={() => {
            change("");
            input.current?.focus();
          }}
        >
          <X />
        </button>
      )}
      <button
        popoverTarget={helpId}
        aria-label="Advanced search help"
        title="Advanced search syntax and examples"
      >
        <CircleHelp />
      </button>
      <div popover="auto" id={helpId} className="query-help">
        <div className="row">
          <h2>Advanced search</h2>
          <button
            popoverTarget={helpId}
            popoverTargetAction="hide"
            aria-label="Close search help"
          >
            <X />
          </button>
        </div>
        <p>Examples:</p>
        {examples.map((text) => (
          <button
            key={text}
            onClick={(e) => {
              e.currentTarget.closest<HTMLElement>("[popover]")?.hidePopover();
              change(text);
              input.current?.focus();
            }}
          >
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}
