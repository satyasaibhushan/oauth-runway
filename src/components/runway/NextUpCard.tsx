"use client";

import { useRef } from "react";
import { providerEmail, shortDate, stepPrompt } from "@/lib/derive";
import { ActorChip } from "./ActorChip";
import { ButtonLink, CopyButton } from "./Button";
import { useGuide } from "./GuideProvider";
import { WaitBar } from "./WaitBar";

function WaitBlock() {
  const { guide, wait } = useGuide();
  const days = guide.production.days;
  if (wait.kind === "not-submitted") return null;
  const provider = guide.provider;
  return (
    <div className="wait-row -mx-4 mb-4 px-4 py-3">
      <p className="t-row m-0">{wait.kind === "overdue" ? `Past ${provider}'s longest estimate` : `Waiting on ${provider}`}</p>
      <p className={`t-small m-0 ${wait.kind === "overdue" ? "text-stop" : ""}`}>
        Day {wait.day}
        {wait.kind === "waiting" && days ? ` of ${days.min} to ${days.max}. Latest ${shortDate(wait.latest, wait.submitted)}.` : ""}
        {wait.kind === "overdue" ? `, ${wait.overBy} ${wait.overBy === 1 ? "day" : "days"} past. Ask for an update.` : ""}
        {wait.kind === "unknown" ? " since you applied. No published timeline." : ""}
      </p>
      {days && (
        <div className="relative mt-2 h-5 [--gutter:0px]">
          <WaitBar days={days} domain={Math.max(days.max, wait.day)} today={wait.day} animate={false} />
        </div>
      )}
      {(wait.kind === "overdue" || wait.kind === "unknown") && (
        <div className="mt-2">
          <CopyButton
            label={wait.kind === "overdue" ? `Copy email to ${provider}` : "Copy email asking for a date"}
            getText={() => providerEmail(guide, wait.submitted).text}
            variant="secondary"
            size="sm"
          />
        </div>
      )}
    </div>
  );
}

function CardBody({ onAction }: { onAction?: () => void }) {
  const { guide, origin, app, nextIndex, setStep, wait, submitIndex } = useGuide();
  const total = guide.steps.length;
  const doneCount = guide.steps.filter((_, index) => app.done & (1 << index)).length;
  const step = nextIndex === null ? null : guide.steps[nextIndex];
  const consoleUrl = step?.url ?? guide.developerPortal ?? null;
  const waiting = wait.kind !== "not-submitted";
  const duringWait = waiting && submitIndex !== null && nextIndex !== null && nextIndex > submitIndex;

  return (
    <>
      <div className="flex items-baseline justify-between">
        <span className="t-small font-semibold">{step ? "Next up" : "Done"}</span>
        <span className="t-small muted tnum">{step ? `${nextIndex! + 1} of ${total}` : `${total} of ${total}`}</span>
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
              {step.duration && <span className="t-small muted">{step.duration}</span>}
            </div>
            <div className="mt-4 grid gap-2">
              {step.actor !== "human" && <CopyButton label="Copy prompt for your agent" getText={() => stepPrompt(guide, step, origin)} block />}
              {step.actor !== "agent" && consoleUrl && (
                <ButtonLink href={consoleUrl} variant={step.actor === "human" ? "primary" : "secondary"} block>
                  Open the {guide.provider} console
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
            <p className="t-row m-0">All {total} steps done.</p>
            <div className="mt-3">
              <CopyButton label="Copy link with progress" getText={() => window.location.href} variant="secondary" block />
            </div>
          </>
        )}
      </div>
    </>
  );
}

/** The sticky "Next up" card on desktop, and a bottom bar that opens it as a sheet on phones. */
export function NextUpCard() {
  const { guide, nextIndex, setStep } = useGuide();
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
            <span className="block truncate text-[14px] font-semibold">{step ? step.title : "Copy the link to share it"}</span>
          </button>
          {step ? (
            <button type="button" className="btn btn-sm flex-none" onClick={() => setStep(nextIndex!, true)}>
              Mark done
            </button>
          ) : (
            <CopyButton label="Copy link" getText={() => window.location.href} size="sm" />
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
