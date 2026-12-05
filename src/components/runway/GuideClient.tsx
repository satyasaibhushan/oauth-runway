"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { guidePrompt } from "@/lib/derive";
import { storedPlanHref } from "@/lib/use-plan";
import { CopyButton } from "./Button";
import { CaseChart } from "./CaseChart";
import { useGuide } from "./GuideProvider";
import { Menu } from "./Menu";
import { Notice } from "./Notice";

/** Add to plan, copy link with progress, and the overflow menu. */
export function GuideActions({ markdown }: { markdown: string }) {
  const { guide, origin, app, inPlan, addToPlan, plan } = useGuide();
  const [planHref, setPlanHref] = useState("/plan");
  useEffect(() => setPlanHref(storedPlanHref()), [plan.state]);
  const added = plan.ready && inPlan && !plan.shared;

  return (
    <div className="flex flex-wrap items-center gap-2">
      {added ? (
        <Link href={planHref} className="btn btn-secondary">
          <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true" className="text-done">
            <path d="M3 7.3 5.8 10 11 4" stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          In your plan
        </Link>
      ) : (
        <button type="button" className="btn" onClick={plan.shared ? plan.adopt : addToPlan}>
          Add to plan
        </button>
      )}
      <CopyButton label="Copy link with progress" copiedLabel="Link copied" getText={() => window.location.href} variant="secondary" />
      <Menu
        label="More actions"
        items={[
          { label: "Copy as Markdown", copy: () => markdown },
          { label: "Hand the whole guide to your agent", copy: () => guidePrompt(guide, app.done, origin), copiedLabel: "Prompt copied" },
          { label: "Open JSON", href: `/api/guides/${guide.slug}`, external: true },
        ]}
      />
    </div>
  );
}

/** Shared-link and reset notices (state rules 3 and 4). */
export function GuideNotices() {
  const { guide, plan } = useGuide();
  if (!plan.ready || (!plan.shared && !plan.reset.length)) return null;
  return (
    <div className="mb-6 grid gap-2">
      {plan.shared && (
        <Notice
          tone="info"
          action={
            <button type="button" className="btn btn-secondary btn-sm" onClick={plan.adopt}>
              Use this as my plan
            </button>
          }
        >
          This link carries someone&apos;s progress. Your own plan is unchanged.
        </Notice>
      )}
      {plan.reset.length > 0 && (
        <Notice
          action={
            <button type="button" className="btn btn-text t-small" onClick={plan.dismissReset}>
              Dismiss
            </button>
          }
        >
          This guide changed after the link was made. Progress for {guide.name} was reset.
        </Notice>
      )}
    </div>
  );
}

/** The fast and slow case chart, with dates and a today marker once the plan has them. */
export function GuideCaseChart() {
  const { guide, plan, todayDay } = useGuide();
  return <CaseChart phases={guide.phases} days={guide.production.days} startDate={plan.state.start} todayDay={todayDay} />;
}
