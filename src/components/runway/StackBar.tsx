export type StackSegment = { label: string; value: number; fill: "agent" | "agent-wash" | "ink" | "done" | "wait" | "line" };

const FILL: Record<StackSegment["fill"], string> = {
  agent: "bg-agent",
  "agent-wash": "bg-agent-wash border border-agent",
  ink: "bg-ink",
  done: "bg-done",
  wait: "bg-wait border border-wait-line",
  line: "bg-line",
};

/** One stacked horizontal bar with the name and count under each segment, and a legend. */
export function StackBar({ segments, unit = "steps", title }: { segments: StackSegment[]; unit?: string; title?: string }) {
  const total = segments.reduce((sum, segment) => sum + segment.value, 0);
  const shown = segments.filter((segment) => segment.value > 0);
  if (!total) return null;
  return (
    <figure className="m-0">
      <div className="flex h-4 gap-[2px]" role="img" aria-label={`${title ? `${title}: ` : ""}${shown.map((s) => `${s.label} ${s.value}`).join(", ")}`}>
        {shown.map((segment, index) => (
          <span
            key={segment.label}
            className={FILL[segment.fill]}
            style={{ flex: `${segment.value} 0 0`, borderRadius: index === shown.length - 1 ? "0 3px 3px 0" : 0, minWidth: 3 }}
          />
        ))}
      </div>
      <ul className="m-0 mt-3 grid list-none gap-1.5 p-0 sm:hidden" aria-hidden="true">
        {shown.map((segment) => (
          <li key={segment.label} className="t-small flex items-center gap-2">
            <span className={`h-2.5 w-4 flex-none ${FILL[segment.fill]}`} />
            <span className="font-medium">{segment.label}</span>
            <span className="muted tnum">
              {segment.value} {segment.value === 1 ? unit.replace(/s$/, "") : unit}, {Math.round((segment.value / total) * 100)}%
            </span>
          </li>
        ))}
      </ul>
      <div className="mt-2 hidden gap-[2px] sm:flex" aria-hidden="true">
        {shown.map((segment) => (
          <span key={segment.label} className="t-small min-w-0" style={{ flex: `${segment.value} 0 0`, minWidth: 72 }}>
            <span className="block break-words font-medium">{segment.label}</span>
            <span className="muted tnum block">
              {segment.value} {segment.value === 1 ? unit.replace(/s$/, "") : unit}, {Math.round((segment.value / total) * 100)}%
            </span>
          </span>
        ))}
      </div>
    </figure>
  );
}
