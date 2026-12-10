"use client";

import { useEffect, useMemo, useState } from "react";
import type { PickerApp } from "@/components/home/apps";
import { AppPicker } from "@/components/home/AppPicker";
import { CopyButton } from "@/components/runway/Button";
import { AppProgressProvider } from "@/components/runway/GuideProvider";
import { KitList } from "@/components/runway/KitList";
import { Notice } from "@/components/runway/Notice";
import { StackBar } from "@/components/runway/StackBar";
import { WaitChart } from "@/components/runway/WaitChart";
import { actorCounts, joinNames, planEffortSentence, planKit, planMath, planPrompt, planSentenceOne, planSentenceTwo } from "@/lib/derive";
import type { Guide } from "@/lib/guide-schema";
import { encodeGuide, planRoute, removeApp, updateApp, type PlanState } from "@/lib/plan-state";
import { sharePlanHref, usePlan } from "@/lib/use-plan";
import { AppAccordion, DoNextRow } from "./AppRows";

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
  const missing = slugs.filter((slug) => known.has(slug) && !cache.has(slug));
  const missingKey = missing.join(",");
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

function Section({ id, title, intro, children, className = "" }: { id: string; title: string; intro?: string; children: React.ReactNode; className?: string }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className={`scroll-mt-20 ${className}`}>
      <h2 id={`${id}-title`} className="t-h2 m-0">
        {title}
      </h2>
      {intro && <p className="t-small muted measure m-0 mt-1">{intro}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

function Skeleton() {
  return (
    <div aria-busy="true" aria-label="Loading your plan" className="animate-pulse">
      <div className="h-9 w-2/3 max-w-[520px] rounded-md bg-sunken" />
      <div className="mt-4 h-5 w-full max-w-[640px] rounded bg-sunken" />
      <div className="mt-2 h-5 w-1/2 max-w-[420px] rounded bg-sunken" />
      <div className="panel mt-8 h-48" />
      <div className="panel mt-10 h-40" />
    </div>
  );
}

function EmptyPlan({ apps, onAdd }: { apps: PickerApp[]; onAdd: (slug: string) => void }) {
  return (
    <div className="mx-auto max-w-[620px] py-10 text-center sm:py-16">
      <h1 className="t-h1 m-0">Start a launch plan</h1>
      <p className="measure mx-auto m-0 mt-3 text-[17px] leading-[27px]">
        Pick the apps your users need to connect. The plan shows which provider sets your launch date, what to do next for each app, and what an agent can do for you.
      </p>
      <div className="mt-6 text-left">
        <AppPicker apps={apps} selected={[]} onAdd={onAdd} onRemove={() => undefined} autoFocus />
      </div>
    </div>
  );
}

export function PlanClient({ apps, initialGuides, initialState, initialToday, demoDate, origin }: Props) {
  const stepCounts = useMemo(() => Object.fromEntries(apps.map((app) => [app.slug, app.steps])), [apps]);
  const plan = usePlan({ kind: "plan", stepCounts });
  const [picking, setPicking] = useState(false);

  // A bare list of apps carries nobody's progress. When the visitor has no plan of their own, take it as theirs instead of showing the shared-link notice.
  const { ready } = plan;

  const bySlug = useMemo(() => new Map(apps.map((app) => [app.slug, app])), [apps]);
  const known = useMemo(() => new Set(apps.map((app) => app.slug)), [apps]);
  // Until the browser state is read, show the link's own plan so a shared link renders on the server.
  const state = plan.ready ? plan.state : initialState;
  const today = plan.today ?? initialToday;
  const slugs = state.apps.map((app) => app.slug);
  const cache = usePlanGuides(initialGuides, slugs, known);

  const guides = slugs.map((slug) => cache.get(slug)).filter((guide): guide is Guide => Boolean(guide));
  useEffect(() => {
    if (ready) plan.reconcileGuides(guides);
  }, [guides, plan, ready]);
  const loading = slugs.some((slug) => known.has(slug) && !cache.has(slug));
  const unknown = slugs.filter((slug) => !known.has(slug));
  const appState = (slug: string) => state.apps.find((app) => app.slug === slug)!;
  // One calculation of each app's dates drives the chart, the sentences, the date tag and the Do next order.
  const dated = {
    start: state.start,
    today,
    submittedDay: (slug: string) => appState(slug)?.submitted ?? null,
    review: (slug: string) => appState(slug)?.review,
    active: (slug: string) => {
      const guide = cache.get(slug);
      return guide && planRoute(guide, appState(slug));
    },
  };
  const math = planMath(guides, dated);
  const kit = planKit(guides);
  const counts = actorCounts(guides);

  const add = (slug: string) => plan.update((current) => updateApp(current, slug, (entry) => entry));
  const remove = (slug: string) => plan.update((current) => removeApp(current, slug));

  const guideHref = (slug: string) => {
    const params = encodeGuide(state, slug);
    if (demoDate) params.set("demoDate", demoDate);
    const query = params.toString();
    return `/g/${slug}${query ? `?${query}` : ""}`;
  };

  if (!plan.ready && !initialState.apps.length) {
    return <Skeleton />;
  }

  if (!slugs.length) {
    return <EmptyPlan apps={apps} onAdd={add} />;
  }

  const names = slugs.map((slug) => bySlug.get(slug)?.name ?? slug);
  const title = names.length > 4 ? `Launch plan for ${names.length} apps` : `Launch plan for ${joinNames(names)}`;
  const sentenceTwo = guides.length ? planSentenceTwo(guides) : null;
  // The app that sets the date opens first; with no bounded wait, the first app in start order.
  const firstOpen = math.order[0]?.slug;
  // A bare list of apps carries nobody's progress, so the notice says so instead of claiming progress.
  const carriesProgress = Boolean(state.start || state.kit || state.apps.some((app) => app.done || app.submitted !== null));
  const started = Boolean(state.start || state.apps.some((app) => app.done));

  return (
    <div>
      {(plan.shared || plan.reset.length > 0 || plan.verifySubmission.length > 0 || unknown.length > 0) && (
        <div className="mb-6 grid gap-2">
          {plan.shared && (
            <Notice
              tone="info"
              action={
                <button type="button" className="btn btn-secondary btn-sm" onClick={plan.adopt}>
                  Use this as my plan
                </button>
              }
            >
              {carriesProgress ? "This link carries someone's progress. Your own plan is unchanged." : "This is a shared plan. Your own plan is unchanged."}
            </Notice>
          )}
          {plan.reset.length > 0 && (
            <Notice
              action={
                <button type="button" className="btn btn-text t-small" onClick={plan.dismissReset}>
                  Dismiss
                </button>
              }
            >
              Check the saved route and progress for {joinNames(plan.reset.map((slug) => bySlug.get(slug)?.name ?? slug))}. The guide has changed.
            </Notice>
          )}
          {plan.verifySubmission.length > 0 && (
            <Notice>Check the saved provider submission dates for {joinNames(plan.verifySubmission.map((slug) => bySlug.get(slug)?.name ?? slug))}.</Notice>
          )}
          {unknown.length > 0 && <Notice>{joinNames(unknown)} {unknown.length === 1 ? "is" : "are"} not in the library, so the plan leaves it out.</Notice>}
        </div>
      )}

      {/* Header */}
      <header className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between lg:gap-10">
        <div className="min-w-0 max-w-[760px]">
          <h1 className="t-h1 m-0">{title}</h1>
          {guides.length > 0 && (
            <>
              <p className="t-verdict m-0 mt-4">{planSentenceOne(guides, dated)}</p>
              {sentenceTwo && (
                <p className="measure m-0 mt-3 flex items-start gap-2.5 font-medium">
                  <span aria-hidden className="mt-[9px] h-2 w-2 flex-none rounded-full bg-[var(--done)]" />
                  {sentenceTwo}
                </p>
              )}
            </>
          )}
        </div>
        <div className="flex flex-none flex-wrap items-center gap-2">
          <button type="button" className="btn btn-secondary" aria-expanded={picking} aria-controls="add-app" onClick={() => setPicking((value) => !value)}>
            Add an app
          </button>
          <CopyButton label="Copy link with progress" copiedLabel="Link copied" getText={() => sharePlanHref(window.location.href)} variant={started ? "primary" : "secondary"} />
        </div>
      </header>

      {picking && (
        <div id="add-app" className="panel mt-6 p-4 sm:p-5">
          <AppPicker apps={apps} selected={slugs} onAdd={add} onRemove={remove} label="Add an app to this plan" autoFocus />
        </div>
      )}

      {/* Timeline */}
      <section aria-labelledby="timeline-title" className="panel mt-6 p-4 sm:p-6">
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-4">
          <h2 id="timeline-title" className="t-row m-0">
            When each app can go live
          </h2>
          <p className="t-small muted m-0">Each bar starts on the day you submit that app.</p>
        </div>
        {guides.length ? (
          <WaitChart
            form="dated"
            start={state.start}
            today={today}
            rows={math.order.map((guide) => ({
              slug: guide.slug,
              name: guide.name,
              icon: bySlug.get(guide.slug)?.icon ?? null,
              wait: math.wait.get(guide.slug)!,
              dates: math.dates.get(guide.slug),
              tag: math.setsDate?.slug === guide.slug ? math.setsDateTag : null,
              gate: guide.production.gate,
              note: guide.production.note,
              href: guideHref(guide.slug),
            }))}
          />
        ) : (
          <div className="h-32 animate-pulse rounded-md bg-sunken" />
        )}
        {loading && guides.length > 0 && <p className="t-small muted m-0 mt-3">Loading the rest of the plan.</p>}
      </section>

      {guides.length > 0 && (
        <>
          <Section id="do-next" title="Do next" intro="The next step for each app, in the order to start them." className="mt-12">
            <ol className="panel hairlines m-0 list-none overflow-hidden p-0">
              {math.order.map((guide, index) => (
                <AppProgressProvider key={guide.slug} guide={guide} origin={origin} plan={plan}>
                  <DoNextRow icon={bySlug.get(guide.slug)?.icon ?? null} guideHref={guideHref(guide.slug)} primary={index === 0} />
                </AppProgressProvider>
              ))}
            </ol>
          </Section>

          <div className={`mt-12 grid gap-12 ${kit.length ? "lg:grid-cols-2 lg:gap-8" : ""}`}>
            {kit.length > 0 && (
              <Section id="prepare" title="Prepare once" intro="Reviewers at different providers ask for the same things. Make each one once.">
                <KitList
                  lines={kit}
                  kit={state.kit}
                  onToggle={(bit, on) => plan.update((current) => ({ ...current, kit: on ? current.kit | (1 << bit) : current.kit & ~(1 << bit) }))}
                />
              </Section>
            )}
            <Section id="who" title="Who does the work">
              <div className="panel p-4 sm:p-5">
                <p className="m-0 font-medium">{planEffortSentence(counts)}</p>
                <div className="mt-4">
                  <StackBar
                    title="Who does each step"
                    segments={[
                      { label: "Agent can do this", value: counts.agent, fill: "agent" },
                      { label: "Agent prepares, you finish", value: counts.both, fill: "agent-wash" },
                      { label: "Only you", value: counts.human, fill: "ink" },
                    ]}
                  />
                </div>
                <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line pt-4">
                  <CopyButton
                    variant="secondary"
                    label="Hand the plan to your agent"
                    copiedLabel="Prompt copied"
                    getText={() => planPrompt(math.order.map((guide) => ({ guide, done: appState(guide.slug).done })), origin)}
                  />
                  <span className="t-small muted">Copies one prompt with each guide&apos;s Markdown link and the steps already done.</span>
                </div>
              </div>
            </Section>
          </div>

          <Section id="each-app" title="Each app" className="mt-12">
            <div className="grid gap-3">
              {math.order.map((guide) => (
                <AppProgressProvider key={guide.slug} guide={guide} origin={origin} plan={plan}>
                  <AppAccordion icon={bySlug.get(guide.slug)?.icon ?? null} guideHref={guideHref(guide.slug)} defaultOpen={guide.slug === firstOpen} onRemove={() => remove(guide.slug)} />
                </AppProgressProvider>
              ))}
            </div>
          </Section>
        </>
      )}
    </div>
  );
}

