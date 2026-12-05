"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, type MouseEvent, type ReactNode } from "react";
import { AppIcon } from "@/components/runway/AppIcon";
import { WaitBar } from "@/components/runway/WaitBar";
import { FEE_WORDS, waitRange } from "@/lib/derive";
import { removeApp, updateApp } from "@/lib/plan-state";
import { appWait, gateLabel, setupText, waitGroup, waitText, type PickerApp, type WaitGroup } from "./apps";
import { useStoredPlan } from "./stored-plan";

type Sort = "longest" | "shortest" | "az";

const SORT_LABEL: Record<Sort, string> = { longest: "Longest wait first", shortest: "Shortest wait first", az: "A to Z" };
const GROUP_ORDER: Record<Sort, WaitGroup[]> = {
  longest: ["wait", "unknown", "none"],
  shortest: ["none", "wait", "unknown"],
  az: ["wait", "unknown", "none"],
};

/** Days between grid lines. Bars keep room on their right (--label-gutter) for the dashed tail and, on wide screens, the longest value label. */
const TICK = 14;
const WAIT_COLS = "lg:grid-cols-[208px_minmax(480px,1fr)_92px_120px_72px_32px]";
const UNKNOWN_COLS = "lg:grid-cols-[208px_168px_minmax(0,1fr)_92px_120px_72px_32px]";

const byName = (a: PickerApp, b: PickerApp) => a.name.localeCompare(b.name);
const rangeOf = (app: PickerApp) => waitRange(appWait(app))!;

function sortWaits(apps: PickerApp[], sort: Sort): PickerApp[] {
  if (sort === "az") return [...apps].sort(byName);
  const sign = sort === "longest" ? -1 : 1;
  return [...apps].sort((a, b) => sign * (rangeOf(a).max - rangeOf(b).max) || sign * (rangeOf(a).min - rangeOf(b).min) || byName(a, b));
}

/** Fees worth a column entry: anything but free. */
const feeText = (app: PickerApp) => (app.cost === "free" ? "" : FEE_WORDS[app.cost]);

function AddButton({ app, inPlan, onToggle, small = false }: { app: PickerApp; inPlan: boolean; onToggle: () => void; small?: boolean }) {
  const label = inPlan ? `${app.name} is in your plan. Remove it` : `Add ${app.name} to plan`;
  return (
    <button
      type="button"
      title={inPlan ? "In your plan. Click to remove" : "Add to plan"}
      aria-label={label}
      aria-pressed={inPlan}
      onClick={(event) => {
        event.stopPropagation();
        onToggle();
      }}
      className={`inline-grid flex-none cursor-pointer place-items-center rounded-md border transition-colors ${small ? "h-7 w-7" : "h-8 w-8"} ${
        inPlan ? "border-done/40 bg-done/10 text-done hover:bg-done/15" : "border-line bg-panel text-ink hover:border-ink hover:bg-sunken"
      }`}
    >
      {inPlan ? (
        <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
          <path d="M3 7.3 5.8 10 11 4" stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      ) : (
        <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
          <path d="M6 1.5v9M1.5 6h9" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      )}
    </button>
  );
}

function AppCell({ app, showGate = false }: { app: PickerApp; showGate?: boolean }) {
  const gate = gateLabel(app);
  const sub = showGate && gate !== "Provider review" ? gate : null;
  return (
    <span className="flex min-w-0 items-center gap-2.5">
      <AppIcon name={app.name} path={app.icon} size={24} />
      <span className="min-w-0">
        <Link href={`/g/${app.slug}`} className="block truncate text-[15px] font-semibold no-underline hover:underline" onClick={(event) => event.stopPropagation()}>
          {app.name}
        </Link>
        {sub && <span className="t-small muted block truncate leading-4">{sub}</span>}
      </span>
    </span>
  );
}

/** A row that opens its guide on click. The name is the real link, so keyboard users tab to it. */
function Row({ app, cols, children }: { app: PickerApp; cols: string; children: ReactNode }) {
  const router = useRouter();
  const open = (event: MouseEvent) => {
    if ((event.target as HTMLElement).closest("a,button")) return;
    router.push(`/g/${app.slug}`);
  };
  return (
    <li className={`grid cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 px-4 py-3 transition-colors hover:bg-sunken/60 lg:min-h-11 lg:gap-y-0 lg:py-0 ${cols}`} onClick={open}>
      {children}
    </li>
  );
}

function tickDays(domain: number): number[] {
  const ticks: number[] = [];
  for (let day = TICK; day <= domain; day += TICK) ticks.push(day);
  return ticks;
}

/** Grid lines for one row. Rows have no vertical padding on wide screens, so the lines run through the table. */
function Ticks({ domain }: { domain: number }) {
  return (
    <span aria-hidden="true" className="pointer-events-none absolute inset-0">
      <span className="absolute inset-y-0 left-0 w-px bg-line" />
      {tickDays(domain).map((day) => (
        <span key={day} className="absolute inset-y-0 w-px bg-line" style={{ left: `${(day / domain) * 100}%` }} />
      ))}
    </span>
  );
}

/** Lines every two weeks, labels every four counted back from the end, so "Week N" labels never touch. */
function AxisLabels({ domain }: { domain: number }) {
  const every = domain > 3 * TICK ? 2 * TICK : TICK;
  return (
    <span className="relative block h-4">
      {tickDays(domain).filter((day) => (domain - day) % every === 0).map((day, index, all) => (
        <span
          key={day}
          className={`t-chart muted absolute top-0 whitespace-nowrap ${index === all.length - 1 && day === domain ? "-translate-x-full" : "-translate-x-1/2"}`}
          style={{ left: `${(day / domain) * 100}%` }}
        >
          {day % 7 === 0 ? `Week ${day / 7}` : `Day ${day}`}
        </span>
      ))}
    </span>
  );
}

function WaitRows({ apps, domain, inPlan, toggle }: { apps: PickerApp[]; domain: number; inPlan: Set<string>; toggle: (slug: string) => void }) {
  return (
    <div className="panel overflow-hidden">
      <div aria-hidden="true" className={`t-small muted hidden items-end gap-x-3 border-b border-line bg-sunken/50 px-4 py-2 font-medium lg:grid ${WAIT_COLS}`}>
        <span>App</span>
        <span className="block">
          <span className="block">Wait after you submit</span>
          <span className="mt-1 block" style={{ marginRight: "var(--label-gutter, 0px)" }}>
            <AxisLabels domain={domain} />
          </span>
        </span>
        <span>Your setup</span>
        <span>Fees</span>
        <span>Composio</span>
        <span />
      </div>
      <div aria-hidden="true" className="border-b border-line bg-sunken/50 px-4 pb-1.5 pt-2 lg:hidden">
        <span className="t-small muted block font-medium">Weeks after you submit</span>
        <span className="mt-1 block" style={{ marginRight: "var(--label-gutter, 0px)" }}>
          <AxisLabels domain={domain} />
        </span>
      </div>
      <ul className="hairlines m-0 list-none p-0">
        {apps.map((app) => {
          const wait = appWait(app);
          return (
            <Row key={app.slug} app={app} cols={WAIT_COLS}>
              <AppCell app={app} showGate />
              <span className="col-start-2 row-start-1 lg:hidden">
                <AddButton app={app} inPlan={inPlan.has(app.slug)} onToggle={() => toggle(app.slug)} />
              </span>
              <span className="t-small col-span-2 font-semibold lg:hidden">{waitText(app)}</span>
              <span className="col-span-2 block self-stretch lg:col-span-1">
                <span className="relative block h-7 [--gutter:0px] lg:h-full" style={{ marginRight: `var(--label-gutter, 0px)` }}>
                  <Ticks domain={domain} />
                  <WaitBar
                    days={waitRange(wait)}
                    domain={domain}
                    open={wait.kind === "partly"}
                    animate={false}
                    label={<span className="hidden font-semibold lg:inline">{waitText(app)}</span>}
                  />
                </span>
              </span>
              <span className="t-small tnum hidden lg:block">{setupText(app)}</span>
              <span className="t-small hidden lg:block">{feeText(app)}</span>
              <span className="t-small hidden lg:block">{app.managed ? "Yes" : ""}</span>
              <span className="hidden lg:block">
                <AddButton app={app} inPlan={inPlan.has(app.slug)} onToggle={() => toggle(app.slug)} />
              </span>
            </Row>
          );
        })}
      </ul>
    </div>
  );
}

function UnknownRows({ apps, inPlan, toggle }: { apps: PickerApp[]; inPlan: Set<string>; toggle: (slug: string) => void }) {
  return (
    <div className="panel overflow-hidden">
      <div aria-hidden="true" className={`t-small muted hidden items-end gap-x-3 border-b border-line bg-sunken/50 px-4 py-2 font-medium lg:grid ${UNKNOWN_COLS}`}>
        <span>App</span>
        <span>What gates it</span>
        <span>What is known about timing</span>
        <span>Your setup</span>
        <span>Fees</span>
        <span>Composio</span>
        <span />
      </div>
      <ul className="hairlines m-0 list-none p-0">
        {apps.map((app) => (
          <Row key={app.slug} app={app} cols={UNKNOWN_COLS}>
            <AppCell app={app} />
            <span className="col-start-2 row-start-1 lg:hidden">
              <AddButton app={app} inPlan={inPlan.has(app.slug)} onToggle={() => toggle(app.slug)} />
            </span>
            <span className="t-small col-span-2 min-w-0 truncate font-semibold lg:col-span-1" title={app.gate}>
              {gateLabel(app)}
            </span>
            <span className="t-small col-span-2 flex min-w-0 items-center gap-2 lg:col-span-1" title={app.prodLabel}>
              <span aria-hidden="true" className="key key-open" />
              <span className="muted min-w-0 truncate">{app.prodLabel}</span>
            </span>
            <span className="t-small tnum hidden lg:block">{setupText(app)}</span>
            <span className="t-small hidden lg:block">{feeText(app)}</span>
            <span className="t-small hidden lg:block">{app.managed ? "Yes" : ""}</span>
            <span className="hidden lg:block">
              <AddButton app={app} inPlan={inPlan.has(app.slug)} onToggle={() => toggle(app.slug)} />
            </span>
          </Row>
        ))}
      </ul>
    </div>
  );
}

function NoWaitList({ apps, inPlan, toggle }: { apps: PickerApp[]; inPlan: Set<string>; toggle: (slug: string) => void }) {
  return (
    <ul className="panel m-0 grid list-none grid-cols-1 gap-x-2 p-2 min-[420px]:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
      {apps.map((app) => (
        <li key={app.slug} className="flex min-w-0 items-center gap-2 rounded-md py-1.5 pl-2 pr-1.5 hover:bg-sunken/60">
          <AppIcon name={app.name} path={app.icon} size={20} />
          <Link href={`/g/${app.slug}`} className="min-w-0 flex-1 truncate text-[14px] font-semibold no-underline hover:underline">
            {app.name}
          </Link>
          <span className="t-small muted flex-none">{waitText(app)}</span>
          <AddButton app={app} inPlan={inPlan.has(app.slug)} onToggle={() => toggle(app.slug)} small />
        </li>
      ))}
    </ul>
  );
}

/** On phones a long group folds behind one button; wider screens and a filter always show it. */
function Collapsible({ show, label, children }: { show: boolean; label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const visible = show || open;
  return (
    <>
      {!visible && (
        <button type="button" className="btn btn-secondary btn-block lg:hidden" onClick={() => setOpen(true)}>
          {label}
        </button>
      )}
      <div className={visible ? "" : "max-lg:hidden"}>{children}</div>
    </>
  );
}

function GroupHeading({ title, count, intro }: { title: string; count: number; intro?: string }) {
  return (
    <div className="mb-3">
      <h3 className="t-row m-0">
        {title} <span className="muted tnum font-normal">({count})</span>
      </h3>
      {intro && <p className="t-small muted measure m-0">{intro}</p>}
    </div>
  );
}

/** Every guide in three groups: review waits on one shared axis, no published timeline, and no wait. */
export function GuideTable({ apps }: { apps: PickerApp[] }) {
  const { state, update } = useStoredPlan();
  const [filter, setFilter] = useState("");
  const [sort, setSort] = useState<Sort>("longest");
  const inPlan = useMemo(() => new Set(state.apps.map((app) => app.slug)), [state.apps]);
  const toggle = (slug: string) => update((current) => (current.apps.some((app) => app.slug === slug) ? removeApp(current, slug) : updateApp(current, slug, (entry) => entry)));

  // One axis for every review wait, fixed by the whole library so filtering never rescales the bars.
  const domain = useMemo(() => {
    const longest = Math.max(0, ...apps.filter((app) => waitGroup(app) === "wait").map((app) => rangeOf(app).max));
    return Math.max(TICK, Math.ceil(longest / TICK) * TICK);
  }, [apps]);

  const groups = useMemo(() => {
    const key = filter.trim().toLowerCase();
    const shown = key ? apps.filter((app) => app.name.toLowerCase().includes(key) || app.provider.toLowerCase().includes(key) || app.slug.includes(key)) : apps;
    return {
      wait: sortWaits(shown.filter((app) => waitGroup(app) === "wait"), sort),
      unknown: shown.filter((app) => waitGroup(app) === "unknown").sort(byName),
      none: shown.filter((app) => waitGroup(app) === "none").sort(byName),
    };
  }, [apps, filter, sort]);
  const total = groups.wait.length + groups.unknown.length + groups.none.length;

  const render: Record<WaitGroup, ReactNode> = {
    wait: groups.wait.length > 0 && (
      <div key="wait" className="mt-10 first:mt-0">
        <GroupHeading
          title="Apps with a review wait"
          count={groups.wait.length}
          intro="Bars share one axis: days from the day you submit. Solid is the shortest reported wait, hatched runs to the longest. A dashed end means a later step has no published time."
        />
        <div className="[--label-gutter:50px] lg:[--label-gutter:240px]">
          <WaitRows apps={groups.wait} domain={domain} inPlan={inPlan} toggle={toggle} />
        </div>
      </div>
    ),
    unknown: groups.unknown.length > 0 && (
      <div key="unknown" className="mt-10 first:mt-0">
        <GroupHeading title="No published timeline" count={groups.unknown.length} intro="These providers do not say how long approval takes. What gates the approval is the fact to plan around, so apply early and ask for a date." />
        <Collapsible show={filter.trim().length > 0} label={`Show ${groups.unknown.length} apps with no timeline`}>
          <UnknownRows apps={groups.unknown} inPlan={inPlan} toggle={toggle} />
        </Collapsible>
      </div>
    ),
    none: groups.none.length > 0 && (
      <div key="none" className="mt-10 first:mt-0">
        <GroupHeading title="No wait" count={groups.none.length} intro="No review. Any user can connect as soon as you finish setup." />
        <Collapsible show={filter.trim().length > 0} label={`Show ${groups.none.length} apps with no wait`}>
          <NoWaitList apps={groups.none} inPlan={inPlan} toggle={toggle} />
        </Collapsible>
      </div>
    ),
  };

  return (
    <section id="guides" aria-labelledby="guides-title" className="scroll-mt-20">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <h2 id="guides-title" className="t-h2 m-0">
          All {apps.length} guides
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="guide-filter" className="sr-only">
            Filter by name
          </label>
          <input
            id="guide-filter"
            type="search"
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
            placeholder="Filter by name"
            className="field h-9 min-h-0 w-full text-[14px] sm:w-56"
          />
          <label htmlFor="guide-sort" className="t-small muted">
            Sort:
          </label>
          <select id="guide-sort" value={sort} onChange={(event) => setSort(event.target.value as Sort)} className="field h-9 min-h-0 w-auto cursor-pointer pr-2 text-[14px]">
            {(Object.keys(SORT_LABEL) as Sort[]).map((value) => (
              <option key={value} value={value}>
                {SORT_LABEL[value]}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="mt-6">
        {total ? (
          GROUP_ORDER[sort].map((group) => render[group])
        ) : (
          <p className="panel m-0 p-6">
            No guide matches &ldquo;{filter.trim()}&rdquo;.{" "}
            <Link className="link font-semibold" href={`/generate?q=${encodeURIComponent(filter.trim())}`}>
              Research it now
            </Link>
            , about 2 minutes.
          </p>
        )}
      </div>
    </section>
  );
}
