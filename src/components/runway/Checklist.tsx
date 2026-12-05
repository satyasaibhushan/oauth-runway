"use client";

import { Fragment } from "react";
import { KIT, hasWait, kitKinds } from "@/lib/derive";
import type { Guide } from "@/lib/guide-schema";
import { Citation } from "./Citation";
import { useGuide } from "./GuideProvider";
import { StepRow } from "./StepRow";
import { WaitRow } from "./WaitRow";

function neededFor(when: string): string {
  const text = when.trim().replace(/\.$/, "");
  if (/^always$/i.test(text)) return "Always needed";
  const lowered = /^[A-Z][a-z]/.test(text) ? text[0].toLowerCase() + text.slice(1) : text;
  return `Needed for: ${lowered}`;
}

/** Requirements, with a checkbox for the ones that map to a kit kind shared across apps. */
function RequirementsRow({ title, numbers }: { title: string; numbers: Map<string, number> }) {
  const { guide, plan, setKit } = useGuide();
  return (
    <li className="bg-sunken/60 px-4 py-4 sm:px-5">
      <p className="t-row m-0 pl-8 sm:pl-14">{title}</p>
      <ul className="m-0 mt-2 grid list-none gap-2 p-0 pl-8 sm:pl-14">
        {guide.requirements.map((requirement: Guide["requirements"][number], index) => {
          const bits = kitKinds(requirement.label).reduce((mask, kind) => mask | (1 << KIT.find((entry) => entry.kind === kind)!.bit), 0);
          const checked = bits !== 0 && (plan.state.kit & bits) === bits;
          const id = `req-${index}`;
          return (
            <li key={index} className="flex items-start gap-3">
              {bits ? (
                <input id={id} type="checkbox" className="check mt-0.5" checked={checked} onChange={(event) => setKit(bits, event.target.checked)} />
              ) : (
                <span aria-hidden="true" className="mt-[11px] h-px w-5 flex-none bg-line-strong" />
              )}
              <label htmlFor={bits ? id : undefined} className="min-w-0">
                <span className="t-small font-medium">{requirement.label}</span>
                <Citation ids={requirement.evidence.sourceIds} numbers={numbers} />
                <span className="t-small muted block">{neededFor(requirement.when)}</span>
              </label>
            </li>
          );
        })}
      </ul>
    </li>
  );
}

/**
 * The guide as a checklist: one row per step, the requirements just before
 * the submit step, and the wait row just after it.
 */
export function Checklist({ numbers }: { numbers: Map<string, number> }) {
  const { guide, submitIndex } = useGuide();
  const waits = hasWait(guide.production.days);
  const last = guide.steps.length - 1;
  const hasRequirements = guide.requirements.length > 0;

  return (
    <ol className="panel hairlines m-0 list-none overflow-hidden p-0">
      {guide.steps.map((step, index) => (
        <Fragment key={step.id + index}>
          {submitIndex === index && hasRequirements && <RequirementsRow title="Before you submit, have these ready" numbers={numbers} />}
          <StepRow step={step} index={index} numbers={numbers} />
          {submitIndex === index && <WaitRow />}
          {submitIndex === null && index === last && hasRequirements && <RequirementsRow title="What you need" numbers={numbers} />}
          {submitIndex === null && index === last && waits && <WaitRow counting={false} />}
        </Fragment>
      ))}
    </ol>
  );
}
