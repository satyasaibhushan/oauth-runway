"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { addDays, daysBetween, firstSentence, shortDate, waitRange, waitWords, type AppDates, type KnownWait } from "@/lib/derive";
import { formatDays } from "@/lib/format";
import { AppIcon } from "./AppIcon";
import { TAIL_PX, WaitBar, WaitLegend } from "./WaitBar";

export type WaitChartRow = {
  slug: string;
  name: string;
  icon?: string | null;
  wait: KnownWait;
  gate?: string;
  note?: string;
  /** Where the row links. Defaults to the plain guide page. */
  href?: string;
  /** Dated form only: the app's dates from derive.planMath. */
  dates?: AppDates;
  /** "sets the date" or "latest known date", from derive.planMath. */
  tag?: string | null;
};

type Props = {
  rows: WaitChartRow[];
  /** 40 on the plan, 32 in the home preview. */
  rowHeight?: number;
  legend?: boolean;
  animate?: boolean;
  /** Links each row to its guide. Off inside a guide page. */
  linkRows?: boolean;
} & ({ form?: "stateless" } | { form: "dated"; start: string | null; today: string });

const TICK_STEPS = [7, 14, 28, 56, 91];
/** Estimated width of one character of a 12px chart label. */
const CHAR_PX = 6.4;

function useWidth<T extends HTMLElement>(fallback: number) {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(fallback);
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

/** Name column width on wider frames. */
const NAME_COL = 168;

/**
 * Which tick labels to print: the last one always, then walking left, any
 * label that clears the one after it and the Today label. Tick lines stay.
 */
function visibleTicks(ticks: Array<{ day: number; px: number; label: string }>, plotPx: number, todayPx: number | null) {
  const kept = new Set<number>();
  let leftEdge = Infinity;
  for (let index = ticks.length - 1; index >= 0; index--) {
    const tick = ticks[index];
    const width = tick.label.length * CHAR_PX;
    const last = index === ticks.length - 1;
    const right = last && tick.px + width / 2 > plotPx ? tick.px : tick.px + width / 2;
    const left = right - width;
    const clearsToday = todayPx === null || right < todayPx - 8 || left > todayPx + 6 + 5 * CHAR_PX + 8;
    if (right < leftEdge - 16 && left >= -2 && clearsToday) {
      kept.add(tick.day);
      leftEdge = left;
    }
  }
  return kept;
}

/** The smallest tick step that keeps labels apart, and a domain that ends on a tick. */
function scale(longest: number, plotPx: number, minTickPx: number): { step: number; domain: number } {
  for (const step of TICK_STEPS) {
    const domain = Math.max(step, Math.ceil(longest / step) * step);
    if ((plotPx * step) / domain >= minTickPx) return { step, domain };
  }
  const step = TICK_STEPS[TICK_STEPS.length - 1];
  return { step, domain: Math.max(step, Math.ceil(longest / step) * step) };
}

/**
 * Which app sets the launch date, and how long each provider keeps you
 * waiting at best and worst. Days run left to right on one linear axis that
 * ends on its last tick. Stateless: x is days after you submit. Dated: x is
 * calendar days from the plan start, and unsubmitted bars start today.
 */
export function WaitChart(props: Props) {
  const { rows, rowHeight = 40, legend = true, animate = true, linkRows = true } = props;
  const [axis, axisPx] = useWidth<HTMLDivElement>(560);
  const [frame, framePx] = useWidth<HTMLDivElement>(800);

  const dated = props.form === "dated";
  const start = dated ? (props.start ?? props.today) : null;
  const today = dated ? props.today : null;
  const todayDay = start && today ? Math.max(0, daysBetween(start, today)) : 0;
  const fromDay = (row: WaitChartRow) => (start && row.dates ? daysBetween(start, row.dates.from) : 0);

  if (rows.length && rows.every((row) => row.wait.kind === "same-day")) {
    return <p className="t-row m-0">No reviews. Nothing to wait for.</p>;
  }

  const valueText = (row: WaitChartRow): string | null => {
    const { wait } = row;
    if (row.dates?.approved) return "Approved";
    if (wait.kind === "same-day" || wait.kind === "unknown") return null;
    if (!dated || !row.dates?.earliest || !row.dates.latest) return waitWords(wait);
    const span = `${shortDate(row.dates.earliest)} to ${shortDate(row.dates.latest, row.dates.earliest)}`;
    return wait.kind === "partly" ? `${span}, then unpublished` : span;
  };
  /** Submitted, not approved, and past the latest date. */
  const overdue = (row: WaitChartRow) => Boolean(today && row.dates?.submitted && !row.dates.approved && row.dates.latest && row.dates.latest < today);
  const labelWidth = (row: WaitChartRow, text: string) => (text.length + (row.tag ? row.tag.length + 2 : 0) + (overdue(row) ? 9 : 0)) * CHAR_PX;

  // The dashed tail runs past the last published day, so the plot keeps room for it.
  const tailReserve = rows.some((row) => row.wait.kind === "partly") ? TAIL_PX + 2 : 0;
  // On wide frames the value labels sit after the bars, in a gutter sized to the longest one.
  const gutterPx = tailReserve + 8 + Math.max(0, ...rows.map((row) => { const text = valueText(row); return text ? labelWidth(row, text) : 0; })) + 4;
  const phone = framePx < 640 || gutterPx > (framePx - NAME_COL) * 0.45;
  const reserve = phone ? tailReserve : gutterPx;
  const columns = phone ? "minmax(0,1fr)" : `${NAME_COL}px minmax(0,1fr)`;
  const plotPx = Math.max(120, axisPx);

  const ends = rows.map((row) => fromDay(row) + (waitRange(row.wait)?.max ?? 0));
  const longest = Math.max(dated ? todayDay + 1 : 1, ...ends);
  const { step, domain } = scale(longest, plotPx, phone ? 48 : 64);
  const x = (day: number) => (day / domain) * plotPx;
  const todayPx = x(todayDay);

  const ticks: Array<{ day: number; px: number; label: string }> = [];
  for (let day = step; day <= domain; day += step) {
    ticks.push({ day, px: x(day), label: dated && start ? shortDate(addDays(start, day)) : day % 7 === 0 ? `Week ${day / 7}` : `Day ${day}` });
  }
  const labelled = visibleTicks(ticks, plotPx, dated ? todayPx : null);

  /** Where a row's value label goes so it never runs under the today line. */
  const placement = (row: WaitChartRow, text: string): { side: "after" | "before" | "today" } => {
    if (!dated || phone) return { side: "after" };
    const range = waitRange(row.wait)!;
    const width = labelWidth(row, text);
    const startPx = x(fromDay(row)) + x(range.max) + (row.wait.kind === "partly" ? TAIL_PX : 0) + 8;
    if (startPx > todayPx + 4 || startPx + width < todayPx - 4) return { side: "after" };
    if (x(fromDay(row)) - 8 - width >= 0) return { side: "before" };
    return { side: "today" };
  };

  const tickLines = (
    <span aria-hidden="true" className="pointer-events-none absolute inset-0">
      <span className="absolute inset-y-0 left-0 w-px bg-line" />
      {ticks.map((tick) => (
        <span key={tick.day} className="absolute inset-y-0 w-px bg-line" style={{ left: x(tick.day) }} />
      ))}
      {dated && <span className="absolute inset-y-0 w-px bg-ink" style={{ left: todayPx }} />}
    </span>
  );

  return (
    <div ref={frame} className="min-w-0">
      <ul className="m-0 list-none p-0">
        {rows.map((row) => {
          const range = waitRange(row.wait);
          const from = fromDay(row);
          const text = valueText(row);
          const where = text ? placement(row, text) : { side: "after" as const };
          const sentence = `${row.name}, ${
            row.dates?.approved ? "approved" : row.wait.kind === "same-day" ? "no review wait" : row.wait.kind === "unknown" ? "no published timeline" : `waiting ${waitWords(row.wait).toLowerCase()} after you submit`
          }.`;
          const href = row.href ?? `/g/${row.slug}`;
          const tag = overdue(row) ? (
            <span className="ml-2 font-semibold text-stop">overdue</span>
          ) : row.tag ? (
            <span className="ml-2 font-semibold text-wait-ink">{row.tag}</span>
          ) : null;
          const label = row.dates?.approved ? (
            <span className="font-semibold text-done">Approved</span>
          ) : text ? (
            <>
              {text}
              {tag}
            </>
          ) : undefined;
          const name = (
            <>
              <AppIcon name={row.name} path={row.icon} size={20} />
              <span className={`truncate ${row.tag ? "font-semibold" : ""}`}>{row.name}</span>
              <span className="sr-only">: {sentence}</span>
            </>
          );
          return (
            <li key={row.slug} className="grid" style={{ gridTemplateColumns: columns }}>
              <div className={`has-tip flex min-w-0 items-center gap-3 pr-3 ${phone ? "pt-2" : ""}`} style={{ minHeight: phone ? 24 : rowHeight }}>
                {linkRows ? (
                  <Link href={href} className="flex min-w-0 items-center gap-2 rounded-md text-[14px] no-underline hover:underline">
                    {name}
                  </Link>
                ) : (
                  <span className="flex min-w-0 items-center gap-2 text-[14px]">{name}</span>
                )}
                {phone && text && (
                  <span className="t-chart ml-auto flex-none whitespace-nowrap text-ink" aria-hidden="true">
                    {label}
                  </span>
                )}
                {row.gate && (
                  <span className="tip" role="tooltip">
                    <strong className="block">{row.name}</strong>
                    <span className="block">{row.gate}</span>
                    {range && row.wait.kind !== "same-day" && row.dates?.earliest && row.dates.latest && (
                      <span className="muted block">
                        {row.wait.kind === "partly" ? "Published reviews end between" : "Earliest"} {shortDate(row.dates.earliest)}
                        {row.wait.kind === "partly" ? " and " : ". Latest "}
                        {shortDate(row.dates.latest, row.dates.earliest)}.
                      </span>
                    )}
                    {range && row.wait.kind !== "same-day" && !row.dates && <span className="muted block">{formatDays(range)} after you submit.</span>}
                    {row.note && <span className="muted mt-1 block">{firstSentence(row.note)}</span>}
                    {linkRows && <span className="mt-1 block font-semibold text-agent">Open guide</span>}
                  </span>
                )}
              </div>
              <div className="relative" style={{ height: rowHeight, marginRight: reserve }}>
                {tickLines}
                {/* An approved app's bar stays for reference, dimmed: nothing is left to wait for. */}
                <span className={`absolute inset-0 ${row.dates?.approved ? "opacity-45" : ""}`}>
                  <WaitBar
                    days={range}
                    domain={domain}
                    start={from}
                    open={row.wait.kind === "partly"}
                    animate={animate}
                    label={phone || row.dates?.approved ? undefined : label}
                    labelSide={where.side === "before" ? "before" : "after"}
                  />
                </span>
                {!phone && row.dates?.approved && range && (
                  <span
                    className="t-chart absolute top-1/2 -translate-y-1/2 whitespace-nowrap"
                    style={{ left: x(from) + x(range.max) + (row.wait.kind === "partly" ? TAIL_PX : 0) + 8 }}
                  >
                    {label}
                  </span>
                )}
                {where.side === "today" && label && (
                  <span className="t-chart absolute top-1/2 -translate-y-1/2 whitespace-nowrap text-ink" style={{ left: todayPx + 6 }}>
                    {label}
                  </span>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      <div className="grid" style={{ gridTemplateColumns: columns }} aria-hidden="true">
        {!phone && <span />}
        <div ref={axis} className="relative h-6 border-t border-line" style={{ marginRight: reserve }}>
          {dated && (
            <span className="t-chart absolute top-1 whitespace-nowrap font-semibold" style={{ left: todayPx + 6 }}>
              Today
            </span>
          )}
          {ticks
            .filter((tick) => labelled.has(tick.day))
            .map((tick) => (
              <span
                key={tick.day}
                className={`t-chart muted absolute top-1 whitespace-nowrap ${tick.px + (tick.label.length * CHAR_PX) / 2 > plotPx ? "-translate-x-full" : "-translate-x-1/2"}`}
                style={{ left: tick.px }}
              >
                {tick.label}
              </span>
            ))}
        </div>
      </div>
      {legend && (
        <div className="mt-3">
          <WaitLegend
            open={rows.some((row) => row.wait.kind === "unknown")}
            partly={rows.some((row) => row.wait.kind === "partly")}
            extra={dated ? "Bars for apps you have not submitted start today." : undefined}
          />
        </div>
      )}
    </div>
  );
}
