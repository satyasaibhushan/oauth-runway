"use client";

import { useState } from "react";
import { providerEmail, shortDate, waitDates } from "@/lib/derive";
import { formatDays } from "@/lib/format";
import { CopyButton } from "./Button";
import { useGuide } from "./GuideProvider";
import { WaitBar } from "./WaitBar";

/**
 * The row after the submit step. Four states: not submitted, waiting inside
 * the provider's range, past its longest estimate, and no published timeline.
 * Without a submit step it shows the expected wait and never counts days.
 */
export function WaitRow({ counting = true }: { counting?: boolean }) {
  const { guide, wait, setSubmitted, plan } = useGuide();
  const [editing, setEditing] = useState(false);
  const days = guide.production.days;
  const provider = guide.provider;
  const status = counting ? wait : ({ kind: "not-submitted" } as const);
  const submittedIso = status.kind === "not-submitted" ? null : status.submitted;
  const email = () => providerEmail(guide, submittedIso).text;

  let headline: string;
  let body: React.ReactNode = null;
  let action: React.ReactNode = null;

  switch (status.kind) {
    case "not-submitted":
      headline = days ? `Then you wait: ${formatDays(days).toLowerCase()}.` : `Then you wait. ${provider} publishes no timeline.`;
      body = guide.production.note && <p className="t-small muted measure m-0 mt-1">{guide.production.note}</p>;
      break;
    case "waiting": {
      headline = `Waiting on ${provider}. Day ${status.day}.`;
      body = (
        <>
          <p className="t-small m-0 mt-0.5">
            Earliest {shortDate(status.earliest, status.submitted)}. Latest {shortDate(status.latest, status.submitted)}.
          </p>
          <div className="relative mt-3 h-6 max-w-[420px] [--gutter:0px]">
            <WaitBar days={days} domain={Math.max(days!.max, status.day)} today={status.day} animate={false} />
          </div>
          <div className="t-chart muted flex max-w-[420px] justify-between">
            <span>Submitted {shortDate(status.submitted)}</span>
            <span>{shortDate(waitDates(status.submitted, days!).latest, status.submitted)}</span>
          </div>
        </>
      );
      action = (
        <button type="button" className="btn btn-text t-small" onClick={() => setEditing((value) => !value)} aria-expanded={editing}>
          Change submit date
        </button>
      );
      break;
    }
    case "overdue":
      headline = `Past ${provider}'s longest estimate by ${status.overBy} ${status.overBy === 1 ? "day" : "days"}. Ask for an update.`;
      body = <p className="t-small muted m-0 mt-0.5">Submitted {shortDate(status.submitted)}. Day {status.day}.</p>;
      action = (
        <span className="flex flex-wrap gap-2">
          <CopyButton label={`Copy email to ${provider}`} getText={email} variant="secondary" size="sm" />
          <button type="button" className="btn btn-text t-small" onClick={() => setEditing((value) => !value)} aria-expanded={editing}>
            Change submit date
          </button>
        </span>
      );
      break;
    case "unknown":
      headline = `${provider} publishes no timeline. Day ${status.day} since you applied.`;
      body = <p className="t-small muted m-0 mt-0.5">Submitted {shortDate(status.submitted)}.</p>;
      action = (
        <span className="flex flex-wrap gap-2">
          <CopyButton label="Copy email asking for a date" getText={email} variant="secondary" size="sm" />
          <button type="button" className="btn btn-text t-small" onClick={() => setEditing((value) => !value)} aria-expanded={editing}>
            Change submit date
          </button>
        </span>
      );
      break;
  }

  return (
    <li className="wait-row px-4 py-3.5 sm:px-5" aria-live="polite">
      <div className="pl-8 sm:pl-14">
        <p className={`t-row m-0 ${status.kind === "overdue" ? "text-stop" : ""}`}>{headline}</p>
        {body}
        {action && <div className="mt-2">{action}</div>}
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
            <label className="t-small" htmlFor="submit-date">
              Submitted on
            </label>
            <input id="submit-date" name="submitted" type="date" defaultValue={submittedIso} max={plan.today ?? undefined} className="field h-8 min-h-0 w-auto px-2 text-[13px]" />
            <button type="submit" className="btn btn-secondary btn-sm">
              Save
            </button>
          </form>
        )}
      </div>
    </li>
  );
}
