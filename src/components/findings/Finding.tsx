import type { ReactNode } from "react";

/**
 * One numbered finding: a heading and a sentence or two on the left, the chart
 * on the right. Stacked on phones. A finding with no chart runs the text full width.
 */
export function Finding({ n, title, children, chart }: { n: number; title: string; children: ReactNode; chart?: ReactNode }) {
  const id = `finding-${n}`;
  return (
    <section aria-labelledby={id} className="grid gap-x-12 gap-y-5 py-8 first:pt-0 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      <div className="min-w-0">
        <h2 id={id} className="t-h2 m-0 flex gap-3">
          <span className="tnum muted w-5 flex-none" aria-hidden="true">
            {n}
          </span>
          <span>{title}</span>
        </h2>
        <div className="t-body measure m-0 mt-2 grid gap-2 lg:pl-8">{children}</div>
      </div>
      {chart && <div className="min-w-0">{chart}</div>}
    </section>
  );
}

/** A chart's own title and the unit it counts, so a bar is never read without its question. */
export function ChartPanel({ title, children, note }: { title: string; children: ReactNode; note?: ReactNode }) {
  return (
    <figure className="panel m-0 p-4 sm:p-5">
      <figcaption className="t-row m-0 mb-4">{title}</figcaption>
      {children}
      {note && <div className="t-small muted mt-4 border-t border-line pt-3">{note}</div>}
    </figure>
  );
}
