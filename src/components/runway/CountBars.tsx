export type CountBar = { label: string; value: number; fill?: "ink" | "wait" | "open"; detail?: string };

/** Simple horizontal bars with the count at each bar end. Hover a row for its detail. */
export function CountBars({ bars, max, labelWidth = 180 }: { bars: CountBar[]; max?: number; labelWidth?: number }) {
  const top = max ?? Math.max(1, ...bars.map((bar) => bar.value));
  return (
    <ul className="m-0 grid list-none gap-[10px] p-0">
      {bars.map((bar) => {
        const width = `${(bar.value / top) * 100}%`;
        const fill =
          bar.fill === "wait" ? "bg-wait border border-wait-line" : bar.fill === "open" ? "border border-dashed border-wait-line" : "bg-ink";
        return (
          <li key={bar.label} className="has-tip grid items-center gap-3" style={{ gridTemplateColumns: `min(${labelWidth}px, 40%) minmax(0, 1fr)` }} tabIndex={bar.detail ? 0 : undefined}>
            <span className="t-small min-w-0 break-words">{bar.label}</span>
            <span className="relative flex h-5 items-center pr-10">
              <span aria-hidden="true" className={`h-5 ${fill}`} style={{ width, borderRadius: "0 3px 3px 0", minWidth: bar.value ? 3 : 0 }} />
              <span className="t-chart ml-2 text-ink">{bar.value}</span>
            </span>
            {bar.detail && (
              <span className="tip" role="tooltip">
                {bar.detail}
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}
