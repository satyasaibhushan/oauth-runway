"use client";

import { stepDuration, stepPrompt } from "@/lib/derive";
import type { Guide } from "@/lib/guide-schema";
import { ActorChip } from "./ActorChip";
import { BrowserFrame, displayUrl } from "./BrowserFrame";
import { CopyButton, ExternalGlyph } from "./Button";
import { Citation } from "./Citation";
import { EvidenceMark } from "./EvidenceMark";
import { useGuide } from "./GuideProvider";

type Step = Guide["steps"][number];

/** The screenshot and URL where the browser attempt stopped, for the tested step. */
export function attemptStop(guide: Guide): { src: string; url: string | null; alt: string } | null {
  if (!guide.attempt.performed) return null;
  const steps = guide.attempt.steps;
  for (let index = steps.length - 1; index >= 0; index--) {
    const step = steps[index];
    if (!step.screenshot) continue;
    const opened = step.url ?? /https?:\/\/\S+/.exec(step.action)?.[0] ?? null;
    return { src: `/api/attempts/${guide.slug}/${step.screenshot}`, url: opened, alt: step.result };
  }
  return null;
}

/** Override 2: say exactly what was observed, never that the step was completed. */
export function testedCaption(guide: Guide, url: string | null): string {
  const stoppedAt = guide.attempt.stoppedAt?.replace(/\.$/, "") ?? null;
  if (url) return `The agent opened ${displayUrl(url)}${stoppedAt ? ` and stopped at ${stoppedAt}` : ""}.`;
  return stoppedAt ? `The agent stopped at ${stoppedAt}.` : "The agent stopped before this step.";
}

export function StepRow({ step, index, numbers }: { step: Step; index: number; numbers: Map<string, number> }) {
  const { guide, origin, app, open, toggleOpen, setStep, nextIndex, plan, submitIndex } = useGuide();
  const checked = Boolean(app.done & (1 << index));
  const isOpen = open.has(index);
  const bodyId = `step-${guide.slug}-${index + 1}-body`;
  const duration = stepDuration(step.duration, index === submitIndex);
  const stop = step.evidence.status === "tested" ? attemptStop(guide) : null;

  return (
    <li id={`step-${index + 1}`} className="step-row scroll-mt-20" data-next={plan.ready && nextIndex === index ? "true" : undefined}>
      <div className="flex min-h-12 items-start gap-3 px-4 py-3 sm:px-5">
        <input
          type="checkbox"
          className="check mt-px"
          checked={checked}
          onChange={(event) => setStep(index, event.target.checked)}
          aria-label={`Step ${index + 1} done: ${step.title}`}
        />
        <button
          type="button"
          className="flex min-w-0 flex-1 cursor-pointer flex-wrap items-baseline gap-x-3 gap-y-1.5 border-0 bg-transparent p-0 text-left text-ink"
          aria-expanded={isOpen}
          aria-controls={bodyId}
          onClick={() => toggleOpen(index)}
        >
          <span className="t-row flex min-w-0 flex-1 basis-[260px] gap-2">
            <span className="muted tnum w-4 flex-none text-right font-medium">{index + 1}</span>
            <span className="min-w-0">{step.title}</span>
          </span>
          <span className="flex min-w-0 flex-none items-center gap-3 pl-6 [overflow-wrap:anywhere] sm:pl-0">
            <ActorChip actor={step.actor} />
            {duration.row && <span className="t-small muted whitespace-nowrap">{duration.row}</span>}
            <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" className={`muted flex-none transition-transform ${isOpen ? "rotate-90" : ""}`}>
              <path d="M4.5 2.5 8 6l-3.5 3.5" stroke="currentColor" strokeWidth="1.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </span>
        </button>
      </div>
      <div id={bodyId} className="disclose" data-open={isOpen} inert={!isOpen}>
        <div>
          <div className="space-y-3 pb-4 pl-12 pr-4 sm:pl-[76px] sm:pr-5">
            {duration.detail && <p className="t-small muted m-0">Time: {duration.detail}</p>}
            <p className="measure m-0">
              {step.detail}
              <Citation ids={step.evidence.sourceIds} numbers={numbers} />
            </p>
            {step.evidence.status !== "sourced" && (
              <div className="flex flex-wrap items-center gap-2">
                <EvidenceMark status={step.evidence.status} note={step.evidence.note} />
                {step.evidence.status !== "tested" && step.evidence.note && <span className="t-small muted">{step.evidence.note}</span>}
              </div>
            )}
            {(step.agentCan || step.humanMust) && (
              <dl className="m-0 grid gap-2 rounded-lg border border-line p-3">
                {step.agentCan && (
                  <div className="grid gap-x-3 gap-y-1 sm:grid-cols-[52px_minmax(0,1fr)_auto] sm:items-baseline">
                    <dt className="t-small font-semibold text-agent">Agent</dt>
                    <dd className="t-small m-0">{step.agentCan}</dd>
                    <dd className="m-0">
                      <CopyButton label="Copy prompt" getText={() => stepPrompt(guide, step, origin)} variant="text" className="t-small" />
                    </dd>
                  </div>
                )}
                {step.humanMust && (
                  <div className="grid gap-x-3 gap-y-1 sm:grid-cols-[52px_minmax(0,1fr)_auto] sm:items-baseline">
                    <dt className="t-small font-semibold">You</dt>
                    <dd className="t-small m-0">{step.humanMust}</dd>
                    <dd className="m-0">
                      {step.url && (
                        <a className="link t-small inline-flex items-center gap-1 font-semibold" href={step.url} target="_blank" rel="noreferrer">
                          Open this page
                          <ExternalGlyph />
                        </a>
                      )}
                    </dd>
                  </div>
                )}
              </dl>
            )}
            {!step.humanMust && step.url && (
              <a className="link t-small inline-flex items-center gap-1 font-semibold" href={step.url} target="_blank" rel="noreferrer">
                Open this page
                <ExternalGlyph />
              </a>
            )}
            {stop && (
              <figure className="m-0">
                <BrowserFrame src={stop.src} url={stop.url} alt={stop.alt} width={280} />
                <figcaption className="t-small muted mt-2 max-w-[420px]">{testedCaption(guide, stop.url)}</figcaption>
              </figure>
            )}
          </div>
        </div>
      </div>
    </li>
  );
}
