"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AppIcon } from "@/components/runway/AppIcon";
import { ButtonLink } from "@/components/runway/Button";
import { Checklist } from "@/components/runway/Checklist";
import { sourceNumbers } from "@/components/runway/Citation";
import { GuideCaseChart } from "@/components/runway/GuideClient";
import { GuideProvider, useGuide } from "@/components/runway/GuideProvider";
import { NextUpCard } from "@/components/runway/NextUpCard";
import { Notice } from "@/components/runway/Notice";
import { SomethingElseRow, StuckRow } from "@/components/runway/StuckRow";
import { knownWait, verdictSentence, waits } from "@/lib/derive";
import { formatElapsed } from "@/lib/format";
import type { Guide } from "@/lib/guide-schema";
import { storedPlanHref } from "@/lib/use-plan";
import styles from "./generate.module.css";
import { gateText } from "./GuideDraft";
import { RunLog } from "./RunLog";
import { uniqueDomains, type RunState } from "./run-state";

function AddToPlan() {
  const { inPlan, addToPlan, plan } = useGuide();
  const [planHref, setPlanHref] = useState("/plan");
  useEffect(() => setPlanHref(storedPlanHref()), [plan.state]);
  if (plan.ready && inPlan && !plan.shared) {
    return (
      <Link href={planHref} className="btn btn-text t-small">
        In your plan
      </Link>
    );
  }
  return (
    <button type="button" className="btn btn-text t-small" onClick={plan.shared ? plan.adopt : addToPlan}>
      Add to plan
    </button>
  );
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

/**
 * The guide the run just wrote, shown where the run was. The address bar
 * already reads /g/{slug}, so a reload opens the full guide page.
 */
export function FinishedGuide({ guide, run, iconPath }: { guide: Guide; run: RunState; iconPath: string | null }) {
  const [showRun, setShowRun] = useState(false);
  const numbers = sourceNumbers(guide.sources);
  const seconds = run.done?.seconds ?? 0;
  const origin = typeof window === "undefined" ? "" : window.location.origin;

  return (
    <GuideProvider guide={guide} origin={origin}>
      <article className="wrap pb-28 pt-6 lg:pb-12">
        <Notice
          tone="info"
          action={
            <span className="flex items-center gap-4">
              <button type="button" className="btn btn-text t-small" aria-expanded={showRun} aria-controls="finished-run" onClick={() => setShowRun((open) => !open)}>
                {showRun ? "Hide the run" : "See the run"}
              </button>
              <AddToPlan />
            </span>
          }
        >
          {run.replay
            ? `Replay of a saved run. The guide it saved draws on ${guide.sources.length} ${guide.sources.length === 1 ? "source" : "sources"}.`
            : `Researched in ${formatElapsed(seconds)} from ${guide.sources.length} ${guide.sources.length === 1 ? "source" : "sources"}.`}
        </Notice>
        <div id="finished-run" hidden={!showRun} className="mt-4 max-w-[640px]">
          {showRun && <RunLog run={run} />}
        </div>

        <header className={`mt-8 flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between lg:gap-10 ${styles.fade}`}>
          <div className="min-w-0 max-w-[760px]">
            <div className="flex items-center gap-3">
              <AppIcon name={guide.name} path={iconPath} size={32} />
              <h1 className="t-h1 m-0">
                {guide.name}
                <span className="sr-only">: OAuth app setup and approval</span>
              </h1>
            </div>
            <p className="t-verdict m-0 mt-4">{verdictSentence(guide)}</p>
            <p className="muted measure m-0 mt-2">
              <span className="font-medium text-ink">The gate:</span> {gateText(guide)}
            </p>
            <p className="t-small muted m-0 mt-3">
              Written by the research agent and not yet reviewed by a person.{guide.attempt.performed ? " Tried in a real browser." : ""}
            </p>
          </div>
          <div className="flex-none">
            <ButtonLink href={`/g/${guide.slug}`} variant="secondary">
              Open the full guide
            </ButtonLink>
          </div>
        </header>

        <section className="panel mt-6 p-4 sm:p-6" aria-labelledby="finished-timeline">
          <h2 id="finished-timeline" className="sr-only">
            How long it takes
          </h2>
          {waits(knownWait(guide)) ? <GuideCaseChart /> : <p className="t-row m-0">No review. Any user can connect as soon as you finish setup.</p>}
        </section>

        <div className="mt-2 grid gap-x-6 lg:grid-cols-12">
          <div className="min-w-0 lg:col-span-8">
            <section id="checklist" className="section scroll-mt-20" aria-labelledby="checklist-title">
              <h2 id="checklist-title" className="t-h2 m-0">
                Checklist
              </h2>
              <p className="t-small muted measure m-0 mt-1">Check steps off as you go. Your progress stays in this browser and in the link.</p>
              <div className="mt-4">
                <Checklist numbers={numbers} />
              </div>
            </section>

            <section id="stuck" className="section scroll-mt-20" aria-labelledby="stuck-title">
              <h2 id="stuck-title" className="t-h2 m-0">
                If you get stuck
              </h2>
              <div className="panel hairlines mt-4 overflow-hidden">
                {guide.blockers.map((blocker, index) => (
                  <StuckRow key={index} blocker={blocker} numbers={numbers} />
                ))}
                <SomethingElseRow />
              </div>
            </section>

            <section id="sources" className="section scroll-mt-20" aria-labelledby="sources-title">
              <h2 id="sources-title" className="t-h2 m-0">
                Read on these pages
              </h2>
              <p className="t-small muted m-0 mt-1">{uniqueDomains(guide.sources).map(({ domain }) => domain).join(", ")}</p>
              <ol className="panel hairlines m-0 mt-4 list-none overflow-hidden p-0">
                {guide.sources.map((source, index) => (
                  <li key={source.id} id={`source-${index + 1}`} className="grid scroll-mt-24 grid-cols-[28px_minmax(0,1fr)] px-4 py-2 target:bg-agent-wash">
                    <span className="t-small muted tnum">{index + 1}</span>
                    <span className="min-w-0">
                      <a className="link t-small font-medium [overflow-wrap:anywhere]" href={source.url} target="_blank" rel="noreferrer">
                        {source.title}
                      </a>
                      <span className="t-small muted"> {hostOf(source.url)}</span>
                    </span>
                  </li>
                ))}
              </ol>
              <p className="t-small muted m-0 mt-4">
                Scopes, the browser screenshots and what the research could not confirm are on the{" "}
                <Link className="link" href={`/g/${guide.slug}#how-we-know`}>
                  full guide
                </Link>
                .
              </p>
            </section>
          </div>

          <aside className="min-w-0 lg:col-span-4 lg:pt-12" aria-label="Next up">
            <NextUpCard />
          </aside>
        </div>
      </article>
    </GuideProvider>
  );
}
