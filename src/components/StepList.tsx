import { EvidenceChip } from "@/components/EvidenceChip";
import { ExternalIcon } from "@/components/icons";
import { ActorBadge } from "@/components/tags";
import type { Guide } from "@/lib/guide-schema";

/** Ordered steps with who does each one and the evidence behind it. */
export function StepList({ steps, sources }: { steps: Guide["steps"]; sources: Guide["sources"] }) {
  return (
    <ol className="m-0 list-none p-0">
      {steps.map((step, index) => (
        <li key={step.id ?? index} className="step arrive">
          <div className="step-num" aria-hidden>
            {index + 1}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <ActorBadge actor={step.actor} />
              {step.duration && <span className="small muted">{step.duration}</span>}
            </div>
            <h3 className="step-title m-0 mt-2">
              <span className="sr-only">Step {index + 1}: </span>
              {step.title}
            </h3>
            <p className="m-0 mt-1 max-w-[70ch]">{step.detail}</p>
            {(step.agentCan || step.humanMust) && (
              <div className="split mt-3">
                {step.agentCan && (
                  <div>
                    <strong>The agent can:</strong> {step.agentCan}
                  </div>
                )}
                {step.humanMust && (
                  <div>
                    <strong>You must:</strong> {step.humanMust}
                  </div>
                )}
              </div>
            )}
            <div className="mt-3 flex flex-wrap items-start gap-x-4 gap-y-2">
              {step.evidence && (
                <div className="min-w-0 flex-1 basis-56">
                  <EvidenceChip evidence={step.evidence} sources={sources} />
                </div>
              )}
              {step.url && (
                <a className="link small print-url inline-flex min-h-[26px] items-center gap-1.5 font-semibold" href={step.url} target="_blank" rel="noreferrer">
                  Open this page
                  <ExternalIcon width={13} height={13} />
                </a>
              )}
            </div>
          </div>
        </li>
      ))}
    </ol>
  );
}
