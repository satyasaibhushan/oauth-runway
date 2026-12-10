import {
  calendarDay, managedAvailable, managedSetup, remainingCutover, reviewSteps, shipCondition, shortDate, providerShort, submitStepIndex, waitStatus,
  type ActiveGuide, type AppDates, type KnownWait, type WaitStatus,
} from "@/lib/derive";
import { formatDays } from "@/lib/format";
import type { Difficulty } from "@/lib/guide-schema";
import { GATE, type Tone } from "@/lib/home";
import { encodeGuide, planAuth, stepChecked, type PlanApp, type PlanState } from "@/lib/plan-state";

/**
 * What one app's row on /plan says. Pure, so the decision order is testable:
 * the provider's review status comes first and the checklist second, so a
 * waiting, overdue, rejected or approved app keeps that status even with
 * every step ticked.
 */

export type StatusKind = "changes" | "overdue" | "waiting" | "approved" | "scheduled" | "preparing" | "ready" | "done";
export type AppStatus = { kind: StatusKind; label: string; tone: Tone | "plain" };

export type ShipToday = "no-review" | "approved" | "bridge" | "managed";

export type AppView = {
  slug: string;
  name: string;
  provider: string;
  difficulty: Difficulty;
  tone: Tone;
  routeLabel: string | null;
  managed: boolean;
  status: AppStatus;
  /** One sentence: the next concrete thing to do, with its date when there is one. */
  action: string;
  stepsDone: number;
  stepsTotal: number;
  /** Why this app can serve users today, or null when it cannot yet. */
  shipToday: ShipToday | null;
  shipCondition: string | null;
  /** True while a provider review still stands between this app and launch. */
  submitFirst: boolean;
};

export type ViewInput = {
  active: ActiveGuide;
  app: PlanApp;
  wait: KnownWait;
  dates: AppDates | undefined;
  start: string | null;
  today: string;
};

const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

/** Personal check-in date for a review with no published end: three days after the submission, as the calendar export uses. */
export function followUpDate(submitted: string): string | null {
  return calendarDay(submitted, 3);
}

export function appStatus(wait: WaitStatus, stepsDone: number, stepsTotal: number, hasReview: boolean): AppStatus {
  switch (wait.kind) {
    case "changes_requested": return { kind: "changes", label: "Changes requested", tone: "wall" };
    case "overdue": return { kind: "overdue", label: "Overdue", tone: "wall" };
    case "waiting":
    case "partly":
    case "unknown": return { kind: "waiting", label: `Waiting · Day ${wait.day}`, tone: "wait" };
    case "approved": return { kind: "approved", label: "Approved", tone: "instant" };
    case "scheduled": return { kind: "scheduled", label: "Submission scheduled", tone: "unknown" };
    default:
      if (!hasReview && stepsTotal > 0 && stepsDone === stepsTotal) return { kind: "done", label: "Set up", tone: "instant" };
      if (stepsDone === 0) return { kind: "ready", label: "Ready to start", tone: "plain" };
      return { kind: "preparing", label: `Preparing ${stepsDone} of ${stepsTotal}`, tone: "plain" };
  }
}

function waitingAction(wait: WaitStatus, provider: string, today: string): string | null {
  switch (wait.kind) {
    case "changes_requested":
      return `${provider} asked for changes${wait.note ? `: "${wait.note}"` : ""}. Fix them, then resubmit.`;
    case "overdue":
      return `Past ${provider}'s longest published estimate by ${plural(wait.overBy, "day")}. Follow up today.`;
    case "waiting":
      return wait.earliest === wait.latest
        ? `Reply expected by ${shortDate(wait.latest, today)}.`
        : `Reply expected ${shortDate(wait.earliest, today)} to ${shortDate(wait.latest, today)}.`;
    case "partly":
      return wait.past
        ? `The published review stages ended ${shortDate(wait.latest, today)}. Ask ${provider} for an update.`
        : `Published review stages end ${shortDate(wait.earliest, today)} to ${shortDate(wait.latest, today)}. ${provider} publishes no total.`;
    case "unknown": {
      const check = followUpDate(wait.submitted);
      return check && check > today
        ? `${provider} publishes no review time. Check in on ${shortDate(check, today)}.`
        : `${provider} publishes no review time. Ask for a date today.`;
    }
    default:
      return null;
  }
}

export function appView({ active, app, wait, dates, start, today }: ViewInput): AppView {
  const { base } = active;
  const provider = providerShort(base);
  const managed = planAuth(active, app).mode === "managed";
  const difficulty = managed ? "instant" : active.difficulty;
  const status = waitStatus(wait, start, app.submitted, today, app.approved === true, app.review);
  const submit = submitStepIndex(active);
  const hasReview = wait.kind !== "same-day";
  const approved = status.kind === "approved";
  const { prep, cutover } = reviewSteps(active);
  const steps = app.submitted === null ? prep : [...prep, ...cutover];
  const stepsDone = steps.filter(({ index }) => stepChecked(app.done, index)).length;
  const next = steps.find(({ index }) => !stepChecked(app.done, index));
  const setup = managedSetup(active);
  const left = approved ? remainingCutover(active, (index) => stepChecked(app.done, index), app.cutoverDone) : [];
  const live = approved && !left.length;

  let action = waitingAction(status, provider, today);
  if (status.kind === "approved") {
    const date = app.review.status === "approved" ? app.review.date : null;
    action = left.length ? left[0] : "Live. Your users can connect through your own app.";
    if (date && left.length) action = `Approved ${shortDate(date, today)}. ${action}`;
  } else if (status.kind === "scheduled") {
    action = `Submission recorded for ${shortDate(status.submitted, today)}.`;
  } else if (!action) {
    if (next) {
      const then = !hasReview ? " No review after setup."
        : next.index === submit ? ""
        : dates?.earliest && dates.latest && wait.kind === "bounded"
          ? ` Submit today and ${provider} replies ${shortDate(dates.earliest, today)} to ${shortDate(dates.latest, today)}.`
          : wait.kind === "bounded" ? ` Then ${provider} reviews in ${formatDays(wait.days).toLowerCase()}.`
          : ` ${provider} publishes no review time, so start early.`;
      action = `Next: ${next.step.title.replace(/\.$/, "")}.${then}`;
    } else {
      action = hasReview ? `All steps done. Ask ${provider} for a date.` : "Set up. Your users can connect today.";
    }
  }
  if (managed && !live) action = app.submitted === null ? setup.action : `${setup.action} ${action}`;

  const waitsForAccess = active.devReady.start === "unbounded";
  const shipToday: ShipToday | null = live ? "approved"
    : managed ? setup.scopesConfirmed ? "managed" : null
    : !hasReview && !waitsForAccess ? "no-review"
    : !approved && managedAvailable(active) && setup.scopesConfirmed ? "bridge" : null;

  return {
    slug: base.slug,
    name: base.name,
    provider,
    difficulty,
    tone: GATE[difficulty].tone,
    routeLabel: active.route?.label ?? null,
    managed,
    status: live ? { kind: "done", label: "Live", tone: "instant" }
      : approved ? { kind: "approved", label: "Go-live cutover", tone: "instant" }
      : managed && app.submitted === null ? { kind: "ready", label: "Managed setup", tone: "instant" }
      : appStatus(status, stepsDone, steps.length, hasReview),
    action,
    stepsDone,
    stepsTotal: steps.length,
    shipToday,
    shipCondition: shipCondition(active),
    submitFirst: hasReview && !approved,
  };
}

export const SHIP_TODAY_LABEL: Record<ShipToday, string> = {
  "no-review": "No review",
  approved: "Approved",
  managed: "On Composio managed auth",
  bridge: "Managed auth bridge while review runs",
};

/** The guide link for one app on /plan: the displayed plan's progress (`p`, `k`, `s`, `v`) and any demo date, so a shared plan stays shared. */
export function planGuideHref(state: PlanState, slug: string, demoDate: string | null): string {
  const params = encodeGuide(state, slug);
  if (demoDate) params.set("demoDate", demoDate);
  const query = params.toString();
  return `/g/${slug}${query ? `?${query}` : ""}`;
}

/** A requirement's `when`, cut to its first clause so it fits as a tag beside the app name. Null when it always applies. */
export function shortWhen(when: string): string | null {
  let text = when.trim().replace(/\.$/, "");
  if (!text || /^always$/i.test(text)) return null;
  text = text.split(/(?<=[a-z0-9)])[.;] /i)[0];
  if (text.length > 64) text = `${text.slice(0, 61).replace(/\s+\S*$/, "")}…`;
  return text;
}
