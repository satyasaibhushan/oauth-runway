"use client";

import type { CSSProperties } from "react";
import { ActorChip } from "@/components/runway/ActorChip";
import { AppIcon } from "@/components/runway/AppIcon";
import { CaseChart } from "@/components/runway/CaseChart";
import { knownWait, providerShort, stepDuration, submitStepIndex, verdictSentence, waits } from "@/lib/derive";
import type { Guide } from "@/lib/guide-schema";
import styles from "./generate.module.css";
import { captionUrl, handoffLabel, isWholeGuide, uniqueDomains, type RunState } from "./run-state";

const delay = (ms: number): CSSProperties => ({ animationDelay: `${ms}ms` });

/** Lowercase the gate's first letter mid-sentence unless it starts with a name. */
export function gateText(guide: Pick<Guide, "production" | "provider" | "name">): string {
  const text = guide.production.gate.trim();
  const first = text.split(/[\s,]/)[0] ?? "";
  const names = new Set(`${guide.provider} ${guide.name}`.split(/\s+/));
  if (!/^[A-Z][a-z]/.test(first) || names.has(first)) return text;
  return text[0].toLowerCase() + text.slice(1);
}

function Bone({ className = "", style }: { className?: string; style?: CSSProperties }) {
  return <span aria-hidden="true" className={`${styles.bone} ${className}`} style={style} />;
}

/** What the run has found so far, so the guide column is never only skeleton. */
function SoFar({ run }: { run: RunState }) {
  const domains = uniqueDomains(run.sources);
  const attempt = run.steps.find((step) => step.id === "attempt");
  const stopped = attempt?.tag === "handoff" ? handoffLabel(attempt.detail, captionUrl(attempt.shots.at(-1)?.caption ?? "")) : null;
  if (!domains.length && !stopped) return null;
  return (
    <div className={`mt-4 rounded-lg border border-line p-3 ${styles.fade}`}>
      <p className="t-small m-0 font-semibold">So far</p>
      <ul className="t-small m-0 mt-1 grid list-none gap-1 p-0">
        {domains.length > 0 && (
          <li>
            {run.sources.length} {run.sources.length === 1 ? "page" : "pages"} read on{" "}
            <span className="muted">{domains.map((entry) => entry.domain).join(", ")}</span>
          </li>
        )}
        {stopped && <li>{stopped}</li>}
      </ul>
    </div>
  );
}

function Skeleton({ run }: { run: RunState }) {
  const { phase } = run;
  if (phase === "error" || phase === "stopped") {
    return (
      <p className="muted measure m-0 mt-4">
        {phase === "error" ? "This run ended before it wrote a guide." : "You stopped waiting before the guide arrived."}
      </p>
    );
  }
  return (
    <div>
      <SoFar run={run} />
      <p className="t-small muted m-0 mt-4">Writing the guide once research finishes</p>
      <div className="mt-3 grid gap-2.5">
        <Bone className="h-4 w-full" />
        <Bone className="h-4 w-4/5" />
        <Bone className="mt-1 w-3/5" />
      </div>
      <div className="mt-6 grid gap-3 border-t border-line pt-5" aria-hidden="true">
        {["Fast case", "Slow case"].map((label, index) => (
          <div key={label} className="grid grid-cols-[72px_minmax(0,1fr)] items-center gap-3">
            <span className="t-chart muted">{label}</span>
            <Bone className="h-3.5" style={{ width: index ? "86%" : "48%" }} />
          </div>
        ))}
      </div>
      <p className="t-row muted m-0 mt-6">Checklist</p>
      <ol className="panel hairlines m-0 mt-3 list-none overflow-hidden p-0" aria-hidden="true">
        {[72, 56, 80, 48, 64].map((width, index) => (
          <li key={index} className="flex items-center gap-3 px-4 py-3.5">
            <span className="t-small muted tnum w-4 text-right">{index + 1}</span>
            <Bone style={{ width: `${width}%` }} />
          </li>
        ))}
      </ol>
    </div>
  );
}

function Filled({ guide }: { guide: Guide }) {
  return (
    <div>
      <div className={styles.fade}>
        <p className="t-verdict m-0 mt-4">{verdictSentence(guide)}</p>
        <p className="muted measure m-0 mt-2">
          <span className="font-medium text-ink">The gate:</span> {gateText(guide)}
        </p>
      </div>
      <div className={`mt-6 border-t border-line pt-5 ${styles.fade}`} style={delay(150)}>
        {waits(knownWait(guide)) ? (
          <CaseChart phases={guide.phases} days={guide.production.days} provider={providerShort(guide)} hasSubmitStep={submitStepIndex(guide) !== null} />
        ) : (
          <p className="t-row m-0">No review. Any user can connect as soon as you finish setup.</p>
        )}
      </div>
      <p className={`t-row m-0 mt-6 ${styles.fade}`} style={delay(250)}>
        Checklist
      </p>
      <ol className="panel hairlines m-0 mt-3 list-none overflow-hidden p-0">
        {guide.steps.map((step, index) => (
          <li key={step.id + index} className={`flex flex-wrap items-baseline gap-x-3 gap-y-1.5 px-4 py-3 ${styles.fade}`} style={delay(300 + index * 120)}>
            <span className="t-row flex min-w-0 flex-1 basis-[240px] gap-2">
              <span className="muted tnum w-4 flex-none text-right font-medium">{index + 1}</span>
              <span className="min-w-0">{step.title}</span>
            </span>
            <span className="flex items-center gap-2 pl-6 sm:pl-0">
              <ActorChip actor={step.actor} />
              {stepDuration(step.duration, index === submitStepIndex(guide)).row && <span className="t-small muted">{stepDuration(step.duration).row}</span>}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** The guide being built. Read-only while the run is going; skeletons until the validated guide arrives. */
export function GuideDraft({ run, iconPath }: { run: RunState; iconPath: string | null }) {
  const name = run.resolved?.name ?? run.guide.name;
  const whole = isWholeGuide(run.guide) ? run.guide : null;
  return (
    <section className="panel p-4 sm:p-6" aria-labelledby="draft-title" aria-busy={run.phase === "running"} inert>
      <div className="flex min-h-8 items-center gap-3">
        {name ? (
          <span className={styles.fade}>
            <AppIcon name={name} path={iconPath} size={32} />
          </span>
        ) : (
          <Bone className="h-8 w-8 rounded-lg" />
        )}
        <h2 id="draft-title" className="t-h2 m-0 min-w-0 flex-1">
          {name ? <span className={styles.fade}>{name}</span> : <Bone className="h-5 w-40" />}
          <span className="sr-only"> guide</span>
        </h2>
      </div>
      {whole ? <Filled guide={whole} /> : <Skeleton run={run} />}
    </section>
  );
}
