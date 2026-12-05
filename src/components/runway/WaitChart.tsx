import Link from "next/link";
import { addDays, daysBetween, firstSentence, shortDate, waitDates } from "@/lib/derive";
import { formatDays } from "@/lib/format";
import { AppIcon } from "./AppIcon";
import { WaitBar, WaitLegend } from "./WaitBar";

type Range = { min: number; max: number };

export type WaitChartRow = {
  slug: string;
  name: string;
  icon?: string | null;
  days: Range | null;
  gate?: string;
  note?: string;
  /** Dated form only: days from the plan start to the submit date. Null starts the bar today. */
  submittedDay?: number | null;
};

type Props = {
  rows: WaitChartRow[];
  /** 40 on the plan, 44 in a table, 32 in the home preview. */
  rowHeight?: number;
  legend?: boolean;
  animate?: boolean;
  /** Links each row to its guide. Off inside a guide page. */
  linkRows?: boolean;
} & ({ form?: "stateless"; today?: string | null } | { form: "dated"; start: string | null; today: string });

const TICK = 14;

/**
 * Which app sets the launch date, and how long each provider keeps you
 * waiting at best and worst. Days run left to right on one linear axis.
 * Stateless: x is days after you submit. Dated: x is calendar days from
 * the plan start, and unsubmitted bars start today.
 */
export function WaitChart(props: Props) {
  const { rows, rowHeight = 40, legend = true, animate = true, linkRows = true } = props;
  const longest = Math.max(0, ...rows.map((row) => row.days?.max ?? 0));
  const span = Math.max(TICK, Math.ceil(longest / TICK) * TICK);
  const setter = longest > 1 ? rows.find((row) => row.days?.max === longest)?.slug : undefined;

  const dated = props.form === "dated";
  const start = dated ? (props.start ?? props.today) : null;
  const today = props.today ?? null;
  const todayDay = dated && start && today ? Math.max(0, daysBetween(start, today)) : 0;
  const domain = dated ? todayDay + span : span;

  const ticks: Array<{ day: number; label: string }> = [];
  for (let day = TICK; day <= domain; day += TICK) {
    // Keep tick labels clear of the Today label in the dated form.
    if (dated && Math.abs(day - todayDay) / domain < 0.07) continue;
    ticks.push({ day, label: dated && start ? shortDate(addDays(start, day)) : `Week ${day / 7}` });
  }

  const value = (row: WaitChartRow, from: number) => {
    if (!row.days || row.days.max <= 1) return null;
    if (!dated || !start) return formatDays(row.days);
    const { earliest, latest } = waitDates(addDays(start, from), row.days);
    return `${shortDate(earliest)} to ${shortDate(latest)}`;
  };

  return (
    <div className="min-w-0">
      <div className="grid grid-cols-[96px_minmax(0,1fr)] sm:grid-cols-[168px_minmax(0,1fr)]">
        <ul className="m-0 list-none p-0">
          {rows.map((row) => {
            const from = dated ? (row.submittedDay ?? todayDay) : 0;
            const tipDates = row.days && (dated ? start : today) ? waitDates(dated && start ? addDays(start, from) : today!, row.days) : null;
            const sentence = `${row.name}, ${row.days ? (row.days.max <= 1 ? "no review wait" : `waiting ${formatDays(row.days).toLowerCase()} after you submit`) : "no published timeline"}.`;
            const name = (
              <>
                <AppIcon name={row.name} path={row.icon} size={20} />
                <span className={`truncate ${row.slug === setter ? "font-semibold" : ""}`}>{row.name}</span>
                <span className="sr-only">: {sentence}</span>
              </>
            );
            return (
              <li key={row.slug} className="has-tip flex items-center pr-3" style={{ height: rowHeight }}>
                {linkRows ? (
                  <Link href={`/g/${row.slug}`} className="flex min-w-0 items-center gap-2 rounded-md text-[14px] no-underline hover:underline">
                    {name}
                  </Link>
                ) : (
                  <span className="flex min-w-0 items-center gap-2 text-[14px]">{name}</span>
                )}
                {row.gate && (
                  <span className="tip" role="tooltip">
                    <strong className="block">{row.name}</strong>
                    <span className="block">{row.gate}</span>
                    {tipDates && row.days && row.days.max > 1 && (
                      <span className="muted block">
                        Earliest {shortDate(tipDates.earliest)}. Latest {shortDate(tipDates.latest, tipDates.earliest)}.
                      </span>
                    )}
                    {row.note && <span className="muted mt-1 block">{firstSentence(row.note)}</span>}
                    {linkRows && <span className="mt-1 block font-semibold text-agent">Open guide</span>}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
        <div className="relative [--gutter:104px] sm:[--gutter:176px]">
          <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-0" style={{ right: "var(--gutter)" }}>
            {ticks.map((tick) => (
              <span key={tick.day} className="absolute inset-y-0 w-px bg-line" style={{ left: `${(tick.day / domain) * 100}%` }} />
            ))}
            <span className="absolute inset-y-0 left-0 w-px bg-line" />
            {dated && <span className="absolute inset-y-0 w-px bg-ink" style={{ left: `${(todayDay / domain) * 100}%` }} />}
          </div>
          {rows.map((row) => {
            const from = dated ? (row.submittedDay ?? todayDay) : 0;
            const text = value(row, from);
            return (
              <div key={row.slug} className="relative" style={{ height: rowHeight, marginRight: "var(--gutter)" }}>
                <WaitBar
                  days={row.days}
                  domain={domain}
                  start={from}
                  animate={animate}
                  label={
                    text && (
                      <>
                        {text}
                        {row.slug === setter && <span className="ml-2 hidden font-semibold text-wait-ink sm:inline">sets the date</span>}
                      </>
                    )
                  }
                />
              </div>
            );
          })}
          <div aria-hidden="true" className="relative h-6 border-t border-line" style={{ marginRight: "var(--gutter)" }}>
            {dated && (
              <span className="t-chart absolute top-1 -translate-x-1/2 font-semibold" style={{ left: `${(todayDay / domain) * 100}%` }}>
                Today
              </span>
            )}
            {ticks.map((tick, index) => (
              <span
                key={tick.day}
                className={`t-chart muted absolute top-1 -translate-x-1/2 whitespace-nowrap ${index % (dated ? 3 : 2) !== (dated ? 1 : 0) ? "max-sm:hidden" : ""}`}
                style={{ left: `${(tick.day / domain) * 100}%` }}
              >
                {tick.label}
              </span>
            ))}
          </div>
        </div>
      </div>
      {legend && (
        <div className="mt-3">
          <WaitLegend open={rows.some((row) => row.days === null)} extra={dated ? "Bars for apps you have not submitted start today." : undefined} />
        </div>
      )}
    </div>
  );
}
