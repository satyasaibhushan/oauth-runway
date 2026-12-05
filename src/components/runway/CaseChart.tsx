"use client";

import { useEffect, useRef, useState } from "react";
import { PHASE_KIND_WORDS, addDays, shortDate } from "@/lib/derive";
import { formatDays } from "@/lib/format";
import type { Guide } from "@/lib/guide-schema";
import { WaitBar, WaitLegend } from "./WaitBar";

type Phase = Guide["phases"][number];
type Range = { min: number; max: number };

/** Width of a phase with no published time, and of the open tail. Not to scale. */
const FIX = 96;
const MIN_LABEL = 56;

const isOpenPhase = (phase: Phase) => phase.kind !== "setup" && phase.days.max === 0;

/** Phase sums that disagree with production.days by more than 25 percent and 3 days get one range bar instead. */
export function phasesDisagree(phases: Phase[], days: Range | null): boolean {
  if (!days) return false;
  const off = (sum: number, target: number) => Math.abs(sum - target) > 0.25 * Math.max(target, 1) && Math.abs(sum - target) > 3;
  const min = phases.reduce((total, phase) => total + phase.days.min, 0);
  const max = phases.reduce((total, phase) => total + phase.days.max, 0);
  return off(min, days.min) || off(max, days.max);
}

function roundDomain(days: number): number {
  if (days < 28) return Math.max(7, Math.ceil(days / 7) * 7);
  return Math.ceil(days / 14) * 14;
}

type Segment = { phase: Phase; index: number; open: boolean; cum: number; days: number; breaks: number };

function layout(phases: Phase[], pick: "min" | "max"): Segment[] {
  let cum = 0;
  let breaks = 0;
  return phases.map((phase, index) => {
    const open = isOpenPhase(phase);
    const segment = { phase, index, open, cum, days: open ? 0 : phase.days[pick], breaks };
    if (open) breaks += 1;
    else cum += phase.days[pick];
    return segment;
  });
}

/**
 * The fast case and slow case, one bar each on a shared day axis, cut into
 * the guide's phases. Setup is ink, every wait is amber: solid in the fast
 * row, hatched in the slow one. Phases with no published time are fixed
 * dashed blocks outside the scale.
 */
export function CaseChart({
  phases,
  days,
  startDate = null,
  todayDay = null,
}: {
  phases: Phase[];
  days: Range | null;
  /** ISO date of the plan start, for a second line of dates under the ticks. */
  startDate?: string | null;
  /** Days since the plan start, drawn once the submit step is checked. */
  todayDay?: number | null;
}) {
  const plot = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  useEffect(() => {
    const element = plot.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  if (phasesDisagree(phases, days) && days) return <RangeFallback days={days} startDate={startDate} todayDay={todayDay} />;

  const fast = layout(phases, "min");
  const slow = layout(phases, "max");
  const openCount = phases.filter(isOpenPhase).length + (days ? 0 : 1);
  const scaled = slow.reduce((total, segment) => total + segment.days, 0);
  const domain = roundDomain(scaled);
  const scaledPx = Math.max(0, width - openCount * FIX);
  const step = domain <= 56 ? 7 : 14;

  const x = (cum: number, breaks: number) => `calc((100% - ${openCount * FIX}px) * ${cum / domain} + ${breaks * FIX}px)`;
  const w = (dayCount: number) => `calc((100% - ${openCount * FIX}px) * ${dayCount / domain})`;
  // A day's position on the axis follows the slow row's breaks.
  const breaksBefore = (day: number) => slow.filter((segment) => segment.open && segment.cum < day).length;

  const ticks: Array<{ day: number; label: string; sub: string | null }> = [];
  for (let day = 0; day <= domain; day += step) {
    ticks.push({
      day,
      label: day === 0 ? (startDate ? "Start" : "Today") : `Week ${day / 7}`,
      sub: startDate ? shortDate(addDays(startDate, day), startDate) : null,
    });
  }
  const tickPx = scaledPx / Math.max(1, ticks.length - 1);
  const thin = tickPx < 52 ? (tickPx < 26 ? 4 : 2) : 1;

  const lastScaled = (row: Segment[]) => {
    for (let index = row.length - 1; index >= 0; index--) if (!row[index].open && row[index].days > 0) return index;
    return -1;
  };

  const row = (segments: Segment[], kind: "fast" | "slow") => {
    const last = days ? lastScaled(segments) : -1;
    const end = segments.reduce((total, segment) => total + segment.days, 0);
    const endBreaks = segments.filter((segment) => segment.open).length;
    return (
      <div className="relative h-5">
        {segments.map((segment) => {
          if (segment.open) {
            return (
              <span
                key={segment.index}
                className="t-chart absolute inset-y-0 flex items-center overflow-hidden whitespace-nowrap border border-dashed border-wait-line px-1.5 text-wait-ink"
                style={{ left: x(segment.cum, segment.breaks), width: FIX - 2 }}
              >
                {kind === "slow" ? "No published time" : ""}
              </span>
            );
          }
          if (segment.days <= 0) return null;
          const setup = segment.phase.kind === "setup";
          const fill = setup ? "bg-ink" : kind === "fast" ? "bg-wait border border-wait-line" : "hatch border border-wait-line";
          return (
            <span
              key={segment.index}
              className={`absolute inset-y-0 ${fill}`}
              style={{
                left: x(segment.cum, segment.breaks),
                width: `calc(${w(segment.days)} - 2px)`,
                borderRadius: segment.index === last ? "0 3px 3px 0" : 0,
              }}
            />
          );
        })}
        {!days && (
          <span className="wbar-open t-chart h-full" style={{ left: x(end, endBreaks), right: 0, top: "50%" }}>
            {kind === "slow" ? "No published timeline" : ""}
          </span>
        )}
      </div>
    );
  };

  const today = todayDay !== null && todayDay >= 0 ? Math.min(todayDay, domain) : null;

  return (
    <figure className="m-0 min-w-0">
      <div className="grid grid-cols-[72px_minmax(0,1fr)] gap-x-3 sm:grid-cols-[84px_minmax(0,1fr)]">
        <div aria-hidden="true" className="flex flex-col">
          <div className="h-6" />
          <div className="t-chart flex h-5 items-center font-semibold">Fast case</div>
          <div className="h-3" />
          <div className="t-chart flex h-5 items-center font-semibold">Slow case</div>
        </div>
        <div ref={plot} className="relative min-w-0" aria-hidden="true">
          <div className="relative h-6">
            {slow.map((segment) => {
              const px = segment.open ? FIX : (scaledPx * segment.days) / domain;
              if (px < MIN_LABEL) return null;
              return (
                <span
                  key={segment.index}
                  className="t-chart muted absolute top-0 truncate px-0.5 text-center"
                  style={{ left: x(segment.cum, segment.breaks), width: segment.open ? FIX - 2 : `calc(${w(segment.days)} - 2px)` }}
                  title={segment.phase.label}
                >
                  {segment.phase.label}
                </span>
              );
            })}
          </div>
          {row(fast, "fast")}
          <div className="h-3" />
          {row(slow, "slow")}
          <div className="relative mt-2 border-t border-line" style={{ height: startDate ? 40 : 24 }}>
            {ticks.map((tick, index) => (
              <span key={tick.day}>
                <span className="absolute -top-px h-1.5 w-px bg-line-strong" style={{ left: x(tick.day, breaksBefore(tick.day)) }} />
                {index % thin === 0 && (
                  <span
                    className={`t-chart muted absolute top-1.5 whitespace-nowrap ${index === 0 ? "" : index === ticks.length - 1 ? "-translate-x-full" : "-translate-x-1/2"}`}
                    style={{ left: x(tick.day, breaksBefore(tick.day)) }}
                  >
                    {tick.label}
                    {tick.sub && <span className="block">{tick.sub}</span>}
                  </span>
                )}
              </span>
            ))}
          </div>
          {today !== null && (
            <>
              <span className="absolute top-5 w-px bg-ink" style={{ left: x(today, breaksBefore(today)), height: 68 }} />
              <span
                className="t-chart absolute top-0 z-10 -translate-x-1/2 whitespace-nowrap rounded bg-ink px-1.5 py-0.5 text-on-ink"
                style={{ left: x(today, breaksBefore(today)) }}
              >
                Today, day {todayDay}
              </span>
            </>
          )}
        </div>
      </div>

      <ul className="m-0 mt-4 grid list-none gap-x-6 gap-y-1.5 p-0 sm:grid-cols-2">
        {phases.map((phase, index) => (
          <li key={index} className="t-small flex min-w-0 items-baseline gap-2">
            <span
              aria-hidden="true"
              className={`key translate-y-px ${phase.kind === "setup" ? "key-ink" : isOpenPhase(phase) ? "key-open" : "key-hatch hatch"}`}
            />
            <span className="min-w-0">
              <span className="font-medium">{phase.label}</span>
              <span className="muted">
                {" "}
                {PHASE_KIND_WORDS[phase.kind]}, {isOpenPhase(phase) ? "no published time" : formatDays(phase.days).toLowerCase()}
              </span>
            </span>
          </li>
        ))}
      </ul>
      <figcaption className="t-small muted mt-3">
        Drawn to scale in days.{openCount > 0 && " Dashed parts have no published time and are not to scale."}
      </figcaption>
    </figure>
  );
}

/** One range bar on a day axis, for guides whose phase sums disagree with the stated range. */
function RangeFallback({ days, startDate, todayDay }: { days: Range; startDate: string | null; todayDay: number | null }) {
  const domain = roundDomain(days.max);
  const step = domain <= 56 ? 7 : 14;
  const ticks: number[] = [];
  for (let day = 0; day <= domain; day += step) ticks.push(day);
  return (
    <figure className="m-0">
      <div className="grid grid-cols-[72px_minmax(0,1fr)] gap-x-3 sm:grid-cols-[84px_minmax(0,1fr)]">
        <div className="t-chart flex h-10 items-center font-semibold">Approval</div>
        <div className="relative h-10 [--gutter:0px]">
          <WaitBar days={days} domain={domain} today={todayDay} />
        </div>
        <div />
        <div className="relative h-10 border-t border-line" aria-hidden="true">
          {ticks.map((day, index) => (
            <span
              key={day}
              className={`t-chart muted absolute top-1.5 whitespace-nowrap ${index === 0 ? "" : index === ticks.length - 1 ? "-translate-x-full" : "-translate-x-1/2"}`}
              style={{ left: `${(day / domain) * 100}%` }}
            >
              {day === 0 ? (startDate ? "Start" : "Today") : `Week ${day / 7}`}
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
