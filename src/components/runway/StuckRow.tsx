"use client";

import { blockerPrompt, providerEmail, resolvePointer } from "@/lib/derive";
import type { Guide } from "@/lib/guide-schema";
import { CopyButton } from "./Button";
import { Citation } from "./Citation";
import { EvidenceMark } from "./EvidenceMark";
import { useGuide } from "./GuideProvider";
import { PromptBlock } from "./PromptBlock";

type Blocker = Guide["blockers"][number];

function Chevron() {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" className="chev muted mt-1.5 flex-none">
      <path d="M4.5 2.5 8 6l-3.5 3.5" stroke="currentColor" strokeWidth="1.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** A blocker as a playbook entry: what happens, then what to do about it. */
export function StuckRow({ blocker, numbers }: { blocker: Blocker; numbers: Map<string, number> }) {
  const { guide, origin, wait } = useGuide();
  const fix = blocker.whatToDo?.trim() || null;
  const source = fix ? resolvePointer(guide, blocker.whatToDoFrom) : null;
  const submitted = wait.kind === "not-submitted" ? null : wait.submitted;

  return (
    <details className="acc group">
      <summary className="flex items-start gap-3 px-4 py-3 hover:bg-sunken/50 sm:px-5">
        <Chevron />
        <span className="t-row min-w-0 flex-1">{blocker.title}</span>
        {!fix && <span className="t-small muted hidden flex-none sm:inline">Ask {guide.provider}</span>}
      </summary>
      <div className="grid gap-4 pb-4 pl-[40px] pr-4 sm:pl-[44px] sm:pr-5">
        <div>
          <p className="t-small m-0 font-semibold">What happens</p>
          <p className="measure m-0 mt-0.5">
            {blocker.detail}
            <Citation ids={blocker.evidence.sourceIds} numbers={numbers} />
          </p>
          {blocker.evidence.status !== "sourced" && (
            <div className="mt-1.5">
              <EvidenceMark status={blocker.evidence.status} note={blocker.evidence.note} />
            </div>
          )}
        </div>
        <div>
          <p className="t-small m-0 font-semibold">What to do</p>
          {fix ? (
            <>
              <p className="measure m-0 mt-0.5">
                {fix}
                {source && <Citation ids={source.evidence.sourceIds} numbers={numbers} />}
              </p>
              {source && (source.evidence.status === "inferred" || source.evidence.status === "uncertain") && (
                <div className="mt-1.5">
                  <EvidenceMark status="inferred" note={source.evidence.note} />
                </div>
              )}
              {source && <p className="t-small muted m-0 mt-1">From this guide: {source.title}</p>}
            </>
          ) : (
            <p className="measure m-0 mt-0.5">Nothing in the docs we read gets around this. Ask {guide.provider}.</p>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {!fix && (
            <CopyButton
              label={`Copy email to ${guide.provider}`}
              getText={() => providerEmail(guide, submitted, [`How to get past this: ${blocker.title.replace(/\.$/, "")}.`]).text}
              variant="secondary"
              size="sm"
            />
          )}
          <CopyButton label="Copy prompt for your agent" getText={() => blockerPrompt(guide, blocker, origin)} variant="secondary" size="sm" />
        </div>
      </div>
    </details>
  );
}

/** The last row, always present: an email to the provider with this guide's open questions. */
export function SomethingElseRow() {
  const { guide, wait } = useGuide();
  const submitted = wait.kind === "not-submitted" ? null : wait.submitted;
  const email = providerEmail(guide, submitted);
  return (
    <details className="acc">
      <summary className="flex items-start gap-3 px-4 py-3 hover:bg-sunken/50 sm:px-5">
        <Chevron />
        <span className="t-row min-w-0 flex-1">Something else went wrong</span>
      </summary>
      <div className="grid gap-3 pb-4 pl-[40px] pr-4 sm:pl-[44px] sm:pr-5">
        <p className="measure m-0">
          Ask {guide.provider} directly. This draft asks for the current timeline{guide.openQuestions.length ? " and the questions our research could not answer" : ""}.
        </p>
        <PromptBlock text={email.text} label={`Copy email to ${guide.provider}`} title={`Email to ${guide.provider}`} />
      </div>
    </details>
  );
}
