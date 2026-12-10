"use client";

import Link from "next/link";
import { useMemo, type Ref } from "react";
import { AppIcon } from "@/components/runway/AppIcon";
import { GatePill } from "@/components/ui/GatePill";
import { CheckGlyph, ClockGlyph, PlusGlyph, QuestionGlyph } from "@/components/ui/glyphs";
import {
  DEFAULT_QUERY, GATE_FILTERS, SORTS, TIMING, filterApps, resultLine, setupCaveat, sortApps,
  type DirectoryQuery, type DirectorySort, type HomeApp, type HomeStats,
} from "@/lib/home";
import { removeApp, updateApp } from "@/lib/plan-state";
import { useStoredPlan } from "./stored-plan";

/** A glyph for the timing class, so a published wait and an unpublished one differ by shape as well as color. */
function TimingGlyph({ kind }: { kind: HomeApp["timing"]["kind"] }) {
  const { tone, label } = TIMING[kind];
  return (
    <span className={`tone-${tone} tone-fg inline-grid h-3 w-3 flex-none place-items-center`}>
      {kind === "same-day" ? <span className="tone-dot" /> : kind === "bounded" ? <ClockGlyph /> : <QuestionGlyph />}
      <span className="sr-only">{label}: </span>
    </span>
  );
}

function StackButton({ app, inStack, onToggle }: { app: HomeApp; inStack: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      className="btn btn-sm btn-ghost stack-btn"
      aria-pressed={inStack}
      aria-label={inStack ? `Remove ${app.name} from your stack` : `Add ${app.name} to your stack`}
      onClick={onToggle}
    >
      {inStack ? <CheckGlyph /> : <PlusGlyph />}
      <span className="label">{inStack ? "In stack" : "Stack"}</span>
    </button>
  );
}

function Row({ app, inStack, onToggle }: { app: HomeApp; inStack: boolean; onToggle: () => void }) {
  const caveat = setupCaveat(app.setup.start);
  const published = app.timing.kind === "same-day" || app.timing.kind === "bounded";
  return (
    <li className="dir-row">
      <div className="dir-name">
        <AppIcon name={app.name} path={app.icon} size={24} />
        <div className="min-w-0">
          <Link href={`/g/${app.slug}`} className="stretch block truncate text-[15px] font-semibold leading-[22px]">
            {app.name}
          </Link>
          <span className="t-micro hidden truncate font-normal text-faint lg:block">{app.category}</span>
        </div>
      </div>
      <div className="dir-meta">
        <div className="flex">
          <GatePill difficulty={app.difficulty} />
        </div>
        <div className="t-small tnum">
          {app.setup.text}
          {caveat && (
            <span className="t-micro text-wait-fg lg:block">
              {" "}
              {caveat}
              {app.setup.prerequisite && <span className="sr-only">: {app.setup.prerequisite}</span>}
            </span>
          )}
        </div>
        <div className={`dir-timing t-small max-lg:order-last max-lg:basis-full ${published ? "" : "text-muted"}`}>
          <TimingGlyph kind={app.timing.kind} />
          <span className="min-w-0 lg:truncate">{app.timing.text}</span>
          {app.moreRoutes > 0 && (
            <span className="t-micro hidden flex-none text-faint xl:inline">
              +{app.moreRoutes} {app.moreRoutes === 1 ? "route" : "routes"}
            </span>
          )}
        </div>
        <div className="flex">
          {app.managed === true && (
            <span className="tag tone-instant">
              Managed<span className="sr-only"> auth through Composio</span>
            </span>
          )}
        </div>
      </div>
      <div className="dir-stack above">
        <StackButton app={app} inStack={inStack} onToggle={onToggle} />
      </div>
    </li>
  );
}

/**
 * Every app in the library as one filterable list of text rows. The gate
 * pills are single select, the Composio toggle combines with them, and the
 * text filter narrows the rows in place.
 */
export function Directory({
  apps, stats, query, onChange, sectionRef,
}: {
  apps: HomeApp[];
  stats: HomeStats;
  query: DirectoryQuery;
  onChange: (patch: Partial<DirectoryQuery>) => void;
  sectionRef: Ref<HTMLElement>;
}) {
  const { state, update } = useStoredPlan();
  const inStack = useMemo(() => new Set(state.apps.map((app) => app.slug)), [state.apps]);
  const toggle = (slug: string) =>
    update((current) => (current.apps.some((app) => app.slug === slug) ? removeApp(current, slug) : updateApp(current, slug, (entry) => entry)));

  const shown = useMemo(() => sortApps(filterApps(apps, query), query.sort), [apps, query]);
  const typed = query.q.trim();

  return (
    <section id="guides" ref={sectionRef} aria-labelledby="guides-title" className="mt-12 scroll-mt-20">
      <div className="flex items-center justify-between gap-4">
        <h2 id="guides-title" className="t-h2 m-0">
          All apps
        </h2>
        <label className="t-small flex flex-none items-center gap-2 text-muted">
          Sort
          <select className="dir-sort" value={query.sort} onChange={(event) => onChange({ sort: event.target.value as DirectorySort })}>
            {SORTS.map((sort) => (
              <option key={sort.id} value={sort.id}>
                {sort.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="mt-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="pill-scroll" role="group" aria-label="Filter by gate">
          {GATE_FILTERS.map((filter) => (
            <button key={filter.id} type="button" className="fpill" aria-pressed={query.gate === filter.id} onClick={() => onChange({ gate: filter.id })}>
              {filter.label}
              <span className="count">{stats.byFilter[filter.id]}</span>
            </button>
          ))}
          <span className="pill-rule" aria-hidden="true" />
          <button type="button" className="fpill" aria-pressed={query.managed} onClick={() => onChange({ managed: !query.managed })}>
            Composio managed
            <span className="count">{stats.managed}</span>
          </button>
        </div>
        <input
          type="search"
          className="field dir-filter lg:w-64 lg:flex-none"
          placeholder="Filter this list"
          aria-label="Filter this list"
          autoComplete="off"
          spellCheck={false}
          value={query.q}
          onChange={(event) => onChange({ q: event.target.value })}
        />
      </div>

      <p className="t-small m-0 mb-2 mt-4 text-muted" aria-live="polite">
        {resultLine(shown.length, query)}
      </p>

      {shown.length > 0 ? (
        <div className="panel dir">
          <div className="dir-head t-micro" aria-hidden="true">
            <span>App</span>
            <span>Gate</span>
            <span>Your setup</span>
            <span>Approval timing</span>
            <span>Composio</span>
            <span />
          </div>
          <ul className="hairlines m-0 list-none p-0">
            {shown.map((app) => (
              <Row key={app.slug} app={app} inStack={inStack.has(app.slug)} onToggle={() => toggle(app.slug)} />
            ))}
          </ul>
        </div>
      ) : (
        <p className="panel m-0 p-6">
          No apps match.{" "}
          {typed ? (
            <Link className="link font-semibold" href={`/generate?q=${encodeURIComponent(typed)}`}>
              Research &ldquo;{typed}&rdquo; live
            </Link>
          ) : (
            <button type="button" className="btn btn-text" onClick={() => onChange({ gate: DEFAULT_QUERY.gate, managed: false })}>
              Clear the filters
            </button>
          )}
        </p>
      )}
    </section>
  );
}
