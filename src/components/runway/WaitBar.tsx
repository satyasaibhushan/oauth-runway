import type { CSSProperties, ReactNode } from "react";

type Range = { min: number; max: number };

const pct = (value: number, domain: number) => `${Math.max(0, Math.min(100, (value / domain) * 100))}%`;

/** Width of the dashed tail after a partly known wait. Not to scale. */
export const TAIL_PX = 48;

/**
 * One wait mark on a day axis. Solid amber is the shortest reported wait,
 * hatched runs to the longest, a dashed open bar means no published
 * timeline, and a dot means same day. `open` adds a short dashed tail after
 * the hatched part: the published stages end there, the wait may not.
 * Positions are percentages of the parent track, so the parent sets the scale.
 *
 * `start` is the day the wait begins (you submit), `today` draws a marker.
 * `labelSide` "before" right-aligns the label before the bar's start.
 */
export function WaitBar({
  days,
  domain,
  start = 0,
  today,
  label,
  labelSide = "after",
  open = false,
  animate = true,
  sameDayText,
}: {
  days: Range | null;
  domain: number;
  start?: number;
  today?: number | null;
  label?: ReactNode;
  labelSide?: "after" | "before";
  open?: boolean;
  animate?: boolean;
  sameDayText?: string;
}) {
  const left = pct(start, domain);
  const marker = today !== undefined && today !== null ? <span aria-hidden="true" className="absolute inset-y-0 w-px bg-ink" style={{ left: pct(today, domain) }} /> : null;
  const before =
    label !== undefined && labelSide === "before" ? (
      <span className="t-chart absolute top-1/2 -translate-x-full -translate-y-1/2 whitespace-nowrap pr-2 text-ink" style={{ left }}>
        {label}
      </span>
    ) : null;

  if (!days) {
    return (
      <>
        <span aria-hidden="true" className="hold" style={{ left }} />
        <span aria-hidden="true" className="wbar-open t-chart" style={{ left: `calc(${left} + 3px)`, right: "calc(-1 * var(--gutter, 0px))" }}>
          No published timeline
        </span>
        {marker}
      </>
    );
  }

  if (days.max <= 1) {
    return (
      <>
        <span aria-hidden="true" className="wdot" style={{ left }} />
        <span className="t-chart absolute top-1/2 -translate-y-1/2 whitespace-nowrap text-ink" style={{ left: `calc(${left} + 10px)` }}>
          {sameDayText ?? (days.max === 0 ? "No wait" : "Same day")}
        </span>
        {marker}
      </>
    );
  }

  const width = `calc(${pct(Math.min(start + days.max, domain), domain)} - ${left})`;
  const solid = days.max > 0 ? `${(days.min / days.max) * 100}%` : "0%";
  const style: CSSProperties = { left, width };
  const tail = open ? TAIL_PX : 0;
  return (
    <>
      <span aria-hidden="true" className={`wbar ${animate ? "grow" : ""}`} style={style}>
        {days.min > 0 && <span className="solid" style={{ width: solid }} />}
        <span className="hatched hatch" />
      </span>
      {open && <span aria-hidden="true" className="wtail" style={{ left: `calc(${left} + ${width})`, width: TAIL_PX }} />}
      <span aria-hidden="true" className="hold" style={{ left }} />
      {label !== undefined && labelSide === "after" && (
        <span className="t-chart absolute top-1/2 -translate-y-1/2 whitespace-nowrap text-ink" style={{ left: `calc(${left} + ${width} + ${tail + 8}px)` }}>
          {label}
        </span>
      )}
      {before}
      {marker}
    </>
  );
}

/** The legend under every wait chart. */
export function WaitLegend({ extra, open = true, partly = false }: { extra?: string; open?: boolean; partly?: boolean }) {
  return (
    <p className="t-small muted m-0 flex flex-wrap items-center gap-x-4 gap-y-1">
      <span className="inline-flex items-center gap-1.5">
        <span className="key key-solid" /> Shortest reported wait
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="key key-hatch hatch" /> Longest reported wait
      </span>
      {partly && (
        <span className="inline-flex items-center gap-1.5">
          <span className="key key-open" /> A step with no published time follows
        </span>
      )}
      {open && (
        <span className="inline-flex items-center gap-1.5">
          <span className="key key-open" /> No published timeline
        </span>
      )}
      {extra && <span>{extra}</span>}
    </p>
  );
}
