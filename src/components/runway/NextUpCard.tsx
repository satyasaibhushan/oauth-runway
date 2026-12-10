"use client";

import { sharePlanHref } from "@/lib/use-plan";

import { useRef } from "react";
import { useWaitStatus } from "@/components/plan/AppRows";
import { isWaiting, providerEmail, providerShort, stepDuration, stepPrompt } from "@/lib/derive";
import { ActorChip } from "./ActorChip";
import { ButtonLink, CopyButton } from "./Button";
import { useGuide } from "./GuideProvider";
import { WaitBar } from "./WaitBar";

function WaitBlock() {
  const { guide, wait, known, setApproval } = useGuide();
  const status = useWaitStatus();
  if (!isWaiting(wait)) return null;
  const provider = providerShort(guide);
  const range = known.kind === "bounded" ? known.days : null;
  const day = "day" in wait ? wait.day : 0;
  const ask = wait.kind === "overdue" || wait.kind === "unknown" || (wait.kind === "partly" && wait.past);
  return (
    <div className="wait-row -mx-4 mb-4 px-4 py-3">
      <p className={`t-small m-0 font-medium ${wait.kind === "overdue" ? "text-stop" : ""}`}>{status.text}</p>
      {range && (
        <div className="relative mt-2 h-5 [--gutter:0px]">
          <WaitBar days={range} domain={Math.max(range.max, day)} today={day} animate={false} />
        </div>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2">
        {ask && (
          <CopyButton
            label={wait.kind === "unknown" ? "Copy email asking for a date" : `Copy email to ${provider}`}
            getText={() => providerEmail(guide, wait.submitted).text}
            variant="secondary"
            size="sm"
          />
        )}
        <button type="button" className="btn btn-text t-small" onClick={() => setApproval(true)}>
          Mark approved
        </button>
      </div>
    </div>
  );
}

/** "Waiting on Google", "Past Google's longest estimate", "Approved", "Done": the rail header once no step is left. */
function headerLabel(kind: ReturnType<typeof useGuide>["wait"]["kind"], provider: string): string {
  if (kind === "overdue") return `Past ${provider}'s longest estimate`;
  if (kind === "waiting" || kind === "partly" || kind === "unknown") return `Waiting on ${provider}`;
  if (kind === "approved") return "Approved";
  if (kind === "scheduled") return "Submission scheduled";
  if (kind === "changes_requested") return "Changes requested";
  return "Done";
}

function CardBody({ onAction }: { onAction?: () => void }) {
  const { guide, origin, app, nextIndex, setStep, wait, submitIndex } = useGuide();
  const total = guide.steps.length;
  const doneCount = guide.steps.filter((_, index) => app.done & (1 << index)).length;
  const step = nextIndex === null ? null : guide.steps[nextIndex];
  const consoleUrl = step?.url ?? guide.developerPortal ?? null;
  const waiting = isWaiting(wait);
  const duringWait = waiting && submitIndex !== null && nextIndex !== null && nextIndex > submitIndex;
  const provider = providerShort(guide);
  const duration = step ? stepDuration(step.duration, nextIndex === submitIndex).row : null;

  return (
    <>
      <div className="flex items-baseline justify-between gap-3">
        <span className={`t-small font-semibold ${!step && wait.kind === "overdue" ? "text-stop" : ""}`}>{step ? "Next up" : headerLabel(wait.kind, provider)}</span>
        <span className="t-small muted tnum flex-none">{step ? `${nextIndex! + 1} of ${total}` : `${doneCount} of ${total} steps done`}</span>
      </div>
      <div className="mt-2 h-1 overflow-hidden rounded-full bg-sunken" aria-hidden="true">
        <div className="h-full rounded-full bg-done transition-[width] duration-200" style={{ width: `${(doneCount / total) * 100}%` }} />
      </div>
      <div className="mt-4">
        <WaitBlock />
        {step ? (
          <>
            {duringWait && <p className="t-small muted m-0 mb-1">You can do this during the wait</p>}
            <p className="t-row m-0">{step.title}</p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <ActorChip actor={step.actor} />
              {duration && <span className="t-small muted">{duration}</span>}
            </div>
            <div className="mt-4 grid gap-2">
              {step.actor !== "human" && <CopyButton label="Copy prompt for your agent" getText={() => stepPrompt(guide, step, origin)} block />}
              {step.actor !== "agent" && consoleUrl && (
                <ButtonLink href={consoleUrl} variant={step.actor === "human" ? "primary" : "secondary"} block>
                  Open the {provider} console
                </ButtonLink>
              )}
              <button
                type="button"
                className="btn btn-secondary btn-block"
                onClick={() => {
                  setStep(nextIndex!, true);
                  onAction?.();
                }}
              >
                Mark done
              </button>
            </div>
            <a href="#stuck" className="link t-small mt-3 inline-block font-medium" onClick={onAction}>
              Stuck on this step?
            </a>
          </>
        ) : (
          <>
            {!waiting && <p className="t-row m-0">{wait.kind === "approved" ? `${provider} approved the app. All ${total} steps done.` : `All ${total} steps done.`}</p>}
            <div className="mt-3">
              <CopyButton label="Copy link with progress" getText={() => sharePlanHref(window.location.href)} variant="secondary" block />
            </div>
          </>
        )}
      </div>
    </>
  );
}

/** The sticky "Next up" card on desktop, and a bottom bar that opens it as a sheet on phones. */
export function NextUpCard() {
  const { guide, origin, nextIndex, setStep, wait } = useGuide();
  const status = useWaitStatus();
  const sheet = useRef<HTMLDialogElement>(null);
  const step = nextIndex === null ? null : guide.steps[nextIndex];
  const close = () => sheet.current?.close();

  return (
    <>
      <section aria-label="Next up" className="panel next-card sticky top-20 hidden p-4 lg:block">
        <CardBody />
      </section>

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-panel px-4 py-2.5 shadow-[0_-4px_16px_rgb(0_0_0/0.06)] lg:hidden">
        <div className="flex items-center gap-3">
          <button type="button" className="min-w-0 flex-1 cursor-pointer border-0 bg-transparent p-0 text-left text-ink" onClick={() => sheet.current?.showModal()} aria-haspopup="dialog">
            <span className="t-small muted block">{step ? `Next up, ${nextIndex! + 1} of ${guide.steps.length}` : "All steps done"}</span>
            <span className={`block truncate text-[14px] font-semibold ${!step && wait.kind === "overdue" ? "text-stop" : ""}`}>
              {step ? step.title : wait.kind !== "not-submitted" ? status.text : "Copy the link to share it"}
            </span>
          </button>
          {step && step.actor !== "human" ? (
            <CopyButton label="Copy prompt" getText={() => stepPrompt(guide, step, origin)} size="sm" className="flex-none" />
          ) : step ? (
            <button type="button" className="btn btn-sm flex-none" onClick={() => setStep(nextIndex!, true)}>
              Mark done
            </button>
          ) : (
            <CopyButton label="Copy link" getText={() => sharePlanHref(window.location.href)} size="sm" />
          )}
        </div>
      </div>

      <dialog ref={sheet} className="sheet lg:hidden" aria-label="Next up" onClick={(event) => event.target === sheet.current && close()}>
        <div className="p-4 pb-6">
          <div className="mb-3 flex justify-end">
            <button type="button" className="icon-btn" onClick={close} aria-label="Close">
              <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
                <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
              </svg>
            </button>
          </div>
          <CardBody onAction={close} />
        </div>
      </dialog>
    </>
  );
}
