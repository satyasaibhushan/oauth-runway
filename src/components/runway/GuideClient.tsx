"use client";

import { sharePlanHref } from "@/lib/use-plan";

import Link from "next/link";
import { useEffect, useState } from "react";
import { formatDays } from "@/lib/format";
import { guidePrompt, providerShort, shortDate, verdictParts } from "@/lib/derive";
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
      <CopyLinkButton />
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

/** "Copy link with progress", or "Copy link" where the full label would wrap the header. */
function CopyLinkButton() {
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const query = window.matchMedia("(max-width: 479px)");
    const sync = () => setNarrow(query.matches);
    sync();
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);
  return <CopyButton label={narrow ? "Copy link" : "Copy link with progress"} copiedLabel="Link copied" getText={() => sharePlanHref(window.location.href)} variant="secondary" />;
}

/**
 * The verdict, or once the submit step is checked, where the app stands. A
 * shared link in a waiting state opens on its status; the original verdict
 * drops to a muted line under it.
 */
export function GuideVerdict() {
  const { guide, wait, known } = useGuide();
  const { yourPart, wait: waitPart } = verdictParts(guide);
  const provider = providerShort(guide);
  const verdict = (
    <>
      <span className="has-tip" tabIndex={guide.devReady.note ? 0 : undefined}>
        {yourPart}
        {guide.devReady.note && (
          <span className="tip t-small" role="tooltip">
            {guide.devReady.note}
          </span>
        )}
      </span>{" "}
      {waitPart}
    </>
  );

  let status: string | null = null;
  switch (wait.kind) {
    case "scheduled":
      status = `Submission scheduled for ${shortDate(wait.submitted)}.`;
      break;
    case "changes_requested":
      status = `${provider} requested changes on ${shortDate(wait.date)}.`;
      break;
    case "waiting":
      status = `Submitted ${shortDate(wait.submitted)}. Day ${wait.day}. ${provider}'s range is ${formatDays(known.kind === "bounded" ? known.days : null).toLowerCase()}, so expect an answer by ${shortDate(wait.latest, wait.submitted)}.`;
      break;
    case "overdue":
      status = `Submitted ${shortDate(wait.submitted)}. Day ${wait.day}, past ${provider}'s longest estimate by ${wait.overBy} ${wait.overBy === 1 ? "day" : "days"}.`;
      break;
    case "partly":
      status = wait.past
        ? `Submitted ${shortDate(wait.submitted)}. Day ${wait.day}. The published reviews were due by ${shortDate(wait.latest, wait.submitted)}, and ${provider} publishes no total.`
        : `Submitted ${shortDate(wait.submitted)}. Day ${wait.day}. ${provider}'s published reviews end between ${shortDate(wait.earliest, wait.submitted)} and ${shortDate(wait.latest, wait.submitted)}.`;
      break;
    case "unknown":
      status = `Submitted ${shortDate(wait.submitted)}. Day ${wait.day}. ${provider} publishes no timeline, so ask for a date.`;
      break;
    case "approved":
      status = `${provider} approved the app. Submitted ${shortDate(wait.submitted)}.`;
      break;
  }

  if (!status) return <p className="t-verdict m-0 mt-4">{verdict}</p>;
  return (
    <>
      <p className={`t-verdict m-0 mt-4 ${wait.kind === "overdue" ? "text-stop" : ""}`}>{status}</p>
      <p className="muted measure m-0 mt-2">{verdict}</p>
    </>
  );
}

/** Shared-link and reset notices (state rules 3 and 4). */
export function GuideNotices() {
  const { guide, plan, app } = useGuide();
  const carriesProgress = Boolean(plan.state.start || plan.state.kit || app.done || app.submitted !== null);
  const verifySubmission = plan.verifySubmission.includes(guide.slug);
  if (!plan.ready || (!plan.shared && !plan.reset.length && !verifySubmission)) return null;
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
          {carriesProgress ? "This link carries someone's progress. Your own plan is unchanged." : "This is a shared plan. Your own plan is unchanged."}
        </Notice>
      )}
      {verifySubmission && <Notice>Check that the saved submission date is when you actually requested provider review.</Notice>}
      {plan.reset.length > 0 && (
        <Notice
          action={
            <button type="button" className="btn btn-text t-small" onClick={plan.dismissReset}>
              Dismiss
            </button>
          }
        >
          This guide changed after the link was made. Check the saved route and progress for {guide.name}.
        </Notice>
      )}
    </div>
  );
}

/** The fast and slow case chart, with dates and a today marker once the plan has them. */
export function GuideCaseChart() {
  const { guide, active, known, plan, todayDay, submitIndex } = useGuide();
  return (
    <CaseChart
      phases={active.phases.map((phase) => phase.kind === "setup" || (known.kind === "partly" && known.stages?.length === 1 && phase === known.stages[0]) ?
        phase : { ...phase, days: { min: 0, max: 0 } })}
      days={known.kind === "bounded" || known.kind === "same-day" ? known.days : null}
      provider={providerShort(guide)}
      hasSubmitStep={submitIndex !== null}
      startDate={plan.state.start}
      todayDay={todayDay}
    />
  );
}
