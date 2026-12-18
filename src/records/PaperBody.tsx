import { lazy, Suspense } from "react";
import { ArrowDown, ArrowUp, Plus, Trash } from "lucide-react";

const SectionText = lazy(() => import("./SectionText"));
type Section = { heading: string; text: string; field?: string };

export function PaperBody({ sections }: { sections: Section[] }) {
  return sections.map(({ heading, text }, i) => (
    <section className="paper-note" key={i}>
      <h4>{heading}</h4>
      <Suspense fallback={<p>{text}</p>}>
        <SectionText text={text} />
      </Suspense>
    </section>
  ));
}

export function BodyEditor({
  sections,
  onChange,
}: {
  sections: Section[];
  onChange: (sections: Section[]) => void;
}) {
  function edit(index: number, patch: Partial<Section>) {
    onChange(
      sections.map((section, i) =>
        i === index ? { ...section, ...patch } : section,
      ),
    );
  }
  function move(from: number, to: number) {
    const next = sections.slice();
    next.splice(to, 0, ...next.splice(from, 1));
    onChange(next);
  }
  return (
    <section className="body-editor">
      <h4>Body</h4>
      {sections.map(({ heading, text }, i) => (
        <div key={i}>
          <div className="section-heading">
            <input
              aria-label={`Section ${i + 1} heading`}
              placeholder="Section heading"
              required
              pattern=".*\S.*"
              value={heading}
              onChange={(e) => edit(i, { heading: e.target.value })}
            />
            <button
              type="button"
              aria-label={`Move section ${i + 1} up`}
              disabled={i === 0}
              onClick={() => move(i, i - 1)}
            >
              <ArrowUp />
            </button>
            <button
              type="button"
              aria-label={`Move section ${i + 1} down`}
              disabled={i === sections.length - 1}
              onClick={() => move(i, i + 1)}
            >
              <ArrowDown />
            </button>
            <button
              type="button"
              aria-label={`Remove section ${i + 1}`}
              onClick={() => {
                if (
                  !text ||
                  window.confirm(`Remove “${heading}” and its text?`)
                )
                  onChange(sections.filter((_, j) => j !== i));
              }}
            >
              <Trash />
            </button>
          </div>
          <textarea
            aria-label={`Section ${i + 1} text`}
            placeholder="Section text · Markdown and LaTeX supported"
            rows={5}
            value={text}
            onChange={(e) => edit(i, { text: e.target.value })}
          />
        </div>
      ))}
      <button
        type="button"
        className="action"
        onClick={() => onChange([...sections, { heading: "", text: "" }])}
      >
        <Plus />
        Add section
      </button>
    </section>
  );
}
