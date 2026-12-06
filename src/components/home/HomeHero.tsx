"use client";

import Link from "next/link";
import { useMemo } from "react";
import { WaitChart } from "@/components/runway/WaitChart";
import { planMath, previewSummary } from "@/lib/derive";
import { removeApp, updateApp } from "@/lib/plan-state";
import { asPlanGuide, type PickerApp } from "./apps";
import { AppPicker } from "./AppPicker";
import { useStoredPlan } from "./stored-plan";

function PreviewPanel({ picked, example, onStart }: { picked: PickerApp[]; example: PickerApp[]; onStart: () => void }) {
  const showing = picked.length ? picked : example;
  const { ordered, math } = useMemo(() => {
    const bySlug = new Map(showing.map((app) => [app.slug, app]));
    const result = planMath(showing.map(asPlanGuide));
    return { ordered: result.order.map((guide) => bySlug.get(guide.slug)!), math: result };
  }, [showing]);
  const summary = previewSummary(ordered.map(asPlanGuide));
  const isExample = picked.length === 0;
  const first = picked[0];

  return (
    <section aria-labelledby="preview-title" className="panel p-4 sm:p-6">
      <div className="flex items-baseline justify-between gap-4">
        <h2 id="preview-title" className="t-row m-0">
          {isExample ? "Example plan" : "Your plan so far"}
        </h2>
        {!isExample && <span className="t-small muted tnum flex-none">{picked.length === 1 ? "1 app" : `${picked.length} apps`}</span>}
      </div>
      <p className="t-small muted m-0 mt-0.5">Days after you submit each app for review.</p>
      <div className="mt-4">
        <WaitChart
          rows={ordered.map((app) => ({
            slug: app.slug,
            name: app.name,
            icon: app.icon,
            wait: math.wait.get(app.slug)!,
            gate: app.gate,
            note: app.note,
            tag: math.setsDate?.slug === app.slug ? math.setsDateTag : null,
          }))}
          rowHeight={32}
          legend
        />
      </div>
      <div className="mt-5 flex flex-col gap-4 border-t border-line pt-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="m-0 font-medium" aria-live="polite">
          {summary}
        </p>
        {picked.length >= 2 ? (
          <Link href="/plan" className="btn flex-none">
            Open the plan
          </Link>
        ) : first ? (
          <Link href={`/g/${first.slug}`} className="btn flex-none">
            Open the {first.name} guide
          </Link>
        ) : (
          <button type="button" className="btn btn-secondary flex-none" onClick={onStart}>
            Start with this example
          </button>
        )}
      </div>
    </section>
  );
}

/** The question, the picker, and a plan preview that draws as apps are added. */
export function HomeHero({ apps, example }: { apps: PickerApp[]; example: PickerApp[] }) {
  const { state, update } = useStoredPlan();
  const bySlug = useMemo(() => new Map(apps.map((app) => [app.slug, app])), [apps]);
  const picked = state.apps.map((entry) => bySlug.get(entry.slug)).filter((app): app is PickerApp => Boolean(app));

  return (
    <div className="grid gap-8 lg:grid-cols-12 lg:gap-10">
      <div className="min-w-0 lg:col-span-5 lg:pt-4">
        <h1 className="t-home m-0">Know the OAuth wait before you build.</h1>
        <p className="t-body measure m-0 mt-4 text-[17px] leading-[27px]">
          Pick the apps your users connect. Get one launch plan ordered by wait, split between your agent and you.
        </p>
        <div className="mt-6">
          <p className="t-row m-0 mb-2">Which apps do your users need to connect?</p>
          <AppPicker
            apps={apps}
            selected={picked.map((app) => app.slug)}
            onAdd={(slug) => update((current) => updateApp(current, slug, (entry) => entry))}
            onRemove={(slug) => update((current) => removeApp(current, slug))}
          />
        </div>
      </div>
      <div className="min-w-0 lg:col-span-7">
        <PreviewPanel
          picked={picked}
          example={example}
          onStart={() => update((current) => example.reduce((state, app) => updateApp(state, app.slug, (entry) => entry), current))}
        />
      </div>
    </div>
  );
}
