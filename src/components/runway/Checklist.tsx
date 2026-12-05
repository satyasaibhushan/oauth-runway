"use client";

import { Fragment } from "react";
import { KIT, isGranted, kitKinds, providerShort, waits } from "@/lib/derive";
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
function RequirementsRow({ title, numbers, items }: { title: string; numbers: Map<string, number>; items: Array<{ requirement: Guide["requirements"][number]; index: number }> }) {
  const { guide, plan, setKit } = useGuide();
  return (
    <li className="bg-sunken/60 px-4 py-4 sm:px-5">
      <p className="t-row m-0 pl-8 sm:pl-14">{title}</p>
      <ul className="m-0 mt-2 grid list-none gap-2 p-0 pl-8 sm:pl-14">
        {items.map(({ requirement, index }) => {
          const bits = kitKinds(requirement.label).reduce((mask, kind) => mask | (1 << KIT.find((entry) => entry.kind === kind)!.bit), 0);
          const checked = bits !== 0 && (plan.state.kit & bits) === bits;
          // The slug keeps ids unique when several apps' checklists share the plan page.
          const id = `req-${guide.slug}-${index}`;
          return (
            <li key={index} className="flex items-start gap-3">
              {bits ? (
                <input id={id} type="checkbox" className="check mt-0.5" checked={checked} onChange={(event) => setKit(bits, event.target.checked)} />
              ) : (
                <span aria-hidden="true" className="grid h-5 w-5 flex-none place-items-center">
                  <span className="h-1.5 w-1.5 rounded-full bg-muted" />
                </span>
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

/** Approvals and agreements nobody can have ready: the provider grants them. Listed under the wait. */
function GrantedRow({ numbers, items }: { numbers: Map<string, number>; items: Array<{ requirement: Guide["requirements"][number]; index: number }> }) {
  const { guide } = useGuide();
  return (
    <li className="px-4 py-3.5 sm:px-5">
      <p className="t-small m-0 pl-8 font-semibold sm:pl-14">What {providerShort(guide)} has to grant</p>
      <ul className="m-0 mt-1.5 grid list-none gap-1.5 p-0 pl-8 sm:pl-14">
        {items.map(({ requirement, index }) => (
          <li key={index} className="t-small flex items-baseline gap-2">
            <span aria-hidden="true" className="h-1.5 w-1.5 flex-none translate-y-[-2px] rounded-full bg-wait" />
            <span className="min-w-0">
              {requirement.label}
              <Citation ids={requirement.evidence.sourceIds} numbers={numbers} />
              <span className="muted block">{neededFor(requirement.when)}</span>
            </span>
          </li>
        ))}
      </ul>
    </li>
  );
}

/**
 * The guide as a checklist: one row per step, the requirements just before
 * the submit step, and the wait row just after it.
 */
export function Checklist({ numbers }: { numbers: Map<string, number> }) {
  const { guide, submitIndex, known } = useGuide();
  const waiting = waits(known);
  const last = guide.steps.length - 1;
  const all = guide.requirements.map((requirement, index) => ({ requirement, index }));
  const granted = waiting ? all.filter(({ requirement }) => isGranted(requirement.label)) : [];
  const ready = all.filter((entry) => !granted.includes(entry));
  const hasReady = ready.length > 0;

  return (
    <ol className="panel hairlines m-0 list-none overflow-hidden p-0">
      {guide.steps.map((step, index) => (
        <Fragment key={step.id + index}>
          {submitIndex === index && hasReady && <RequirementsRow title="Before you submit, have these ready" numbers={numbers} items={ready} />}
          <StepRow step={step} index={index} numbers={numbers} />
          {submitIndex === index && <WaitRow />}
          {submitIndex === index && granted.length > 0 && <GrantedRow numbers={numbers} items={granted} />}
          {submitIndex === null && index === last && hasReady && <RequirementsRow title="What you need" numbers={numbers} items={ready} />}
          {submitIndex === null && index === last && waiting && <WaitRow counting={false} />}
          {submitIndex === null && index === last && granted.length > 0 && <GrantedRow numbers={numbers} items={granted} />}
        </Fragment>
      ))}
    </ol>
  );
}
