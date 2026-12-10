"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { PickerApp } from "@/components/home/apps";
import { AppPicker } from "@/components/home/AppPicker";
import { downloadFile } from "@/components/guide/GuideUI";
import { CopyButton } from "@/components/runway/Button";
import { Notice } from "@/components/runway/Notice";
import { CONFIG_KEY, configForGuide, parseConfig, validateConfig } from "@/lib/config-state";
import { joinNames, planEffortSentence, planKit, planMath, planPrompt, planSentenceOne, type PlanDates } from "@/lib/derive";
import type { Guide } from "@/lib/guide-schema";
import { CALENDAR_MIME, planCalendarEvents, serializeCalendar, type CalendarAppInput } from "@/lib/ics";
import { emptyApp, planRoute, reducePlan, removeApp, stackApps, submittedDate, updateApp, type PlanAction, type PlanApp, type PlanState } from "@/lib/plan-state";
import { sharePlanHref, usePlan } from "@/lib/use-plan";
import { AppRow, ShipAndSubmit } from "./AppRows";
import { PrepareOnce } from "./PrepareOnce";
import { appView, planGuideHref } from "./plan-view";
import styles from "./plan.module.css";

type Props = {
  apps: PickerApp[];
  /** Full guides for the apps in the link, so a shared plan renders on the server. */
  initialGuides: Guide[];
  /** The link's own plan, shown until the browser state has been read. */
  initialState: PlanState;
  initialToday: string;
  demoDate: string | null;
  origin: string;
};

/**
 * Full guides for the plan's apps. The server sends the ones named in the
 * link; apps that come from localStorage or the picker load from the JSON API.
 */
function usePlanGuides(initial: Guide[], slugs: string[], known: Set<string>): Map<string, Guide> {
  const [cache, setCache] = useState(() => new Map(initial.map((guide) => [guide.slug, guide])));
  const missingKey = slugs.filter((slug) => known.has(slug) && !cache.has(slug)).join(",");
  useEffect(() => {
    if (!missingKey) return;
    let cancelled = false;
    Promise.all(
      missingKey.split(",").map((slug) =>
        fetch(`/api/guides/${slug}`)
          .then((response) => (response.ok ? (response.json() as Promise<Guide>) : null))
          .catch(() => null),
      ),
    ).then((loaded) => {
      if (cancelled) return;
      setCache((current) => {
        const next = new Map(current);
        for (const guide of loaded) if (guide) next.set(guide.slug, guide);
        return next;
      });
    });
    return () => {
      cancelled = true;
    };
  }, [missingKey]);
  return cache;
}

function useFeedback(): [string, (text: string) => void] {
  const [text, setText] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);
  return [text, (next: string) => {
    setText(next);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setText(""), 3200);
  }];
}

const EACH_OPEN_KEY = "oauth-runway:plan-each-open";

/** Phone header: the third action sits behind a 44px menu so the two main buttons share one row. */
function MoreActions({ children }: { children: (close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent ? event.key === "Escape" : !ref.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);
  return (
    <div ref={ref} className={styles.more}>
      <button type="button" className="btn btn-secondary" aria-expanded={open} aria-controls="plan-more" aria-label="More actions" onClick={() => setOpen((value) => !value)}>
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" fill="currentColor">
          <circle cx="3" cy="8" r="1.4" /><circle cx="8" cy="8" r="1.4" /><circle cx="13" cy="8" r="1.4" />
        </svg>
      </button>
      {open && <div id="plan-more" className="pop right-0 top-12">{children(() => setOpen(false))}</div>}
    </div>
  );
}

function EmptyPlan({ apps, onAdd }: { apps: PickerApp[]; onAdd: (slug: string) => void }) {
  return (
    <div className={styles.emptyState}>
      <h1 className="t-h1 m-0">Your stack is empty</h1>
      <p>Add the apps your users need to connect. The stack shows what can ship today, which review to submit first, and what to prepare once for all of them.</p>
      <div className={styles.emptyPicker}>
        <AppPicker apps={apps} selected={[]} onAdd={onAdd} onRemove={() => undefined} autoFocus />
      </div>
    </div>
  );
}

function Skeleton() {
  return (
    <div aria-busy="true" aria-label="Loading your stack" className="animate-pulse">
      <div className="h-9 w-2/3 max-w-[520px] rounded-md bg-sunken" />
      <div className="mt-4 h-5 w-full max-w-[640px] rounded bg-sunken" />
      <div className="panel mt-10 h-48" />
    </div>
  );
}

export function PlanClient({ apps, initialGuides, initialState, initialToday, demoDate, origin }: Props) {
  const stepCounts = useMemo(() => Object.fromEntries(apps.map((app) => [app.slug, app.steps])), [apps]);
  const plan = usePlan({ kind: "plan", stepCounts });
  const [picking, setPicking] = useState(false);
  const [calendarNote, setCalendarNote] = useFeedback();
  // The two columns already name every app, so the per-app rows stay folded until someone opens them.
  const [eachOpen, setEachOpen] = useState(false);
  useEffect(() => {
    try {
      setEachOpen(window.localStorage.getItem(EACH_OPEN_KEY) === "1");
    } catch {
      // Without storage the rows start folded on every visit.
    }
  }, []);
  const toggleEach = (open: boolean) => {
    setEachOpen(open);
    try {
      window.localStorage.setItem(EACH_OPEN_KEY, open ? "1" : "0");
    } catch {
      // The fold still works for this visit.
    }
  };

  const bySlug = useMemo(() => new Map(apps.map((app) => [app.slug, app])), [apps]);
  const known = useMemo(() => new Set(apps.map((app) => app.slug)), [apps]);
  // Until the browser state is read, show the link's own plan so a shared link renders on the server.
  const state = plan.ready ? plan.state : initialState;
  const today = plan.today ?? initialToday;
  const slugs = stackApps(state).map((app) => app.slug);
  const cache = usePlanGuides(initialGuides, slugs, known);
  const guides = slugs.map((slug) => cache.get(slug)).filter((guide): guide is Guide => Boolean(guide));
  const { ready, reconcileGuides } = plan;
  useEffect(() => {
    if (ready) reconcileGuides(guides);
  }, [guides, reconcileGuides, ready]);

  const appOf = (current: PlanState, slug: string): PlanApp => current.apps.find((app) => app.slug === slug) ?? emptyApp(slug);
  const unknown = slugs.filter((slug) => !known.has(slug));
  const loading = slugs.some((slug) => known.has(slug) && !cache.has(slug));

  // One dated calculation drives the summary, both columns, each row and the calendar.
  const dated: PlanDates = {
    start: state.start,
    today,
    submittedDay: (slug) => appOf(state, slug).submitted,
    review: (slug) => appOf(state, slug).review,
    approved: (slug) => appOf(state, slug).approved === true,
    active: (slug) => {
      const guide = cache.get(slug);
      return guide && planRoute(guide, appOf(state, slug));
    },
  };
  const math = planMath(guides, dated);
  const actives = new Map(guides.map((guide) => [guide.slug, planRoute(guide, appOf(state, guide.slug))]));
  const kit = planKit([...actives.values()]);
  const kitReady = kit.filter((line) => state.kit & (1 << line.bit)).length;

  // Every link on the page carries the displayed plan's progress, including a shared link's, and the demo date.
  const guideHref = (slug: string) => planGuideHref(state, slug, demoDate);

  const entries = math.order.map((guide) => {
    const active = actives.get(guide.slug)!;
    const app = appOf(state, guide.slug);
    const view = appView({ active, app, wait: math.wait.get(guide.slug)!, dates: math.dates.get(guide.slug), start: state.start, today });
    return { guide, active, app, view, icon: bySlug.get(guide.slug)?.icon ?? null, href: guideHref(guide.slug) };
  });

  const verdicts = new Map(entries.map(({ app, view }) => [app.slug, view.shipToday]));
  const summary = planSentenceOne(guides, {
    ...dated,
    canShipToday: (slug) => Boolean(verdicts.get(slug)),
    isLive: (slug) => verdicts.get(slug) === "approved",
  });
  const add = (slug: string) => plan.update((current) => updateApp(current, slug, (entry) => ({ ...entry, inStack: undefined })));
  const remove = (slug: string) => plan.update((current) => removeApp(current, slug));
  const act = (guide: Guide, action: PlanAction) => {
    if (!plan.ready) return;
    plan.update((current) => reducePlan(current, planRoute(guide, appOf(current, guide.slug)), action, today));
  };

  const downloadCalendar = () => {
    let stored: ReturnType<typeof parseConfig> = {};
    try {
      stored = parseConfig(window.localStorage.getItem(CONFIG_KEY));
    } catch {
      // Without storage the calendar uses default settings.
    }
    const inputs: CalendarAppInput[] = entries.map(({ guide, active, app, href }) => ({
      active,
      app,
      config: validateConfig(configForGuide(stored, guide.slug)).config,
      submittedDate: submittedDate(state.start, app),
      guideUrl: new URL(href, window.location.origin).href,
    }));
    const events = planCalendarEvents(inputs, math, today, window.location.href);
    if (!events.length) {
      setCalendarNote("No dated reminders yet. Record a submission or approval to schedule follow-ups.");
      return;
    }
    downloadFile("oauth-runway-plan.ics", CALENDAR_MIME, serializeCalendar(events, new Date().toISOString()));
    setCalendarNote(`Saved ${events.length} ${events.length === 1 ? "reminder" : "reminders"} to oauth-runway-plan.ics.`);
  };

  if (!plan.ready && !initialState.apps.length) return <Skeleton />;
  if (!slugs.length) return <EmptyPlan apps={apps} onAdd={add} />;

  const names = slugs.map((slug) => bySlug.get(slug)?.name ?? slug);
  const carriesProgress = Boolean(state.start || state.kit || state.apps.some((app) => app.done || app.submitted !== null));
  const title = plan.shared ? "Shared stack" : "Your stack";
  const started = Boolean(state.start || state.apps.some((app) => app.done));

  return (
    <div>
      {(plan.shared || plan.reset.length > 0 || plan.verifySubmission.length > 0 || unknown.length > 0) && (
        <div className={styles.notices}>
          {plan.shared && (
            <Notice
              tone="unknown"
              action={
                <button type="button" className="btn btn-secondary btn-sm" onClick={plan.adopt}>
                  Use this as my stack
                </button>
              }
            >
              {carriesProgress ? "This link carries someone's progress. Your own stack is unchanged." : "This is a shared stack. Your own stack is unchanged."}
            </Notice>
          )}
          {plan.reset.length > 0 && (
            <Notice action={<button type="button" className="btn btn-ghost btn-sm" onClick={plan.dismissReset}>Dismiss</button>}>
              Check the saved route and progress for {joinNames(plan.reset.map((slug) => bySlug.get(slug)?.name ?? slug))}. The guide has changed.
            </Notice>
          )}
          {plan.verifySubmission.length > 0 && (
            <Notice>Check the saved provider submission dates for {joinNames(plan.verifySubmission.map((slug) => bySlug.get(slug)?.name ?? slug))}.</Notice>
          )}
          {unknown.length > 0 && <Notice>{joinNames(unknown)} {unknown.length === 1 ? "is" : "are"} not in the library, so the stack leaves it out.</Notice>}
        </div>
      )}

      <header className={styles.head}>
        <div className={styles.headText}>
          <div className={styles.titleRow}>
            <h1 className="t-h1 m-0">{names.length > 4 ? title : `${title}: ${joinNames(names)}`}</h1>
            <span className={styles.count}>{names.length} {names.length === 1 ? "app" : "apps"}</span>
          </div>
          {guides.length > 0 && <p className={styles.summary} aria-live="polite">{summary}</p>}
          {loading && <p className="t-small muted m-0 mt-2">Loading the rest of the stack.</p>}
        </div>
        <div className={styles.actions}>
          <button type="button" className="btn btn-secondary" aria-expanded={picking} aria-controls="add-app" onClick={() => setPicking((value) => !value)}>
            Add an app
          </button>
          <button type="button" className={`btn btn-secondary ${styles.wideOnly}`} onClick={downloadCalendar} disabled={!guides.length}>
            Download schedule (.ics)
          </button>
          <CopyButton
            label="Share"
            copiedLabel="Link copied"
            getText={() => sharePlanHref(window.location.href)}
            variant={started ? "primary" : "secondary"}
          />
          <MoreActions>
            {(close) => (
              <button
                type="button"
                className="pop-item"
                disabled={!guides.length}
                onClick={() => {
                  close();
                  downloadCalendar();
                }}
              >
                Download schedule (.ics)
              </button>
            )}
          </MoreActions>
          {calendarNote && <p className={styles.feedback} role="status">{calendarNote}</p>}
        </div>
      </header>

      {picking && (
        <div id="add-app" className={`panel ${styles.picker}`}>
          <AppPicker apps={apps} selected={slugs} onAdd={add} onRemove={remove} label="Add an app to this stack" autoFocus />
        </div>
      )}

      {entries.length > 0 && (
        <>
          <div className={styles.section}>
            <ShipAndSubmit entries={entries} />
          </div>

          <details
            className={`${styles.section} ${styles.each}`}
            open={eachOpen}
            onToggle={(event) => {
              if (event.currentTarget.open !== eachOpen) toggleEach(event.currentTarget.open);
            }}
          >
            <summary>
              <h2 id="each-app" className="t-h2">Each app</h2>
              <span>{entries.length === 1 ? "Next step and checklist" : `Next steps and checklists for ${entries.length} apps`}</span>
            </summary>
            <p className={styles.eachNote}>In the order to work on them. Review status comes from the provider, not from the checklist.</p>
            <div className={styles.rows}>
              {entries.map(({ guide, active, app, view, icon, href }) => (
                <AppRow
                  key={guide.slug}
                  view={view}
                  icon={icon}
                  href={href}
                  active={active}
                  app={app}
                  ready={plan.ready}
                  onStep={(index, checked, submit) =>
                    act(guide, submit ? (checked ? { type: "recordSubmission", date: today } : { type: "undoSubmission" }) : { type: "toggleStep", index, checked })}
                  onRequirement={(index, checked) => act(guide, { type: "toggleReadyRequirement", index, checked })}
                  onRemove={() => remove(guide.slug)}
                />
              ))}
            </div>
          </details>

          <div className={`${styles.section} ${styles.lower}`}>
            {kit.length > 0 && (
              <section aria-labelledby="prepare-once">
                <div className={styles.sectionHead}>
                  <h2 id="prepare-once" className="t-h2">Prepare once</h2>
                  <p className="tnum">{kitReady} of {kit.length} ready</p>
                </div>
                <PrepareOnce
                  lines={kit}
                  kit={state.kit}
                  ready={plan.ready}
                  onToggle={(bit, on) => plan.update((current) => ({ ...current, kit: on ? current.kit | (1 << bit) : current.kit & ~(1 << bit) }))}
                />
              </section>
            )}
            <section aria-labelledby="who-works">
              <div className={styles.sectionHead}>
                <h2 id="who-works" className="t-h2">Who does the work</h2>
              </div>
              <div className={`panel ${styles.work}`}>
                <p>{planEffortSentence(math.counts)}</p>
                <dl className={styles.figures}>
                  <div className={styles.figure} data-actor="agent"><dt>Agent</dt><dd>{math.counts.agent}</dd></div>
                  <div className={styles.figure} data-actor="agent"><dt>Agent + You</dt><dd>{math.counts.both}</dd></div>
                  <div className={styles.figure}><dt>You</dt><dd>{math.counts.human}</dd></div>
                </dl>
                <div className={styles.workFoot}>
                  <CopyButton
                    variant="secondary"
                    label="Hand the stack to your agent"
                    copiedLabel="Prompt copied"
                    getText={() => planPrompt(entries.map(({ guide, app, active }) => ({ guide, done: app.done, route: active.route ? active.routeId : undefined })), origin)}
                  />
                  <span>One prompt with each guide&apos;s route-aware Markdown link and the steps already done.</span>
                </div>
              </div>
            </section>
          </div>
        </>
      )}
    </div>
  );
}
