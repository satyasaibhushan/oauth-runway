"use client";

import Link from "next/link";
import { ActorChip } from "@/components/runway/ActorChip";
import { AppIcon } from "@/components/runway/AppIcon";
import { ButtonLink, CopyButton } from "@/components/runway/Button";
import { Checklist } from "@/components/runway/Checklist";
import { useGuide } from "@/components/runway/GuideProvider";
import { isWaiting, providerEmail, providerShort, shortDate, stepDuration, stepPrompt, waits } from "@/lib/derive";
import { formatDays } from "@/lib/format";

/** Citations link to a guide's own source list, which the plan page does not show. */
const NO_CITATIONS = new Map<string, number>();

const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

function useDoneCount(): number {
  const { guide, app } = useGuide();
  return guide.steps.filter((_, index) => app.done & (1 << index)).length;
}

/**
 * One line on where an app stands. Provider state comes first, whatever the
 * checklist says: past the longest estimate, then waiting, then approved or
 * done. "Done" for an app with a review means the developer marked it approved.
 */
export function useWaitStatus(): { text: string; tone: "done" | "wait" | "stop" | "plain" } {
  const { guide, wait, nextIndex, known, submitIndex } = useGuide();
  const provider = providerShort(guide);
  switch (wait.kind) {
    case "scheduled":
      return { text: `Submission scheduled for ${shortDate(wait.submitted)}.`, tone: "plain" };
    case "changes_requested":
      return { text: `Changes requested by ${provider}. Review the feedback before submitting again.`, tone: "stop" };
    case "overdue":
      return { text: `Past ${provider}'s longest estimate by ${plural(wait.overBy, "day")}. Ask for an update.`, tone: "stop" };
    case "waiting":
      if (wait.day === 0) return { text: `Submitted today. Earliest ${shortDate(wait.earliest)}, latest ${shortDate(wait.latest, wait.earliest)}.`, tone: "wait" };
      return { text: `Waiting on ${provider}. Day ${wait.day}. ${provider}'s range is ${formatDays(known.kind === "bounded" ? known.days : null).toLowerCase()}.`, tone: "wait" };
    case "partly":
      if (wait.past) return { text: `Waiting on ${provider}. Day ${wait.day}. The published reviews were due by ${shortDate(wait.latest, wait.submitted)}.`, tone: "wait" };
      return { text: `Waiting on ${provider}. Day ${wait.day}. Published reviews end between ${shortDate(wait.earliest)} and ${shortDate(wait.latest, wait.earliest)}.`, tone: "wait" };
    case "unknown":
      return { text: `Waiting on ${provider}. Day ${wait.day}, no published timeline.`, tone: "wait" };
    case "approved":
      return { text: `Approved by ${provider}`, tone: "done" };
    default:
      if (!waits(known)) return nextIndex === null ? { text: "Done", tone: "done" } : { text: "No review", tone: "plain" };
      // With no step that starts the clock there is nothing to count, and nothing to call done.
      if (nextIndex === null && submitIndex === null) return { text: `All steps done. Ask ${provider} for a date.`, tone: "plain" };
      if (known.kind === "partly") return { text: `Not submitted yet. Published reviews take ${formatDays(known.days).toLowerCase()}.`, tone: "plain" };
      if (known.kind === "bounded") return { text: `Not submitted yet. Then ${formatDays(known.days).toLowerCase()}.`, tone: "plain" };
      return { text: "Not submitted yet. No published timeline.", tone: "plain" };
  }
}

const TONE: Record<ReturnType<typeof useWaitStatus>["tone"], string> = {
  done: "text-done font-semibold",
  wait: "text-wait-ink font-semibold",
  stop: "text-stop font-semibold",
  plain: "muted",
};

function DoneCheck() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" className="flex-none text-done">
      <circle cx="8" cy="8" r="7" fill="currentColor" />
      <path d="M4.8 8.2 7 10.3l4.2-4.6" stroke="#fff" strokeWidth="1.6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** "Do next": an app's first unchecked step with the same actions as the guide's "Next up" card. */
export function DoNextRow({ icon, guideHref, primary = false }: { icon: string | null; guideHref: string; primary?: boolean }) {
  const { guide, origin, nextIndex, setStep, wait, submitIndex, setApproval } = useGuide();
  const status = useWaitStatus();
  const step = nextIndex === null ? null : guide.steps[nextIndex];
  const waiting = isWaiting(wait);
  const duringWait = waiting && submitIndex !== null && nextIndex !== null && nextIndex > submitIndex;
  const consoleUrl = step?.url ?? guide.developerPortal ?? null;
  const provider = providerShort(guide);
  const duration = step ? stepDuration(step.duration, nextIndex === submitIndex).row : null;
  // One primary button on the page: the first action on the first row.
  const lead = !step ? null : step.actor !== "human" ? "prompt" : consoleUrl ? "console" : "done";
  const variant = (action: "prompt" | "console" | "done") => (primary && lead === action ? "primary" : "secondary");

  return (
    <li className="grid gap-x-5 gap-y-3 px-4 py-4 sm:px-5 md:grid-cols-[168px_minmax(0,1fr)_auto] md:items-center">
      <Link href={guideHref} className="flex min-w-0 items-center gap-2.5 self-start text-[15px] font-semibold no-underline hover:underline md:self-center">
        <AppIcon name={guide.name} path={icon} size={24} />
        <span className="truncate">{guide.name}</span>
      </Link>
      <div className="min-w-0">
        {(waiting || wait.kind === "approved" || (step && (wait.kind === "changes_requested" || wait.kind === "scheduled"))) && <p className={`t-small m-0 ${TONE[status.tone]}`}>{status.text}</p>}
        {step ? (
          <>
            {duringWait && <p className="t-small muted m-0">You can do this during the wait:</p>}
            <p className="t-row m-0">
              <span className="muted tnum mr-2 font-medium">{nextIndex! + 1}</span>
              {step.title}
            </p>
            <div className="mt-1.5 flex flex-wrap items-center gap-2">
              <ActorChip actor={step.actor} />
              {duration && <span className="t-small muted">{duration}</span>}
            </div>
          </>
        ) : (
          !waiting &&
          wait.kind !== "approved" && (
            <p className={`t-row m-0 flex items-center gap-2 ${status.tone === "done" ? "" : "font-medium"}`}>
              {status.tone === "done" && <DoneCheck />}
              {status.text}
            </p>
          )
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2 md:justify-end">
        {step && step.actor !== "human" && <CopyButton label="Copy prompt" copiedLabel="Copied" getText={() => stepPrompt(guide, step, origin)} size="sm" variant={variant("prompt")} />}
        {step && step.actor !== "agent" && consoleUrl && (
          <ButtonLink href={consoleUrl} size="sm" variant={variant("console")}>
            Open console
          </ButtonLink>
        )}
        {step && (
          <button type="button" className={`btn btn-sm ${variant("done") === "primary" ? "" : "btn-secondary"}`} onClick={() => setStep(nextIndex!, true)}>
            Mark done
          </button>
        )}
        {!step && (wait.kind === "overdue" || wait.kind === "unknown" || (wait.kind === "partly" && wait.past)) && (
          <CopyButton
            label={wait.kind === "unknown" ? "Copy email asking for a date" : `Copy email to ${provider}`}
            getText={() => providerEmail(guide, wait.submitted).text}
            size="sm"
            variant={primary ? "primary" : "secondary"}
          />
        )}
        {!step && waiting && (
          <button type="button" className="btn btn-text t-small" onClick={() => setApproval(true)}>
            Mark approved
          </button>
        )}
      </div>
    </li>
  );
}

/** One app in "Each app": closed, its progress and wait status; open, the guide's checklist. */
export function AppAccordion({ icon, guideHref, defaultOpen, onRemove }: { icon: string | null; guideHref: string; defaultOpen: boolean; onRemove: () => void }) {
  const { guide } = useGuide();
  const done = useDoneCount();
  const status = useWaitStatus();
  const total = guide.steps.length;

  return (
    <details className="acc panel group overflow-hidden" open={defaultOpen}>
      <summary className="flex min-h-14 flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 hover:bg-sunken/50 sm:px-5">
        <span className="flex w-full min-w-0 items-center gap-3 sm:w-auto sm:flex-1">
          <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" className="chev muted flex-none">
            <path d="M4.5 2.5 8 6l-3.5 3.5" stroke="currentColor" strokeWidth="1.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <AppIcon name={guide.name} path={icon} size={24} />
          <span className="t-row truncate">{guide.name}</span>
          <span className="t-small muted tnum flex-none">
            {done} of {total} done
          </span>
        </span>
        <span className={`t-small flex items-center gap-1.5 pl-[60px] sm:pl-0 ${TONE[status.tone]}`}>
          {status.tone === "done" && <DoneCheck />}
          {status.text}
        </span>
        <span aria-hidden="true" className="hidden h-1 w-24 flex-none overflow-hidden rounded-full bg-sunken sm:block">
          <span className="block h-full rounded-full bg-done transition-[width] duration-200" style={{ width: `${(done / total) * 100}%` }} />
        </span>
      </summary>
      <div className="border-t border-line bg-page/60 p-3 sm:p-4">
        <Checklist numbers={NO_CITATIONS} />
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 px-1">
          <Link href={guideHref} className="link t-small font-semibold">
            Open the full {guide.name} guide
          </Link>
          <button type="button" className="btn btn-text t-small !text-muted hover:!text-stop" onClick={onRemove}>
            Remove from plan
          </button>
        </div>
      </div>
    </details>
  );
}
