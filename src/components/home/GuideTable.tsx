"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, type MouseEvent, type ReactNode } from "react";
import { AppIcon } from "@/components/runway/AppIcon";
import { WaitBar } from "@/components/runway/WaitBar";
import { FEE_WORDS } from "@/lib/derive";
import { removeApp, updateApp } from "@/lib/plan-state";
import { gateLabel, setupText, waitGroup, waitText, type PickerApp, type WaitGroup } from "./apps";
import { useStoredPlan } from "./stored-plan";

type Sort = "longest" | "shortest" | "az";

const SORT_LABEL: Record<Sort, string> = { longest: "Longest wait first", shortest: "Shortest wait first", az: "A to Z" };
const GROUP_ORDER: Record<Sort, WaitGroup[]> = {
  longest: ["wait", "unknown", "none"],
  shortest: ["none", "wait", "unknown"],
  az: ["wait", "unknown", "none"],
};

/** Bars leave 92px on their right for the value label of the longest one. */
const TICK = 14;
const WAIT_COLS = "lg:grid-cols-[184px_140px_minmax(0,1fr)_92px_132px_64px_32px]";
const UNKNOWN_COLS = "lg:grid-cols-[184px_minmax(0,1fr)_208px_92px_132px_64px_32px]";

const byName = (a: PickerApp, b: PickerApp) => a.name.localeCompare(b.name);

function sortWaits(apps: PickerApp[], sort: Sort): PickerApp[] {
  if (sort === "az") return [...apps].sort(byName);
  const sign = sort === "longest" ? -1 : 1;
  return [...apps].sort((a, b) => sign * (a.prodDays!.max - b.prodDays!.max) || sign * (a.prodDays!.min - b.prodDays!.min) || byName(a, b));
}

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

function AppCell({ app }: { app: PickerApp }) {
  const showProvider = app.provider !== app.name && !app.provider.includes(app.name);
  return (
    <span className="flex min-w-0 items-center gap-2.5">
      <AppIcon name={app.name} path={app.icon} size={24} />
      <span className="min-w-0">
        <Link href={`/g/${app.slug}`} className="block truncate text-[15px] font-semibold no-underline hover:underline" onClick={(event) => event.stopPropagation()}>
          {app.name}
        </Link>
        {showProvider && <span className="t-small muted block truncate leading-4">{app.provider}</span>}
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
    <li className={`grid cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 px-4 py-3 transition-colors hover:bg-sunken/60 lg:min-h-[52px] lg:gap-y-0 lg:py-1.5 ${cols}`} onClick={open}>
      {children}
    </li>
  );
}

function Ticks({ domain }: { domain: number }) {
  const ticks: number[] = [];
  for (let day = TICK; day < domain; day += TICK) ticks.push(day);
  return (
    <span aria-hidden="true" className="pointer-events-none absolute inset-0">
      <span className="absolute inset-y-0 left-0 w-px bg-line" />
      {ticks.map((day) => (
        <span key={day} className="absolute inset-y-0 w-px bg-line/70" style={{ left: `${(day / domain) * 100}%` }} />
      ))}
    </span>
  );
}

function WaitRows({ apps, domain, inPlan, toggle }: { apps: PickerApp[]; domain: number; inPlan: Set<string>; toggle: (slug: string) => void }) {
  const ticks: number[] = [];
  for (let day = TICK; day <= domain; day += TICK) ticks.push(day);
  return (
    <div className="panel overflow-hidden">
      <div aria-hidden="true" className={`t-small muted hidden items-end gap-x-3 border-b border-line bg-sunken/50 px-4 py-2 font-medium lg:grid ${WAIT_COLS}`}>
        <span>App</span>
        <span>Gate</span>
        <span className="block">
          <span className="block">Wait after you submit</span>
          <span className="relative mt-1 block h-4 mr-[92px]">
            {ticks.map((day) => (
              <span key={day} className="t-chart absolute top-0 -translate-x-1/2 whitespace-nowrap" style={{ left: `${(day / domain) * 100}%` }}>
                Week {day / 7}
              </span>
            ))}
          </span>
        </span>
        <span>Your setup</span>
        <span>Fees</span>
        <span>Composio</span>
        <span />
      </div>
      <ul className="hairlines m-0 list-none p-0">
        {apps.map((app) => (
          <Row key={app.slug} app={app} cols={WAIT_COLS}>
            <AppCell app={app} />
            <span className="col-start-2 row-start-1 lg:hidden">
              <AddButton app={app} inPlan={inPlan.has(app.slug)} onToggle={() => toggle(app.slug)} />
            </span>
            <span className="t-small col-span-2 lg:col-span-1">
              <span className="lg:hidden">{gateLabel(app)}, </span>
              <span className="hidden lg:inline">{gateLabel(app)}</span>
              <span className="font-semibold lg:hidden">{waitText(app.prodDays).toLowerCase()}</span>
            </span>
            <span className="col-span-2 block lg:col-span-1">
              <span className="relative block h-7 [--gutter:0px] lg:mr-[92px]">
                <Ticks domain={domain} />
                <WaitBar days={app.prodDays} domain={domain} animate={false} label={<span className="hidden font-semibold lg:inline">{waitText(app.prodDays)}</span>} />
              </span>
            </span>
            <span className="t-small tnum hidden lg:block">{setupText(app)}</span>
            <span className="t-small hidden lg:block">{FEE_WORDS[app.cost]}</span>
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
            <span className="t-small col-span-2 min-w-0 lg:col-span-1 lg:line-clamp-2" title={app.gate}>
              <span className="font-semibold">{gateLabel(app)}.</span> <span className="muted">{app.gate}</span>
            </span>
            <span className="t-small col-span-2 flex min-w-0 items-start gap-2 lg:col-span-1">
              <span aria-hidden="true" className="key key-open mt-[5px]" />
              <span className="min-w-0 text-wait-ink lg:line-clamp-2">{app.prodLabel}</span>
            </span>
            <span className="t-small tnum hidden lg:block">{setupText(app)}</span>
            <span className="t-small hidden lg:block">{FEE_WORDS[app.cost]}</span>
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
          <span className="t-small muted flex-none">{waitText(app.prodDays)}</span>
          <AddButton app={app} inPlan={inPlan.has(app.slug)} onToggle={() => toggle(app.slug)} small />
        </li>
      ))}
    </ul>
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
    const longest = Math.max(0, ...apps.filter((app) => waitGroup(app.prodDays) === "wait").map((app) => app.prodDays!.max));
    return Math.max(TICK, Math.ceil(longest / TICK) * TICK);
  }, [apps]);

  const groups = useMemo(() => {
    const key = filter.trim().toLowerCase();
    const shown = key ? apps.filter((app) => app.name.toLowerCase().includes(key) || app.provider.toLowerCase().includes(key) || app.slug.includes(key)) : apps;
    return {
      wait: sortWaits(shown.filter((app) => waitGroup(app.prodDays) === "wait"), sort),
      unknown: shown.filter((app) => waitGroup(app.prodDays) === "unknown").sort(byName),
      none: shown.filter((app) => waitGroup(app.prodDays) === "none").sort(byName),
    };
  }, [apps, filter, sort]);
  const total = groups.wait.length + groups.unknown.length + groups.none.length;

  const render: Record<WaitGroup, ReactNode> = {
    wait: groups.wait.length > 0 && (
      <div key="wait" className="mt-10 first:mt-0">
        <GroupHeading title="Apps with a review wait" count={groups.wait.length} intro="Bars share one axis: days from the day you submit. Solid is the shortest reported wait, hatched runs to the longest." />
        <WaitRows apps={groups.wait} domain={domain} inPlan={inPlan} toggle={toggle} />
      </div>
    ),
    unknown: groups.unknown.length > 0 && (
      <div key="unknown" className="mt-10 first:mt-0">
        <GroupHeading title="No published timeline" count={groups.unknown.length} intro="These providers do not say how long approval takes. What gates the approval is the fact to plan around, so apply early and ask for a date." />
        <UnknownRows apps={groups.unknown} inPlan={inPlan} toggle={toggle} />
      </div>
    ),
    none: groups.none.length > 0 && (
      <div key="none" className="mt-10 first:mt-0">
        <GroupHeading title="No wait" count={groups.none.length} intro="No review. Any user can connect as soon as you finish setup." />
        <NoWaitList apps={groups.none} inPlan={inPlan} toggle={toggle} />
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
