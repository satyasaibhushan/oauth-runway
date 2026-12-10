"use client";

import { useState, type ReactNode } from "react";
import { providerEmail, providerShort, shortDate, type KnownWait } from "@/lib/derive";
import { formatDays } from "@/lib/format";
import { CopyButton } from "./Button";
import { useGuide } from "./GuideProvider";
import { WaitBar } from "./WaitBar";

/** "Then you wait: 2 to 7 weeks for the published reviews, plus a step with no published time." */
function expectedWait(known: KnownWait, provider: string): string {
  switch (known.kind) {
    case "bounded":
    case "same-day":
      return `Then you wait: ${formatDays(known.days).toLowerCase()}.`;
    case "partly": {
      const range = formatDays(known.days).toLowerCase();
      return known.open ? `Then you wait: ${range} for the published reviews, plus a step with no published time.` : `Then you wait: ${range} for the published reviews. ${provider} publishes no total.`;
    }
    case "unknown":
      return `Then you wait. ${provider} publishes no timeline.`;
  }
}

/**
 * The row after the submit step. States: not submitted, waiting inside the
 * provider's range, past its longest estimate, waiting on published stages
 * only, no published timeline, and approved. Without a submit step it shows
 * the expected wait and never counts days.
 */
export function WaitRow({ counting = true }: { counting?: boolean }) {
  const { guide, wait, known, setSubmitted, setApproval, plan } = useGuide();
  const [editing, setEditing] = useState(false);
  const provider = providerShort(guide);
  const status = counting ? wait : ({ kind: "not-submitted" } as const);
  const submittedIso = status.kind === "not-submitted" ? null : status.submitted;
  const email = () => providerEmail(guide, submittedIso).text;
  const range = known.kind === "bounded" || known.kind === "partly" ? known.days : null;
  const inputId = `submit-date-${guide.slug}`;

  const changeDate = (
    <button type="button" className="btn btn-text t-small" onClick={() => setEditing((value) => !value)} aria-expanded={editing} aria-controls={editing ? inputId : undefined}>
      Change submit date
    </button>
  );
  const approve = (
    <button type="button" className="btn btn-text t-small" onClick={() => setApproval(true)}>
      Mark approved
    </button>
  );

  /** The bar from the submit date, with today marked. Partly known waits end in the dashed tail. */
  const timeline = (day: number, submitted: string, latest: string) =>
    range && (
      <>
        <div className="relative mt-3 h-6 max-w-[420px] [--gutter:0px]">
          <WaitBar days={range} domain={Math.max(range.max, day) * (known.kind === "partly" ? 1.15 : 1)} today={day} open={known.kind === "partly"} animate={false} />
        </div>
        <div className="t-chart muted flex max-w-[420px] justify-between">
          <span>Submitted {shortDate(submitted)}</span>
          <span>{shortDate(latest, submitted)}</span>
        </div>
      </>
    );

  let headline: string;
  let tone = "";
  let body: ReactNode = null;
  let action: ReactNode = null;

  switch (status.kind) {
    case "scheduled":
      headline = `Submission scheduled for ${shortDate(status.submitted)}.`;
      action = changeDate;
      break;
    case "changes_requested":
      headline = `${provider} requested changes on ${shortDate(status.date)}.`;
      tone = "text-stop";
      body = <p className="t-small muted m-0 mt-0.5">{status.note ?? "Review the provider feedback before submitting again."}</p>;
      break;
    case "not-submitted":
      headline = expectedWait(known, provider);
      body = guide.production.note && <p className="t-small muted measure m-0 mt-1">{guide.production.note}</p>;
      break;
    case "waiting":
      headline =
        status.day === 0
          ? `Submitted today. Earliest ${shortDate(status.earliest, status.submitted)}, latest ${shortDate(status.latest, status.submitted)}.`
          : `Waiting on ${provider}. Day ${status.day}. ${provider}'s range is ${formatDays(range).toLowerCase()}.`;
      body = (
        <>
          {status.day > 0 && (
            <p className="t-small m-0 mt-0.5">
              Earliest {shortDate(status.earliest, status.submitted)}. Latest {shortDate(status.latest, status.submitted)}.
            </p>
          )}
          {timeline(status.day, status.submitted, status.latest)}
        </>
      );
      action = (
        <>
          {approve}
          {changeDate}
        </>
      );
      break;
    case "overdue":
      tone = "text-stop";
      headline = `Past ${provider}'s longest estimate by ${status.overBy} ${status.overBy === 1 ? "day" : "days"}. Ask for an update.`;
      body = <p className="t-small muted m-0 mt-0.5">Submitted {shortDate(status.submitted)}. Day {status.day}.</p>;
      action = (
        <>
          <CopyButton label={`Copy email to ${provider}`} getText={email} variant="secondary" size="sm" />
          {approve}
          {changeDate}
        </>
      );
      break;
    case "partly":
      headline = status.past
        ? `Waiting on ${provider}. Day ${status.day}. The published reviews were due by ${shortDate(status.latest, status.submitted)}.`
        : `Waiting on ${provider}. Day ${status.day}. Published reviews end between ${shortDate(status.earliest, status.submitted)} and ${shortDate(status.latest, status.submitted)}.`;
      body = (
        <>
          <p className="t-small muted m-0 mt-0.5">{known.kind === "partly" && known.open ? "A later step has no published time." : `${provider} publishes no total.`}</p>
          {timeline(status.day, status.submitted, status.latest)}
        </>
      );
      action = (
        <>
          {status.past && <CopyButton label={`Copy email to ${provider}`} getText={email} variant="secondary" size="sm" />}
          {approve}
          {changeDate}
        </>
      );
      break;
    case "unknown":
      headline = `${provider} publishes no timeline. Day ${status.day} since you applied.`;
      body = <p className="t-small muted m-0 mt-0.5">Submitted {shortDate(status.submitted)}.</p>;
      action = (
        <>
          <CopyButton label="Copy email asking for a date" getText={email} variant="secondary" size="sm" />
          {approve}
          {changeDate}
        </>
      );
      break;
    case "approved":
      tone = "text-done";
      headline = `Approved by ${provider}.`;
      body = <p className="t-small muted m-0 mt-0.5">Submitted {shortDate(status.submitted)}. You marked it approved.</p>;
      action = (
        <button type="button" className="btn btn-text t-small" onClick={() => setApproval(false)}>
          Undo approval
        </button>
      );
      break;
  }

  return (
    <li className={`wait-row px-4 py-3.5 sm:px-5 ${status.kind === "approved" ? "wait-row-done" : ""}`} aria-live="polite">
      <div className="pl-8 sm:pl-14">
        <p className={`t-row m-0 ${tone}`}>{headline}</p>
        {body}
        {action && <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2">{action}</div>}
        {editing && submittedIso && (
          <form
            className="mt-2 flex flex-wrap items-center gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              const value = new FormData(event.currentTarget).get("submitted");
              if (typeof value === "string" && value) setSubmitted(value);
              setEditing(false);
            }}
          >
            <label className="t-small" htmlFor={inputId}>
              Submitted on
            </label>
            <input id={inputId} name="submitted" type="date" defaultValue={submittedIso} max={plan.today ?? undefined} className="field h-8 min-h-0 w-auto px-2 text-[13px]" />
            <button type="submit" className="btn btn-secondary btn-sm">
              Save
            </button>
          </form>
        )}
      </div>
    </li>
  );
}
