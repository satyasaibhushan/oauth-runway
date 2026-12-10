"use client";

import { GATE, type GateFilter, type HomeStats } from "@/lib/home";

const SOFT = new Set(["self-serve", "partner-gated"]);
const appCount = (count: number) => `${count} ${count === 1 ? "app" : "apps"}`;

/**
 * The library in one row of figures, then the gate bar: one segment per gate,
 * sized by its count. A segment is a button that filters the directory, so
 * the bar is a control and not a chart of waits.
 */
export function StatsStrip({ stats, gate, onPickGate }: { stats: HomeStats; gate: GateFilter; onPickGate: (gate: Exclude<GateFilter, "all">) => void }) {
  const segments = stats.gates.filter((entry) => entry.count > 0);
  return (
    <section aria-labelledby="stats-title" className="mt-12">
      <h2 id="stats-title" className="sr-only">
        The library in numbers
      </h2>
      <ul className="stats">
        {stats.lines.map((line) => (
          <li key={line.label}>
            <span className="t-figure num">{line.value}</span>
            <span className="t-small text-muted">{line.label}</span>
          </li>
        ))}
      </ul>
      {segments.length > 0 && (
        <>
          <div className="gatebar mt-5" role="group" aria-label="Apps by gate. Pick a gate to filter the list below." data-filtered={gate !== "all"}>
            {segments.map(({ difficulty, count }) => {
              const meta = GATE[difficulty];
              return (
                <button
                  key={difficulty}
                  type="button"
                  className={`gatebar-seg has-tip tone-${meta.tone} ${SOFT.has(difficulty) ? "soft" : ""}`}
                  style={{ flex: `${count} 1 0` }}
                  aria-label={`${meta.label}, ${appCount(count)}`}
                  aria-pressed={gate === meta.filter}
                  onClick={() => onPickGate(meta.filter)}
                >
                  <span className="tip" aria-hidden="true">
                    {meta.label}: {appCount(count)}
                  </span>
                </button>
              );
            })}
          </div>
          {/* The buttons above carry the same names and counts for assistive tech. */}
          <ul className="gate-legend t-micro mt-3" aria-hidden="true">
            {segments.map(({ difficulty, count }) => (
              <li key={difficulty} className={`tone-${GATE[difficulty].tone}`}>
                <span className={`gate-swatch ${SOFT.has(difficulty) ? "soft" : ""}`} />
                {GATE[difficulty].label} <span className="tnum text-faint">{count}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
