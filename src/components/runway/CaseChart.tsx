"use client";

import { useEffect, useRef, useState } from "react";
import { PHASE_KIND_WORDS, addDays, shortDate } from "@/lib/derive";
import { formatDays } from "@/lib/format";
import type { Guide } from "@/lib/guide-schema";
import { WaitBar, WaitLegend } from "./WaitBar";

type Phase = Guide["phases"][number];
type Range = { min: number; max: number };

/** The zone for time with no published end: right of the axis, past an 8px gap, never scaled. Narrow plots get a short zone without text. */
const TAIL = 116;
const TAIL_NARROW = 48;
const NARROW_PLOT = 420;
const GAP = 8;
/** Estimated width of one character of a 12px chart label. */
const CHAR_PX = 6.4;
const MIN_LABEL = 56;
const LABEL_CHARS = 24;

const isOpenPhase = (phase: Phase) => phase.kind !== "setup" && phase.days.max === 0;

/** Phase sums that disagree with production.days by more than 25 percent and 3 days get one range bar instead. */
export function phasesDisagree(phases: Phase[], days: Range | null): boolean {
  if (!days) return false;
  const off = (sum: number, target: number) => Math.abs(sum - target) > 0.25 * Math.max(target, 1) && Math.abs(sum - target) > 3;
  const min = phases.reduce((total, phase) => total + phase.days.min, 0);
  const max = phases.reduce((total, phase) => total + phase.days.max, 0);
  return off(min, days.min) || off(max, days.max);
}

/** A label without parentheticals, for the legend. */
export function phaseLabel(label: string): string {
  return label.replace(/\s*\([^)]*\)/g, "").replace(/\s+/g, " ").trim();
}

/** At most 24 characters for the label above a segment: no parenthetical, no "estimate", cut on a word. */
export function shortPhaseLabel(label: string): string {
  const text = phaseLabel(label)
    .replace(/\bestimates? for\b/gi, "")
    .replace(/\bestimates?\b/gi, "")
    .replace(/^\s*(google|provider)\s+/i, "")
    .replace(/\s+/g, " ")
    .trim();
  const clean = text ? text[0].toUpperCase() + text.slice(1) : text;
  if (clean.length <= LABEL_CHARS) return clean;
  const cut = clean.slice(0, LABEL_CHARS + 1).replace(/\s+\S*$/, "");
  return (cut || clean.slice(0, LABEL_CHARS)).replace(/[,\s]+$/, "");
}

/** End on a week when the remainder is more than 2 days; otherwise end on the longest wait itself. */
export function caseDomain(days: number): number {
  if (days <= 0) return 7;
  const remainder = days % 7;
  return remainder > 2 ? days + (7 - remainder) : Math.max(1, days);
}

type Segment = { phase: Phase; index: number; cum: number; days: number };

function layout(phases: Phase[], pick: "min" | "max"): Segment[] {
  let cum = 0;
  return phases.map((phase, index) => {
    const segment = { phase, index, cum, days: phase.days[pick] };
    cum += phase.days[pick];
    return segment;
  });
}

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    setWidth(element.getBoundingClientRect().width);
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

/**
 * The fast case and slow case, one bar each on a shared day axis, cut into
 * the guide's phases. Setup is ink, every wait is amber: solid in the fast
 * row, hatched in the slow one. Time with no published end sits in its own
 * dashed zone right of the axis, at the same place in both rows.
 */
export function CaseChart({
  phases: rawPhases,
  days,
  provider,
  hasSubmitStep = true,
  startDate = null,
  todayDay = null,
}: {
  phases: Phase[];
  days: Range | null;
  provider: string;
  /** False when no step starts the clock, so the empty state says the day count stays off. */
  hasSubmitStep?: boolean;
  /** ISO date of the plan start, for a second line of dates under the ticks. */
  startDate?: string | null;
  /** Days since the plan start, drawn once the submit step is checked. */
  todayDay?: number | null;
}) {
  const [plot, width] = useWidth();
  const stages = rawPhases.filter((phase) => phase.kind !== "setup");
  const bounded = stages.filter((phase) => !isOpenPhase(phase));
  // One review stage: draw it with production.days so the chart and the verdict say the same range.
  const phases = days && bounded.length === 1 ? rawPhases.map((phase) => (phase === bounded[0] ? { ...phase, days } : phase)) : rawPhases;

  if (!days && bounded.length === 0) {
    return (
      <p className="m-0">
        {provider} publishes no timeline, so there is nothing to draw.{" "}
        <span className="muted">{hasSubmitStep ? "Day counting starts when you check the submit step." : "No step in this guide starts the clock, so nothing counts days."}</span>
      </p>
    );
  }
  if (days && phasesDisagree(phases, days)) return <RangeFallback days={days} startDate={startDate} todayDay={todayDay} />;

  const drawn = phases.filter((phase) => !isOpenPhase(phase));
  const openPhases = phases.filter(isOpenPhase);
  const tail = !days || openPhases.length > 0;
  const fast = layout(drawn, "min");
  const slow = layout(drawn, "max");
  const scaled = slow.reduce((total, segment) => total + segment.days, 0);
  const domain = caseDomain(scaled);
  const tailWidth = width < NARROW_PLOT ? TAIL_NARROW : TAIL;
  const tailPx = tail ? tailWidth + GAP : 0;
  const scaledPx = Math.max(40, width - tailPx);
  const step = domain <= 56 ? 7 : 14;

  const x = (day: number) => `calc((100% - ${tailPx}px) * ${Math.min(day, domain) / domain})`;
  const w = (count: number) => `calc((100% - ${tailPx}px) * ${count / domain})`;

  const ticks: Array<{ day: number; label: string; sub: string | null }> = [];
  for (let day = 0; day < domain; day += step) ticks.push({ day, label: day === 0 ? (startDate ? "Start" : "Today") : `Week ${day / 7}`, sub: null });
  // The last tick ends the axis; a lone tick just before it would collide.
  if (ticks.length > 1 && domain - ticks[ticks.length - 1].day < step * 0.45) ticks.pop();
  ticks.push({ day: domain, label: domain % 7 === 0 ? `Week ${domain / 7}` : `Day ${domain}`, sub: null });
  for (const tick of ticks) tick.sub = startDate ? shortDate(addDays(startDate, tick.day), startDate) : null;
  // Always print the first and last labels, then walk left keeping each label that clears its neighbours.
  const extent = (index: number) => {
    const at = (scaledPx * ticks[index].day) / domain;
    const labelPx = Math.max(ticks[index].label.length, ticks[index].sub?.length ?? 0) * CHAR_PX;
    const left = index === 0 ? at : index === ticks.length - 1 ? at - labelPx : at - labelPx / 2;
    return { left, right: left + labelPx };
  };
  const shown = new Set<number>([0, ticks.length - 1]);
  const firstRight = extent(0).right;
  let leftEdge = extent(ticks.length - 1).left;
  for (let index = ticks.length - 2; index > 0; index--) {
    const { left, right } = extent(index);
    if (right < leftEdge - 10 && left > firstRight + 10) {
      shown.add(index);
      leftEdge = left;
    }
  }

  const lastIndex = (row: Segment[]) => {
    for (let index = row.length - 1; index >= 0; index--) if (row[index].days > 0) return index;
    return -1;
  };

  const row = (segments: Segment[], kind: "fast" | "slow") => {
    const last = lastIndex(segments);
    return (
      <div className="relative h-5">
        {segments.map((segment, position) => {
          if (segment.days <= 0) return null;
          const setup = segment.phase.kind === "setup";
          const fill = setup ? "bg-ink" : kind === "fast" ? "bg-wait border border-wait-line" : "hatch border border-wait-line";
          return (
            <span
              key={segment.index}
              className={`absolute inset-y-0 ${fill}`}
              style={{ left: x(segment.cum), width: `calc(${w(segment.days)} - 2px)`, borderRadius: position === last && !tail ? "0 3px 3px 0" : 0 }}
            />
          );
        })}
        {kind === "fast" && segments.every((segment) => segment.phase.kind === "setup" || segment.days === 0) && (
          <span className="t-chart muted absolute inset-y-0 flex items-center whitespace-nowrap" style={{ left: `calc(${x(segments.reduce((total, segment) => total + segment.days, 0))} + 6px)` }}>
            No published minimum
          </span>
        )}
        {tail && (
          <span
            className="t-chart absolute inset-y-0 flex items-center justify-center overflow-hidden whitespace-nowrap border border-dashed border-wait-line px-1 text-wait-ink"
            style={{ right: 0, width: tailWidth }}
          >
            {kind === "slow" && tailWidth === TAIL ? "No published time" : ""}
          </span>
        )}
      </div>
    );
  };

  const past = todayDay !== null && todayDay > domain;
  const today = todayDay !== null && todayDay >= 0 ? Math.min(todayDay, domain) : null;
  const rowsHeight = 24 + 20 + 12 + 20;

  return (
    <figure className="m-0 min-w-0">
      <div className="grid grid-cols-[72px_minmax(0,1fr)] gap-x-3 sm:grid-cols-[84px_minmax(0,1fr)]">
        <div aria-hidden="true" className="flex flex-col">
          {today !== null && <div className="h-6" />}
          <div className="h-6" />
          <div className="t-chart flex h-5 items-center font-semibold">Fast case</div>
          <div className="h-3" />
          <div className="t-chart flex h-5 items-center font-semibold">Slow case</div>
        </div>
        <div ref={plot} className="relative min-w-0" aria-hidden="true">
          {today !== null && (
            <div className="relative h-6">
              {past ? (
                <span className="t-chart absolute right-0 top-0 inline-flex items-center gap-1 whitespace-nowrap rounded bg-ink px-1.5 py-0.5 text-on-ink">
                  Day {todayDay}, past the chart
                  <svg width="8" height="8" viewBox="0 0 8 8" aria-hidden="true">
                    <path d="M2.5 1.5 5 4 2.5 6.5" stroke="currentColor" strokeWidth="1.4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </span>
              ) : (
                <span
                  className="t-chart absolute top-0 z-10 -translate-x-1/2 whitespace-nowrap rounded bg-ink px-1.5 py-0.5 text-on-ink"
                  style={{ left: `clamp(48px, ${x(today)}, calc(100% - 48px))` }}
                >
                  Today, day {todayDay}
                </span>
              )}
            </div>
          )}
          <div className="relative h-6">
            {slow.map((segment) => {
              if (segment.days <= 0) return null;
              const px = (scaledPx * segment.days) / domain;
              if (px < MIN_LABEL) return null;
              return (
                <span
                  key={segment.index}
                  className="t-chart muted absolute top-1 truncate px-0.5"
                  style={{ left: x(segment.cum), width: `calc(${w(segment.days)} - 2px)` }}
                  title={segment.phase.label}
                >
                  {shortPhaseLabel(segment.phase.label)}
                </span>
              );
            })}
          </div>
          {row(fast, "fast")}
          <div className="h-3" />
          {row(slow, "slow")}
          <div className="relative mt-2 border-t border-line" style={{ height: startDate ? 40 : 24, marginRight: tailPx }}>
            {ticks.map((tick, index) => (
              <span key={tick.day}>
                <span className="absolute -top-px h-1.5 w-px bg-line-strong" style={{ left: `${(tick.day / domain) * 100}%` }} />
                {shown.has(index) && (
                  <span
                    className={`t-chart muted absolute top-1.5 whitespace-nowrap ${index === 0 ? "" : index === ticks.length - 1 ? "-translate-x-full" : "-translate-x-1/2"}`}
                    style={{ left: `${(tick.day / domain) * 100}%` }}
                  >
                    {tick.label}
                    {tick.sub && <span className="block">{tick.sub}</span>}
                  </span>
                )}
              </span>
            ))}
          </div>
          {today !== null && !past && <span className="absolute w-px bg-ink" style={{ left: x(today), top: 24, height: rowsHeight }} />}
        </div>
      </div>

      <ul className="m-0 mt-4 grid list-none gap-x-6 gap-y-1.5 p-0 sm:grid-cols-2">
        <li className="t-small flex min-w-0 items-baseline gap-2">
          <span aria-hidden="true" className="key key-solid translate-y-px" />
          <span className="min-w-0">
            <span className="font-medium">Fast case:</span> <span className="muted">every phase at its shortest</span>
          </span>
        </li>
        <li className="t-small flex min-w-0 items-baseline gap-2">
          <span aria-hidden="true" className="key key-hatch hatch translate-y-px" />
          <span className="min-w-0">
            <span className="font-medium">Slow case:</span> <span className="muted">every phase at its longest</span>
          </span>
        </li>
        {phases.map((phase, index) => (
          <li key={index} className="t-small flex min-w-0 items-baseline gap-2">
            <span aria-hidden="true" className={`key translate-y-px ${phase.kind === "setup" ? "key-ink" : isOpenPhase(phase) ? "key-open" : "key-hatch hatch"}`} />
            <span className="min-w-0">
              <span className="font-medium">{phaseLabel(phase.label)}</span>
              <span className="muted">
                {" "}
                {PHASE_KIND_WORDS[phase.kind]}, {isOpenPhase(phase) ? "no published time" : formatDays(phase.days).toLowerCase()}
              </span>
            </span>
          </li>
        ))}
        {!days && (
          <li className="t-small flex min-w-0 items-baseline gap-2">
            <span aria-hidden="true" className="key key-open translate-y-px" />
            <span className="muted min-w-0">{provider} publishes no total for the approval</span>
          </li>
        )}
      </ul>
      <figcaption className="t-small muted mt-3">
        Drawn to scale in days.{tail && " The dashed zone has no published time and is not to scale."}
      </figcaption>
    </figure>
  );
}

/** One range bar on a day axis, for guides whose phase sums disagree with the stated range. */
function RangeFallback({ days, startDate, todayDay }: { days: Range; startDate: string | null; todayDay: number | null }) {
  const domain = caseDomain(days.max);
  const step = domain <= 56 ? 7 : 14;
  const ticks: number[] = [];
  for (let day = 0; day < domain; day += step) ticks.push(day);
  if (ticks.length > 1 && domain - ticks[ticks.length - 1] < step * 0.45) ticks.pop();
  ticks.push(domain);
  return (
    <figure className="m-0">
      <div className="grid grid-cols-[72px_minmax(0,1fr)] gap-x-3 sm:grid-cols-[84px_minmax(0,1fr)]">
        <div className="t-chart flex h-10 items-center font-semibold">Approval</div>
        <div className="relative h-10 [--gutter:0px]">
          <WaitBar days={days} domain={domain} today={todayDay !== null ? Math.min(todayDay, domain) : null} />
        </div>
        <div />
        <div className="relative h-10 border-t border-line" aria-hidden="true">
          {ticks.map((day, index) => (
            <span
              key={day}
              className={`t-chart muted absolute top-1.5 whitespace-nowrap ${index === 0 ? "" : index === ticks.length - 1 ? "-translate-x-full" : "-translate-x-1/2"}`}
              style={{ left: `${(day / domain) * 100}%` }}
            >
              {day === 0 ? (startDate ? "Start" : "Today") : day % 7 === 0 ? `Week ${day / 7}` : `Day ${day}`}
              {startDate && <span className="block">{shortDate(addDays(startDate, day), startDate)}</span>}
            </span>
          ))}
        </div>
      </div>
      <div className="mt-2">
        <WaitLegend open={false} />
      </div>
      <figcaption className="t-small muted mt-2">
        Drawn to scale in days. The phases this guide lists do not add up to its stated range, so this shows the range alone.
      </figcaption>
    </figure>
  );
}
