"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { DIFFICULTIES, DIFFICULTY_META, formatDays, formatMinutes, midpoint, type GuideSummary } from "@/lib/format";

/**
 * Scatter of every guide. x is the wait before any user can connect: a "same day"
 * bucket, then a log scale from one day up, then a bucket for guides that state
 * no upper bound. y is minutes to a working dev app, also on a log scale.
 *
 * The chart is laid out in real pixels for the measured width, so labels stay
 * readable on a phone instead of shrinking with a viewBox.
 */

type Dot = { guide: GuideSummary; x: number; y: number; zone: "same-day" | "scaled" | "open" };
type Label = { slug: string; text: string; x: number; y: number; anchor: "start" | "end" | "middle" };
type Box = { x0: number; y0: number; x1: number; y1: number };

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
/** One decimal is plenty for pixels and keeps server and client markup identical. */
const round = (value: number) => Math.round(value * 10) / 10;
const overlaps = (a: Box, b: Box) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;

/** days, label, short label for narrow charts */
const X_TICKS: Array<[number, string, string]> = [
  [1, "1 day", "1 d"],
  [7, "1 week", "1 wk"],
  [30, "1 month", "1 mo"],
  [90, "3 months", "3 mo"],
  [180, "6 months", "6 mo"],
  [365, "1 year", "1 yr"],
];
const Y_TICKS: Array<[number, string]> = [
  [2, "2 min"],
  [5, "5 min"],
  [15, "15 min"],
  [30, "30 min"],
  [60, "1 hr"],
  [240, "4 hr"],
  [1440, "1 day"],
];

function buildChart(guides: GuideSummary[], width: number) {
  const height = width >= 900 ? 420 : width >= 560 ? 380 : 360;
  const radius = width >= 560 ? 6.5 : 5.5;
  const plot = { x0: 52, x1: width - 10, y0: 30, y1: height - 48 };
  const plotWidth = plot.x1 - plot.x0;
  const gap = 10;

  const zoneOf = (guide: GuideSummary): Dot["zone"] => (guide.prodDays === null ? "open" : guide.prodDays.max <= 1 ? "same-day" : "scaled");
  const share = (zone: Dot["zone"]) => guides.filter((guide) => zoneOf(guide) === zone).length / Math.max(guides.length, 1);
  const bucketWidth = (zone: Dot["zone"]) => round(clamp(plotWidth * share(zone) * 0.85, width >= 560 ? 104 : 78, plotWidth * 0.3));

  const sameDay = { x0: plot.x0, x1: plot.x0 + bucketWidth("same-day") };
  const open = { x0: plot.x1 - bucketWidth("open"), x1: plot.x1 };
  const scaled = { x0: sameDay.x1 + gap, x1: open.x0 - gap };

  const waits = guides.flatMap((guide) => (guide.prodDays && guide.prodDays.max > 1 ? [midpoint(guide.prodDays)] : []));
  const maxDays = Math.max(90, ...waits.map((days) => days * 1.2));
  const xOfDays = (days: number) => round(scaled.x0 + (Math.log(clamp(days, 1, maxDays)) / Math.log(maxDays)) * (scaled.x1 - scaled.x0));

  const minutes = guides.map((guide) => midpoint(guide.devMinutes)).filter((value) => value > 0);
  const low = Math.min(5, ...minutes) / 1.4;
  const high = Math.max(60, ...minutes) * 1.4;
  const yOfMinutes = (value: number) =>
    round(plot.y1 - ((Math.log(clamp(value, low, high)) - Math.log(low)) / (Math.log(high) - Math.log(low))) * (plot.y1 - plot.y0));

  // Place dots, nudging sideways (then up or down a row) when two guides share a spot.
  const step = radius * 2 + 1.5;
  const dots: Dot[] = [];
  const free = (x: number, y: number) => dots.every((dot) => Math.hypot(dot.x - x, dot.y - y) >= step - 0.01);
  const ordered = [...guides].sort((a, b) => Number(b.notable) - Number(a.notable) || a.name.localeCompare(b.name));

  for (const guide of ordered) {
    const zone = zoneOf(guide);
    const band = zone === "same-day" ? sameDay : zone === "open" ? open : scaled;
    const baseX = zone === "scaled" && guide.prodDays ? xOfDays(midpoint(guide.prodDays)) : (band.x0 + band.x1) / 2;
    const baseY = yOfMinutes(midpoint(guide.devMinutes));
    const reach = zone === "scaled" ? 3 : Math.floor((band.x1 - band.x0) / 2 / step);
    let placed: { x: number; y: number } | null = null;

    for (let row = 0; row < 14 && !placed; row++) {
      for (const rowSign of row === 0 ? [0] : [-1, 1]) {
        const y = clamp(baseY + rowSign * row * step * 0.9, plot.y0 + radius, plot.y1 - radius);
        const stagger = row % 2 ? step / 2 : 0;
        for (let k = 0; k <= reach && !placed; k++) {
          for (const sign of k === 0 ? [1] : [1, -1]) {
            const x = baseX + sign * k * step + stagger;
            if (x < band.x0 + radius || x > band.x1 - radius) continue;
            if (free(x, y)) {
              placed = { x, y };
              break;
            }
          }
        }
        if (placed) break;
      }
    }
    dots.push({ guide, zone, x: round(placed?.x ?? baseX), y: round(placed?.y ?? baseY) });
  }

  const wide = width >= 560;
  const xTicks: Array<{ x: number; label: string }> = [];
  for (const [days, label, short] of X_TICKS) {
    if (days > maxDays) break;
    const x = xOfDays(days);
    const previous = xTicks[xTicks.length - 1];
    if (!previous || x - previous.x >= (wide ? 56 : 30)) xTicks.push({ x, label: wide ? label : short });
  }
  const yTicks = Y_TICKS.filter(([value]) => value >= low && value <= high)
    .map(([value, label]) => ({ y: yOfMinutes(value), label }))
    .filter((tick, index, all) => index === 0 || all[index - 1].y - tick.y >= 22);

  return { width, height, radius, plot, sameDay, scaled, open, dots, xTicks, yTicks, xOfDays };
}

/** Greedy labelling: notable guides first, each trying eight positions around its dot, skipping any that collide. */
function placeLabels(chart: ReturnType<typeof buildChart>, active: Set<string>, limit: number): Label[] {
  const { dots, radius, plot } = chart;
  const dotBoxes = dots.map((dot) => ({ slug: dot.guide.slug, x0: dot.x - radius - 1, x1: dot.x + radius + 1, y0: dot.y - radius - 1, y1: dot.y + radius + 1 }));
  const taken: Box[] = [];
  const labels: Label[] = [];
  const candidates = dots
    .filter((dot) => active.has(dot.guide.slug))
    .sort((a, b) => Number(b.guide.notable) - Number(a.guide.notable) || a.guide.name.length - b.guide.name.length);

  for (const dot of candidates) {
    if (labels.length >= limit) break;
    const text = dot.guide.name;
    const w = text.length * 6.5 + 4;
    const h = 13;
    const off = radius + 4;
    const options: Array<{ x: number; y: number; anchor: Label["anchor"]; box: Box }> = [
      { x: dot.x + off, y: dot.y + 4, anchor: "start", box: { x0: dot.x + off, x1: dot.x + off + w, y0: dot.y - 7, y1: dot.y + 6 } },
      { x: dot.x - off, y: dot.y + 4, anchor: "end", box: { x0: dot.x - off - w, x1: dot.x - off, y0: dot.y - 7, y1: dot.y + 6 } },
      { x: dot.x, y: dot.y - off - 1, anchor: "middle", box: { x0: dot.x - w / 2, x1: dot.x + w / 2, y0: dot.y - off - h, y1: dot.y - off + 1 } },
      { x: dot.x, y: dot.y + off + 10, anchor: "middle", box: { x0: dot.x - w / 2, x1: dot.x + w / 2, y0: dot.y + off - 1, y1: dot.y + off + h } },
      { x: dot.x + off - 2, y: dot.y - off + 3, anchor: "start", box: { x0: dot.x + off - 2, x1: dot.x + off - 2 + w, y0: dot.y - off - 8, y1: dot.y - off + 5 } },
      { x: dot.x + off - 2, y: dot.y + off + 6, anchor: "start", box: { x0: dot.x + off - 2, x1: dot.x + off - 2 + w, y0: dot.y + off - 5, y1: dot.y + off + 8 } },
      { x: dot.x - off + 2, y: dot.y - off + 3, anchor: "end", box: { x0: dot.x - off + 2 - w, x1: dot.x - off + 2, y0: dot.y - off - 8, y1: dot.y - off + 5 } },
      { x: dot.x - off + 2, y: dot.y + off + 6, anchor: "end", box: { x0: dot.x - off + 2 - w, x1: dot.x - off + 2, y0: dot.y + off - 5, y1: dot.y + off + 8 } },
    ];
    const fit = options.find(
      ({ box }) =>
        box.x0 >= plot.x0 - 2 &&
        box.x1 <= plot.x1 + 2 &&
        box.y0 >= plot.y0 - 12 &&
        box.y1 <= plot.y1 + 2 &&
        !taken.some((other) => overlaps(box, other)) &&
        !dotBoxes.some((other) => other.slug !== dot.guide.slug && overlaps(box, other)),
    );
    if (!fit) continue;
    taken.push(fit.box);
    labels.push({ slug: dot.guide.slug, text, x: round(fit.x), y: round(fit.y), anchor: fit.anchor });
  }
  return labels;
}

export function DifficultyMap({ guides, active }: { guides: GuideSummary[]; active: Set<string> }) {
  const frame = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(1100);
  const [hovered, setHovered] = useState<string | null>(null);

  useEffect(() => {
    const element = frame.current;
    if (!element) return;
    const measure = () => setWidth(Math.max(280, Math.round(element.clientWidth)));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const chart = useMemo(() => buildChart(guides, width), [guides, width]);
  const labels = useMemo(() => placeLabels(chart, active, width >= 900 ? 40 : width >= 560 ? 22 : 12), [chart, active, width]);
  const { plot, sameDay, scaled, open, radius, height } = chart;
  const tip = hovered ? chart.dots.find((dot) => dot.guide.slug === hovered) : null;
  const axisY = plot.y1 + 18;

  return (
    <div ref={frame} className="relative">
      <svg
        className="map-svg"
        viewBox={`0 0 ${chart.width} ${height}`}
        role="img"
        aria-label={`Scatter chart of ${guides.length} providers by time to a working dev app and wait before any user can connect. The same data is in the cards below.`}
      >
        <rect x={sameDay.x0} y={plot.y0 - 14} width={sameDay.x1 - sameDay.x0} height={plot.y1 - plot.y0 + 14} rx="6" fill="var(--wash)" />
        <rect x={open.x0} y={plot.y0 - 14} width={open.x1 - open.x0} height={plot.y1 - plot.y0 + 14} rx="6" fill="var(--wash)" />

        {chart.yTicks.map((tick) => (
          <g key={tick.label}>
            <line x1={plot.x0} x2={plot.x1} y1={tick.y} y2={tick.y} stroke="var(--line)" strokeDasharray="2 4" />
            <text x={plot.x0 - 8} y={tick.y + 4} textAnchor="end">
              {tick.label}
            </text>
          </g>
        ))}
        {chart.xTicks.map((tick) => (
          <g key={tick.label}>
            <line x1={tick.x} x2={tick.x} y1={plot.y0 - 14} y2={plot.y1} stroke="var(--line)" strokeDasharray="2 4" />
            <text x={tick.x} y={axisY} textAnchor={tick.x > scaled.x1 - 24 ? "end" : tick.x < scaled.x0 + 24 ? "start" : "middle"}>
              {tick.label}
            </text>
          </g>
        ))}
        <line x1={scaled.x0} x2={scaled.x1} y1={plot.y1} y2={plot.y1} stroke="var(--line-strong)" />

        <text x={(sameDay.x0 + sameDay.x1) / 2} y={axisY} textAnchor="middle" className="axis-title">
          Same day
        </text>
        <text x={(open.x0 + open.x1) / 2} y={axisY} textAnchor="middle" className="axis-title">
          No set timeline
        </text>
        <text x={(scaled.x0 + scaled.x1) / 2} y={height - 8} textAnchor="middle" className="axis-title">
          Wait before any user can connect
        </text>
        <text x={0} y={11} className="axis-title">
          Time to a working dev app
        </text>

        {tip && tip.zone === "scaled" && tip.guide.prodDays && (
          <line
            x1={chart.xOfDays(Math.max(tip.guide.prodDays.min, 1))}
            x2={chart.xOfDays(tip.guide.prodDays.max)}
            y1={tip.y}
            y2={tip.y}
            stroke={DIFFICULTY_META[tip.guide.difficulty].color}
            strokeWidth="3"
            strokeLinecap="round"
            opacity="0.45"
          />
        )}

        {chart.dots.map((dot) => {
          const on = active.has(dot.guide.slug);
          const isHovered = hovered === dot.guide.slug;
          return (
            <a
              key={dot.guide.slug}
              href={`/g/${dot.guide.slug}`}
              tabIndex={-1}
              aria-label={dot.guide.name}
              style={{ pointerEvents: on ? "auto" : "none" }}
              onMouseEnter={() => setHovered(dot.guide.slug)}
              onMouseLeave={() => setHovered((current) => (current === dot.guide.slug ? null : current))}
            >
              <circle
                className="map-dot"
                cx={dot.x}
                cy={dot.y}
                r={isHovered ? radius + 2 : radius}
                fill={DIFFICULTY_META[dot.guide.difficulty].color}
                opacity={on ? 1 : 0.13}
                style={isHovered ? { stroke: "var(--ink)" } : undefined}
              />
            </a>
          );
        })}

        {labels.map((label) => (
          <text key={label.slug} x={label.x} y={label.y} textAnchor={label.anchor} className="dot-label" opacity={hovered && hovered !== label.slug ? 0.35 : 1}>
            {label.text}
          </text>
        ))}
      </svg>

      {tip && (
        <div
          className="map-tip"
          style={{
            left: clamp(tip.x, 124, Math.max(124, width - 124)),
            top: tip.y < 130 ? tip.y + radius + 10 : tip.y - radius - 10,
            transform: tip.y < 130 ? "translate(-50%, 0)" : "translate(-50%, -100%)",
          }}
        >
          <strong>{tip.guide.name}</strong>
          <span className="muted"> {DIFFICULTY_META[tip.guide.difficulty].label}</span>
          <div className="mt-1 grid grid-cols-[auto_1fr] gap-x-3">
            <span className="muted">Dev app</span>
            <span>{formatMinutes(tip.guide.devMinutes)}</span>
            <span className="muted">Production</span>
            <span>{formatDays(tip.guide.prodDays)}</span>
          </div>
        </div>
      )}

      <ul className="small m-0 mt-3 flex list-none flex-wrap gap-x-5 gap-y-1.5 p-0">
        {DIFFICULTIES.map((level) => (
          <li key={level} className="dtag font-medium">
            <span className="dot" style={{ background: DIFFICULTY_META[level].color }} />
            {DIFFICULTY_META[level].label}
          </li>
        ))}
      </ul>
    </div>
  );
}
