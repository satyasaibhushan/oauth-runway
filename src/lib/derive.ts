import { formatDate, formatDays, formatMinutes } from "@/lib/format";
import type { Difficulty, Guide } from "@/lib/guide-schema";

/**
 * Derived fields the pages need, computed from the guide schema alone.
 * Pure functions, no Node or browser APIs, safe on server and client.
 */

type Range = { min: number; max: number };
type Step = Guide["steps"][number];
type Actor = Step["actor"];

/* ---------- D1. Wait bucket ---------- */

export type WaitBucket = "none" | "same-day" | "two-weeks" | "six-weeks" | "longer";

export function waitBucket(days: Range | null): WaitBucket {
  if (!days) return "none";
  if (days.max <= 1) return "same-day";
  if (days.max <= 14) return "two-weeks";
  if (days.max <= 42) return "six-weeks";
  return "longer";
}

export const WAIT_BUCKET_LABEL: Record<WaitBucket, string> = {
  "same-day": "Same day",
  "two-weeks": "Up to 2 weeks",
  "six-weeks": "2 to 6 weeks",
  longer: "More than 6 weeks",
  none: "No published timeline",
};

/** True when the provider keeps you waiting longer than a day, or will not say how long. */
export function hasWait(days: Range | null): boolean {
  return waitBucket(days) !== "same-day";
}

/* ---------- D1b. Known wait ---------- */

type PhaseLike = Pick<Guide["phases"][number], "kind" | "days"> & { label?: string };
export type WaitInput = { production: Pick<Guide["production"], "days">; phases: PhaseLike[] };

/**
 * What is known about the provider's wait. `bounded` has an end-to-end range
 * in production.days. `partly` has no end-to-end range, but the provider
 * publishes estimates for some stages: `days` sums those stages and is never
 * a total. `open` counts stages with no published time.
 */
export type KnownWait =
  | { kind: "same-day"; days: Range }
  | { kind: "bounded"; days: Range }
  | { kind: "partly"; days: Range; open: number }
  | { kind: "unknown" };

const isStage = (phase: PhaseLike) => phase.kind !== "setup";

export function knownWait(guide: WaitInput): KnownWait {
  const days = guide.production.days;
  if (days) return days.max <= 1 ? { kind: "same-day", days } : { kind: "bounded", days };
  const published = guide.phases.filter((phase) => isStage(phase) && phase.days.max > 0);
  const max = published.reduce((total, phase) => total + phase.days.max, 0);
  if (max <= 0) return { kind: "unknown" };
  const min = published.reduce((total, phase) => total + phase.days.min, 0);
  const open = guide.phases.filter((phase) => isStage(phase) && phase.days.max === 0).length;
  return { kind: "partly", days: { min, max }, open };
}

/** The drawable range: the end-to-end range, or the sum of published stages. Null when nothing is published. */
export function waitRange(wait: KnownWait): Range | null {
  return wait.kind === "unknown" ? null : wait.days;
}

/** True when the provider keeps you waiting past the day you finish, or will not say how long. */
export function waits(wait: KnownWait): boolean {
  return wait.kind !== "same-day";
}

/** "2 to 7 weeks", "2 to 7 weeks, then unpublished", "Same day", "No published timeline". */
export function waitWords(wait: KnownWait): string {
  if (wait.kind === "unknown") return "No published timeline";
  if (wait.kind === "partly") return `${formatDays(wait.days)}, then unpublished`;
  return formatDays(wait.days);
}

/* ---------- Provider names ---------- */

/**
 * The provider as a sentence or button names it: no parent company and no
 * legal suffix. "Salesforce (Slack)" for Slack is "Slack", "Neon
 * (Databricks)" is "Neon", "PandaDoc, Inc." is "PandaDoc".
 */
export function providerShort(guide: Pick<Guide, "provider" | "name">): string {
  let text = guide.provider.trim();
  const paren = /\s*\(([^)]*)\)\s*$/.exec(text);
  if (paren) {
    if (paren[1].toLowerCase().includes(guide.name.toLowerCase())) return guide.name;
    text = text.slice(0, paren.index).trim();
  }
  return text.replace(/,?\s+(Inc\.?|LLC|Ltd\.?|Limited|Corp\.?|Corporation|GmbH)$/i, "").trim() || guide.name;
}

/* ---------- D2. Gate label ---------- */

export const GATE_LABEL: Record<Difficulty, string> = {
  instant: "No review",
  "self-serve": "Forms only",
  reviewed: "Provider review",
  audited: "Review and security audit",
  "partner-gated": "Partner program",
};

/* ---------- D3. Fee words ---------- */

export const FEE_WORDS: Record<Guide["cost"]["level"], string> = {
  free: "No fees",
  $: "Small fee",
  $$: "Hundreds to low thousands",
  $$$: "Thousands or more",
  unknown: "Fees not published",
};

/**
 * The first sentence of a note. A period ends a sentence only when the next
 * word starts with a capital, so "e.g. a lab" and "$3.50" stay intact.
 */
export function firstSentence(text: string): string {
  const trimmed = text.trim();
  const match = /^(.+?[.!?])\s+(?=[A-Z"(])/.exec(trimmed);
  return match ? match[1] : trimmed;
}

const FEE_TOTAL: Record<Guide["cost"]["level"], string | null> = {
  free: null,
  $: "Expect under $100 in total.",
  $$: "Expect hundreds to low thousands a year in total.",
  $$$: "Expect thousands or more a year, or an enterprise contract.",
  unknown: "No reliable price found.",
};

/** The provider's own words first, then the level, so a free review and a paid audit never read as one claim. */
export function feeLine(cost: Guide["cost"]): string {
  const note = firstSentence(cost.note);
  const total = FEE_TOTAL[cost.level];
  if (!note) return total ?? `${FEE_WORDS[cost.level]}.`;
  const lead = /[.!?]$/.test(note) ? note : `${note}.`;
  return total ? `${lead} ${total}` : lead;
}

/* ---------- D4. Submit step ---------- */

const SUBMIT_WORDS = /\b(submit|apply|send|request)\b/i;
const GATE_WORDS = /review|approv|verif|publish|partner|certif|go.live/i;

/**
 * Index of the step that starts the provider's clock, or null. Only apps with
 * a wait (bounded past one day, partly known, or unknown) have one. An
 * authored production.submitStepId wins: null there means no step starts the
 * clock, and an id that names no step is treated the same way. Only when the
 * field is absent does the title match decide.
 */
export function submitStepIndex(guide: Pick<Guide, "steps" | "production"> & { phases?: PhaseLike[] }): number | null {
  if (!waits(knownWait({ production: guide.production, phases: guide.phases ?? [] }))) return null;
  const { steps } = guide;
  const authored = guide.production.submitStepId;
  if (authored !== undefined) {
    if (authored === null) return null;
    const index = steps.findIndex((step) => step.id === authored);
    return index === -1 ? null : index;
  }
  for (let index = steps.length - 1; index >= 0; index--) {
    if (SUBMIT_WORDS.test(steps[index].title)) return index;
  }
  for (let index = steps.length - 1; index >= 0; index--) {
    if (steps[index].actor !== "agent" && GATE_WORDS.test(steps[index].title)) return index;
  }
  return null;
}

/* ---------- D4b. Step durations ---------- */

const ROW_DURATION = /^(about |up to )?\d+(\.\d+)?( to \d+)? ?(min|minutes?|hr|hrs|hours?|days?|weeks?)$/i;

/**
 * Where a step's free-text duration goes. Short durations fit the row; any
 * other text opens with the row as "Time: ...". "Unknown" is never shown, and
 * the submit step shows none, because its number is the provider's wait.
 */
export function stepDuration(duration: string | undefined, isSubmit = false): { row: string | null; detail: string | null } {
  const text = duration?.trim().replace(/\.$/, "") ?? "";
  if (!text || isSubmit || /^unknown\b/i.test(text)) return { row: null, detail: null };
  return ROW_DURATION.test(text) ? { row: spellUnits(text), detail: null } : { row: null, detail: text };
}

/** Guides mix "10 min" and "15 minutes"; rows read the same way everywhere. */
function spellUnits(text: string): string {
  const one = /^(about |up to )?1 ?(min|hr)$/i.test(text);
  return text
    .replace(/(\d) ?min\b/i, one ? "$1 minute" : "$1 minutes")
    .replace(/(\d) ?hrs?\b/i, one ? "$1 hour" : "$1 hours");
}

/* ---------- D5. Kit kinds ---------- */

export type KitKind = "privacy" | "terms" | "domain" | "video" | "branding" | "security" | "reviewer" | "support";

/** Fixed bit order for the `k` bitmask in progress links. Never reorder; append only. */
export const KIT: ReadonlyArray<{ kind: KitKind; bit: number; label: string; test: (label: string) => boolean }> = [
  { kind: "privacy", bit: 0, label: "Privacy policy page", test: (l) => /privacy/i.test(l) },
  {
    kind: "terms",
    bit: 1,
    label: "Terms of service page",
    test: (l) => /terms/i.test(l) && /url|page|privacy|support/i.test(l) && !/accept|agree/i.test(l),
  },
  { kind: "domain", bit: 2, label: "Verified domain", test: (l) => /verif\w* .*domain|domain .*verif|publisher domain/i.test(l) },
  { kind: "video", bit: 3, label: "Demo video", test: (l) => /video|screencast|recording/i.test(l) },
  {
    kind: "branding",
    bit: 4,
    label: "Logo and listing images",
    test: (l) => /\blogo\b|\bicon\b|screenshots|images/i.test(l) && !/permission|approval before/i.test(l),
  },
  {
    kind: "security",
    bit: 5,
    label: "Security review documents",
    test: (l) => /security (assessment|review|questionnaire|documents)|\bcasa\b|soc 2|pen test|\bsast\b/i.test(l),
  },
  { kind: "reviewer", bit: 6, label: "Test access for reviewers", test: (l) => /test (account|credentials|instance|access)|reviewer|sandbox access/i.test(l) },
  {
    kind: "support",
    bit: 7,
    label: "Public support page",
    test: (l) => /support (email|page|link|links|url)|help article|support documentation/i.test(l),
  },
];

const GRANTED = /\b(approval|approved|review|partnership|agreement)\b/i;

/** A requirement nobody can have ready: something the provider grants, and no kit kind. */
export function isGranted(label: string): boolean {
  // "during review" says when you do something, not what the provider grants.
  const subject = label.replace(/\b(during|before|after|throughout|for) (the )?review\b/gi, "");
  return GRANTED.test(subject) && kitKinds(label).length === 0;
}

export function kitKinds(label: string): KitKind[] {
  return KIT.filter((entry) => entry.test(label)).map((entry) => entry.kind);
}

export function kitBit(kind: KitKind): number {
  return KIT.find((entry) => entry.kind === kind)!.bit;
}

export type KitLine = {
  kind: KitKind;
  bit: number;
  label: string;
  needs: Array<{ slug: string; name: string; label: string; when: string }>;
};

/** The union of kit kinds across guides, in bit order, each with the apps and their exact requirement text. */
export function planKit(guides: Array<Pick<Guide, "slug" | "name" | "requirements">>): KitLine[] {
  return KIT.map((entry) => ({
    kind: entry.kind,
    bit: entry.bit,
    label: entry.label,
    needs: guides.flatMap((guide) =>
      guide.requirements
        .filter((requirement) => entry.test(requirement.label))
        .map((requirement) => ({ slug: guide.slug, name: guide.name, label: requirement.label, when: requirement.when })),
    ),
  })).filter((line) => line.needs.length > 0);
}

/* ---------- D7. Composio shortcut ---------- */

export function composioShortcutIndex(guide: Pick<Guide, "shortcuts">): number | null {
  const index = guide.shortcuts.findIndex((shortcut) => /composio/i.test(shortcut.title + shortcut.detail));
  return index === -1 ? null : index;
}

/** Shortcuts with the Composio one first, keeping their original index for citations and pointers. */
export function orderedShortcuts(guide: Pick<Guide, "shortcuts">): Array<{ index: number; shortcut: Guide["shortcuts"][number] }> {
  const first = composioShortcutIndex(guide);
  const all = guide.shortcuts.map((shortcut, index) => ({ index, shortcut }));
  if (first === null) return all;
  return [all[first], ...all.filter((entry) => entry.index !== first)];
}

/* ---------- D8. Attempt step ---------- */

export function attemptStepIndex(guide: Pick<Guide, "steps">): number | null {
  const index = guide.steps.findIndex((step) => step.evidence.status === "tested");
  return index === -1 ? null : index;
}

/* ---------- D9. Plan math ---------- */

export type ActorCounts = { agent: number; both: number; human: number; total: number };

export function actorCounts(guides: Array<Pick<Guide, "steps">>): ActorCounts {
  const counts: ActorCounts = { agent: 0, both: 0, human: 0, total: 0 };
  for (const guide of guides) {
    for (const step of guide.steps) {
      counts[step.actor] += 1;
      counts.total += 1;
    }
  }
  return counts;
}

export type PlanGuide = Pick<Guide, "slug" | "name" | "provider" | "production" | "steps" | "composio"> & { phases: PhaseLike[] };

/** The dated form of a plan: the plan start, today, each app's submit day (days from the start), and which apps are approved. */
export type PlanDates = { start: string | null; today: string; submittedDay: (slug: string) => number | null; approved?: (slug: string) => boolean };

/**
 * One app's dates: the wait starts on the submit date, or today when the app
 * is not submitted. `earliest` and `latest` exist when a range is known
 * (end-to-end, or the sum of published stages).
 */
export type AppDates = { from: string; submitted: boolean; approved: boolean; earliest: string | null; latest: string | null };

export function appDates(wait: KnownWait, start: string | null, submittedDay: number | null, today: string, approved = false): AppDates {
  const submitted = start !== null && submittedDay !== null;
  const from = submitted ? addDays(start, submittedDay) : today;
  const range = waitRange(wait);
  return { from, submitted, approved: submitted && approved, earliest: range ? addDays(from, range.min) : null, latest: range ? addDays(from, range.max) : null };
}

export type PlanMath<G extends PlanGuide = PlanGuide> = {
  /** Start order: no published time first, then partly known, then bounded by latest end, then same day, then approved. */
  order: G[];
  /** Nothing published at all. */
  unknown: G[];
  /** Some stages published, no end-to-end range. */
  partly: G[];
  /** End-to-end range longer than a day, latest end first. */
  waiting: G[];
  sameDay: G[];
  /** Dated form only: submitted and marked approved. Nothing left to wait for, so they sit out the other groups. */
  approved: G[];
  wait: Map<string, KnownWait>;
  /** Dated form only: each app's dates. */
  dates: Map<string, AppDates>;
  /** max(days.min) to max(days.max) over the bounded waits. Null when none wait. */
  range: Range | null;
  /** The bounded app that ends last. Null when no bounded app waits past a day. */
  setsDate: G | null;
  /** "sets the date" when every app is bounded, "latest known date" when another app has no end. */
  setsDateTag: "sets the date" | "latest known date" | null;
  counts: ActorCounts;
};

/**
 * One calculation of where each app ends, shared by the wait chart, the plan
 * sentences, the date tag and the Do next order. In the dated form an app
 * ends at its submit date (or today) plus its range; otherwise at its range.
 */
export function planMath<G extends PlanGuide>(guides: G[], dated?: PlanDates): PlanMath<G> {
  const wait = new Map(guides.map((guide) => [guide.slug, knownWait(guide)] as const));
  const dates = new Map<string, AppDates>();
  if (dated) {
    for (const guide of guides) dates.set(guide.slug, appDates(wait.get(guide.slug)!, dated.start, dated.submittedDay(guide.slug), dated.today, dated.approved?.(guide.slug) ?? false));
  }
  const isApproved = (guide: G) => dates.get(guide.slug)?.approved ?? false;

  // Days from today (dated) or from submitting (stateless) to the end of the range.
  const end = (guide: G, pick: "min" | "max") => {
    const range = waitRange(wait.get(guide.slug)!)!;
    if (!dated) return range[pick];
    const app = dates.get(guide.slug)!;
    return daysBetween(dated.today, pick === "max" ? app.latest! : app.earliest!);
  };
  const byEnd = (a: G, b: G) => end(b, "max") - end(a, "max") || end(b, "min") - end(a, "min");
  const of = (kind: KnownWait["kind"]) => guides.filter((guide) => !isApproved(guide) && wait.get(guide.slug)!.kind === kind);

  const unknown = of("unknown");
  const partly = of("partly").sort(byEnd);
  const waiting = of("bounded").sort(byEnd);
  const sameDay = of("same-day");
  const approved = guides.filter(isApproved);
  const ranges = waiting.map((guide) => waitRange(wait.get(guide.slug)!)!);
  const range = ranges.length ? { min: Math.max(...ranges.map((r) => r.min)), max: Math.max(...ranges.map((r) => r.max)) } : null;
  const setsDate = waiting[0] ?? null;
  return {
    order: [...unknown, ...partly, ...waiting, ...sameDay, ...approved],
    unknown,
    partly,
    waiting,
    sameDay,
    approved,
    wait,
    dates,
    range,
    setsDate,
    setsDateTag: setsDate ? (unknown.length || partly.length ? "latest known date" : "sets the date") : null,
    counts: actorCounts(guides),
  };
}

/* ---------- Dates ---------- */

const DAY_MS = 86_400_000;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function isIsoDate(value: string | null | undefined): value is string {
  if (!value || !ISO_DATE.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function addDays(iso: string, days: number): string {
  return new Date(Date.parse(`${iso}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

export function daysBetween(fromIso: string, toIso: string): number {
  return Math.round((Date.parse(`${toIso}T00:00:00Z`) - Date.parse(`${fromIso}T00:00:00Z`)) / DAY_MS);
}

/** "20 Dec", with the year only when it differs from `relativeTo`'s year. */
export function shortDate(iso: string, relativeTo?: string): string {
  const date = new Date(`${iso}T00:00:00Z`);
  const sameYear = !relativeTo || relativeTo.slice(0, 4) === iso.slice(0, 4);
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short", ...(sameYear ? {} : { year: "numeric" }), timeZone: "UTC" });
}

/** Earliest and latest approval dates for a submit date, or today when not submitted. */
export function waitDates(submittedIso: string, days: Range): { earliest: string; latest: string } {
  return { earliest: addDays(submittedIso, days.min), latest: addDays(submittedIso, days.max) };
}

/* ---------- Wait status ---------- */

export type WaitStatus =
  | { kind: "not-submitted" }
  | { kind: "approved"; submitted: string }
  | { kind: "waiting"; day: number; submitted: string; earliest: string; latest: string }
  | { kind: "overdue"; day: number; submitted: string; overBy: number; latest: string }
  /** Published stages only: `latest` ends the stages, not the wait. `past` once it has gone by. */
  | { kind: "partly"; day: number; submitted: string; earliest: string; latest: string; past: boolean }
  | { kind: "unknown"; day: number; submitted: string };

/**
 * Where a submitted app stands. `submittedDay` counts days from the plan start
 * to the day the submit step was checked. Approval is the developer's word,
 * and it ends the wait whatever the dates say.
 */
export function waitStatus(wait: KnownWait, start: string | null, submittedDay: number | null, today: string, approved = false): WaitStatus {
  if (start === null || submittedDay === null) return { kind: "not-submitted" };
  const submitted = addDays(start, submittedDay);
  if (approved) return { kind: "approved", submitted };
  const day = Math.max(0, daysBetween(submitted, today));
  if (wait.kind === "unknown") return { kind: "unknown", day, submitted };
  const { earliest, latest } = waitDates(submitted, wait.days);
  if (wait.kind === "partly") return { kind: "partly", day, submitted, earliest, latest, past: day > wait.days.max };
  if (day > wait.days.max) return { kind: "overdue", day, submitted, overBy: day - wait.days.max, latest };
  return { kind: "waiting", day, submitted, earliest, latest };
}

/** True while the provider has the app: submitted, not approved. */
export function isWaiting(status: WaitStatus): boolean {
  return status.kind === "waiting" || status.kind === "overdue" || status.kind === "partly" || status.kind === "unknown";
}

/* ---------- Sentences ---------- */

const upperFirst = (text: string) => (text ? text[0].toUpperCase() + text.slice(1) : text);
const stripPeriod = (text: string) => text.trim().replace(/[.\s]+$/, "");
const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

/** "Gmail", "Gmail and Slack", "Gmail, Slack and HubSpot" */
export function joinNames(names: string[]): string {
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

const PREREQUISITE_LABEL = /\b(first|required|requires|until|must)\b/i;

/** "10 to 30 minutes", "1 to 2 hours", "45 minutes to 2 hours", for prose. */
export function minutesInWords(range: Range): string {
  return formatMinutes(range)
    .replace(/\bmin\b/g, "minutes")
    .replace(/\bhr\b/g, (match) => (range.max <= 60 ? "hour" : `${match}s`))
    .replace(/\bhrs\b/g, "hours")
    .replace(/^Up to/, "up to");
}

/**
 * The first sentence of the verdict, built from devReady.minutes. The label
 * only decides the form: "about" when it says so, a prerequisite when it names
 * one, and "once {provider} gives you credentials" when the start is unknown.
 */
export function yourPartSentence(devReady: Pick<Guide["devReady"], "label" | "minutes">, provider = "the provider"): string {
  const label = stripPeriod(devReady.label);
  const about = /^about (\d+(?:\.\d+)?) (minutes?|hours?)\b/i.exec(label);
  const minutes = about ? `about ${about[1]} ${about[2].toLowerCase()}` : minutesInWords(devReady.minutes);
  if (/^unknown\b/i.test(label)) return `Your part takes ${minutes} once ${provider} gives you credentials.`;
  if (!/^(about|around|up to|under|\d)/i.test(label) && PREREQUISITE_LABEL.test(label)) return `${upperFirst(label)}. After that, your part takes ${minutes}.`;
  return `Your part takes ${minutes}.`;
}

/** Org, admin or owner approval makes "any user can connect" untrue for some users. */
const ORG_GATE = /\b(org|orgs|organi[sz]ations?|admins?|administrators?|owners?|tenants?)\b/i;
const APPROVAL = /\bapprov|\bconsent|\brestrict/i;

function partlyTail(wait: Extract<KnownWait, { kind: "partly" }>, provider: string): string {
  if (wait.open === 1) return "One more step has no published time.";
  if (wait.open > 1) return `${upperFirst(plural(wait.open, "more step"))} have no published time.`;
  return `${provider} publishes no total.`;
}

/** The verdict on a guide page, in two parts so the page can put the setup note on the first. */
export function verdictParts(guide: Pick<Guide, "devReady" | "provider" | "name" | "production"> & { phases: PhaseLike[] }): { yourPart: string; wait: string } {
  const provider = providerShort(guide);
  const yourPart = yourPartSentence(guide.devReady, provider);
  const wait = knownWait(guide);
  switch (wait.kind) {
    case "unknown":
      return { yourPart, wait: `${provider} publishes no timeline for the approval that follows.` };
    case "same-day": {
      const gate = guide.production.gate;
      const label = stripPeriod(guide.production.label);
      if (ORG_GATE.test(gate) && APPROVAL.test(gate) && label) return { yourPart, wait: `${upperFirst(label)}.` };
      return { yourPart, wait: "There is no review, so any user can connect the same day." };
    }
    case "bounded":
      return { yourPart, wait: `Then ${provider} takes ${formatDays(wait.days).toLowerCase()}.` };
    case "partly":
      return { yourPart, wait: `Then ${provider}'s published reviews take ${formatDays(wait.days).toLowerCase()}. ${partlyTail(wait, provider)}` };
  }
}

export function verdictSentence(guide: Parameters<typeof verdictParts>[0]): string {
  const { yourPart, wait } = verdictParts(guide);
  return `${yourPart} ${wait}`;
}

/** The page title's wait words: "2 to 7 weeks, plus an unpublished step". */
export function titleWait(guide: WaitInput): string {
  const wait = knownWait(guide);
  if (wait.kind === "unknown") return "no published approval timeline";
  if (wait.kind === "same-day") return "no review wait";
  if (wait.kind === "bounded") return `${formatDays(wait.days).toLowerCase()} to approval`;
  const range = formatDays(wait.days).toLowerCase();
  return wait.open ? `${range}, plus an unpublished step` : `${range} of published reviews, no published total`;
}

/** "8 steps: your agent can do 1 alone and prepare 4 more. 3 need you." */
export function effortSentence(counts: ActorCounts): string {
  const parts: string[] = [];
  if (counts.agent && counts.both) parts.push(`your agent can do ${counts.agent} alone and prepare ${counts.both} more`);
  else if (counts.agent) parts.push(`your agent can do ${counts.agent} alone`);
  else if (counts.both) parts.push(`your agent can prepare ${counts.both}`);
  const lead = `${counts.total} ${counts.total === 1 ? "step" : "steps"}`;
  const tail = counts.human ? ` ${counts.human} ${counts.human === 1 ? "needs" : "need"} you.` : "";
  if (!parts.length) return `${lead}.${tail}`;
  return `${lead}: ${parts[0]}.${tail}`;
}

/** The plan page's version: "21 steps. Your agent can do 4 alone and prepare 10 more. 7 need you." */
export function planEffortSentence(counts: ActorCounts): string {
  const sentence = effortSentence(counts);
  return sentence.replace(/^(\d+ steps?): your/, "$1. Your");
}

/** "has a step with no published time" or "has no published total", by whether a stage is open. */
const partlyClause = (wait: Extract<KnownWait, { kind: "partly" }>) => (wait.open ? "has a step with no published time" : "has no published total");

/** "takes at least 2 to 7 weeks", or "takes up to 12 weeks for its published reviews" when the stages can be instant. */
function partlyTakes(wait: Extract<KnownWait, { kind: "partly" }>): string {
  const range = formatDays(wait.days).toLowerCase();
  return wait.days.min > 0 ? `takes at least ${range}` : `takes ${range} for its published reviews`;
}

/** The one-line summary under the home preview chart. Days after you submit, no dates. */
export function previewSummary(guides: PlanGuide[]): string {
  if (!guides.length) return "";
  const math = planMath(guides);
  if (math.unknown.length) return `${math.unknown[0].name} has no published timeline. Apply today and ask for a date.`;
  if (math.partly.length) {
    const first = math.partly[0];
    const wait = math.wait.get(first.slug) as Extract<KnownWait, { kind: "partly" }>;
    return `${first.name} ${partlyTakes(wait)} and ${partlyClause(wait)}. Start it first.`;
  }
  if (math.setsDate) return `${math.setsDate.name} sets the date. Start it first.`;
  return "No reviews. Your users can connect the day you finish setup.";
}

/** The sentence about apps with no end: unknown first, then partly known. */
function openSentence<G extends PlanGuide>(math: PlanMath<G>): string {
  const open = [...math.unknown, ...math.partly];
  const submitted = (guide: G) => math.dates.get(guide.slug)?.submitted ?? false;
  if (open.length > 1) {
    const names = joinNames(open.map((guide) => guide.name));
    const pending = open.filter((guide) => !submitted(guide));
    // Lead with the action while nothing is submitted yet; once some are in, the ask is the action.
    if (pending.length === open.length) return `Start ${names} today. ${open.length === 2 ? "Neither publishes" : "None of them publishes"} a total review time, so they set your launch date.`;
    const ask = pending.length ? "so apply today and ask each for a date" : "so ask each provider for a date";
    return `${names} have no published total, ${ask}.`;
  }
  const only = open[0];
  const wait = math.wait.get(only.slug)!;
  if (wait.kind === "partly") {
    const dates = math.dates.get(only.slug);
    if (dates?.submitted) return `${only.name}'s published reviews end between ${shortDate(dates.earliest!)} and ${shortDate(dates.latest!, dates.earliest!)}, and it ${partlyClause(wait)}.`;
    return `${only.name} ${partlyTakes(wait)} and ${partlyClause(wait)}, so start it first.`;
  }
  return submitted(only)
    ? `${only.name} has no published timeline, so ask ${providerShort(only)} for a date.`
    : `${only.name} has no published timeline, so apply today and ask for a date.`;
}

/**
 * Plan page summary sentence one. With dates, a plan that has any app
 * submitted speaks in calendar dates; otherwise in durations from today.
 */
export function planSentenceOne(guides: PlanGuide[], dated?: PlanDates): string {
  const math = planMath(guides, dated);
  const open = math.unknown.length + math.partly.length;
  if (!math.waiting.length && !open) {
    if (!math.approved.length) return "None of these apps has a review. Your users can connect the day you finish setup.";
    const names = joinNames(math.approved.map((guide) => guide.name));
    return `${names} ${math.approved.length === 1 ? "is" : "are"} approved, and nothing else waits on a review.`;
  }

  let live: string | null = null;
  if (math.waiting.length) {
    const appDates = math.waiting.map((guide) => math.dates.get(guide.slug)).filter((entry): entry is AppDates => Boolean(entry));
    const useDates = dated !== undefined && appDates.length === math.waiting.length && appDates.some((entry) => entry.submitted);
    const earliest = useDates ? appDates.map((entry) => entry.earliest!).sort().at(-1)! : null;
    const latest = useDates ? appDates.map((entry) => entry.latest!).sort().at(-1)! : null;
    // Dates already behind us read as a promise that broke; say so instead of quoting them.
    if (dated && latest && latest < dated.today) {
      const names = math.waiting.map((guide) => guide.name);
      live =
        names.length === 1
          ? `${names[0]} is past ${providerShort(math.waiting[0])}'s longest estimate, so ask for an update.`
          : `${joinNames(names)} are past their longest estimates, so ask each for an update.`;
      if (!open) return live;
      return `${live} ${openSentence(math)}`;
    }
    const when =
      earliest && latest && dated
        ? earliest <= dated.today
          ? `any day now, and by ${shortDate(latest)}`
          : earliest === latest
            ? `by ${shortDate(latest)}`
            : `between ${shortDate(earliest)} and ${shortDate(latest, earliest)}`
        : `in ${formatDays(math.range).toLowerCase()}`;
    if (open) {
      live = `${joinNames(math.waiting.map((guide) => guide.name))} can be live ${when}.`;
    } else {
      const lead = guides.length === 1 ? "Your own OAuth app can be live" : "Your own OAuth apps can all be live";
      const setter = math.setsDate!;
      const started = math.dates.get(setter.slug)?.submitted ?? false;
      live = `${lead} ${when}. ${setter.name} sets the date${started ? "" : ", so start it first"}.`;
    }
  }
  if (!open) return live!;
  const tail = openSentence(math);
  return live ? `${live} ${tail}` : tail;
}

const COUNT_WORDS = ["", "one", "both", "all three", "all four", "all five", "all six", "all seven", "all eight", "all nine", "all ten"];

/** Plan page summary sentence two, or null when no picked app has a Composio app. */
export function planSentenceTwo(guides: PlanGuide[]): string | null {
  const managed = planMath(guides).order.filter((guide) => guide.composio.managedOAuth === true);
  if (!managed.length) return null;
  const all = managed.length === guides.length && guides.length > 1;
  const names = all ? COUNT_WORDS[guides.length] ?? `all ${guides.length}` : joinNames(managed.map((guide) => guide.name));
  const own = managed.length === 1 ? "your own app clears" : "your own apps clear";
  return `Ship today on Composio's managed OAuth for ${names} while ${own} review. Composio's name appears on the consent screen.`;
}

/* ---------- Actor labels ---------- */

export const ACTOR_LABEL: Record<Actor, string> = {
  agent: "Agent can do this",
  both: "Agent prepares, you finish",
  human: "Only you",
};

export const PHASE_KIND_WORDS: Record<Guide["phases"][number]["kind"], string> = {
  setup: "Your work",
  review: "Provider review",
  audit: "Security audit",
  partner: "Partner approval",
  wait: "Waiting period",
};

/* ---------- D10 to D12. Prompts and the provider email ---------- */

export function guideMarkdownUrl(origin: string, slug: string): string {
  return `${origin.replace(/\/$/, "")}/api/guides/${slug}.md`;
}

export function stepPrompt(guide: Pick<Guide, "name" | "slug">, step: Step, origin: string): string {
  const lines = [`I am setting up an OAuth app for ${guide.name}. Do this step: "${step.title}".`, "", step.detail, ""];
  if (step.agentCan) lines.push(`Your part: ${step.agentCan}`);
  if (step.humanMust) lines.push(`Stop before this, and tell me what to do: ${step.humanMust}`);
  if (step.agentCan || step.humanMust) lines.push("");
  lines.push(`Full guide: ${guideMarkdownUrl(origin, guide.slug)}`);
  return lines.join("\n");
}

/** Step numbers (1-based) set in a done bitmask. */
export function doneSteps(done: number, stepCount: number): number[] {
  const numbers: number[] = [];
  for (let index = 0; index < stepCount; index++) if (done & (1 << index)) numbers.push(index + 1);
  return numbers;
}

const PROMPT_RULES = [
  'Do every step marked "agent". For steps marked "both", prepare everything and stop before the part I must do.',
  'For steps marked "human", stop and tell me exactly what to click.',
  "Never sign in, pay, or accept terms for me.",
];

function guidePromptHead(guide: Pick<Guide, "name" | "slug" | "steps">, done: number, origin: string): string[] {
  const finished = doneSteps(done, guide.steps.length);
  return [
    `Follow this OAuth setup guide for ${guide.name}: ${guideMarkdownUrl(origin, guide.slug)}`,
    `Steps already done: ${finished.length ? finished.join(", ") : "none"}.`,
  ];
}

export function guidePrompt(guide: Pick<Guide, "name" | "slug" | "steps">, done: number, origin: string): string {
  return [...guidePromptHead(guide, done, origin), ...PROMPT_RULES].join("\n");
}

/** One head per app, in the order given (pass start order), then the rules once. */
export function planPrompt(entries: Array<{ guide: Pick<Guide, "name" | "slug" | "steps">; done: number }>, origin: string): string {
  return [...entries.flatMap(({ guide, done }) => guidePromptHead(guide, done, origin)), ...PROMPT_RULES].join("\n");
}

/** A prompt that hands one blocker to an agent. */
export function blockerPrompt(guide: Pick<Guide, "name" | "slug">, blocker: Pick<Guide["blockers"][number], "title" | "detail">, origin: string): string {
  return [
    `I am setting up an OAuth app for ${guide.name} and hit this: "${blocker.title}".`,
    "",
    blocker.detail,
    "",
    "Help me get past it. Never sign in, pay, or accept terms for me.",
    `Full guide: ${guideMarkdownUrl(origin, guide.slug)}`,
  ].join("\n");
}

export type ProviderEmail = { subject: string; body: string; text: string };

export function providerEmail(
  guide: Pick<Guide, "name" | "provider" | "production" | "openQuestions">,
  submittedIso: string | null,
  extraQuestions: string[] = [],
): ProviderEmail {
  const subject = `${guide.name} OAuth app approval: timeline`;
  const questions = [
    "How long this approval takes at the moment.",
    "Whether anything is missing from our submission.",
    // Open questions that are statements ("no official price list exists") would paste as numbered non-questions.
    ...guide.openQuestions.filter((question) => question.trim().endsWith("?")),
    ...extraQuestions,
  ];
  const lines = [
    `Hello ${providerShort(guide)} team,`,
    "",
    `We are building an integration with ${guide.name} and need approval for: ${stripPeriod(guide.production.gate)}.`,
  ];
  if (submittedIso) lines.push(`We submitted on ${formatDate(submittedIso)}.`);
  lines.push("", "Could you tell us:", ...questions.map((question, index) => `${index + 1}. ${question}`), "", "Thank you.");
  const body = lines.join("\n");
  return { subject, body, text: `Subject: ${subject}\n\n${body}` };
}

/* ---------- Evidence counts for the trust line ---------- */

type Evidence = Step["evidence"];

/** Every evidence-bearing item in a guide, with a JSON pointer to it. */
export function evidenceItems(guide: Guide): Array<{ pointer: string; title: string; evidence: Evidence; detail: string }> {
  const items: Array<{ pointer: string; title: string; evidence: Evidence; detail: string }> = [];
  guide.steps.forEach((step, index) => items.push({ pointer: `/steps/${index}`, title: step.title, evidence: step.evidence, detail: step.detail }));
  guide.requirements.forEach((requirement, index) =>
    items.push({ pointer: `/requirements/${index}`, title: requirement.label, evidence: requirement.evidence, detail: requirement.when }),
  );
  for (const key of ["blockers", "nuances", "shortcuts"] as const) {
    guide[key].forEach((item, index) => items.push({ pointer: `/${key}/${index}`, title: item.title, evidence: item.evidence, detail: item.detail }));
  }
  return items;
}

/** Resolve a JSON pointer such as "/shortcuts/1" to the item it names, or null. */
export function resolvePointer(guide: Guide, pointer: string | null | undefined): { title: string; evidence: Evidence } | null {
  if (!pointer) return null;
  const match = /^\/(steps|requirements|blockers|nuances|shortcuts)\/(\d+)$/.exec(pointer);
  if (!match) return null;
  const list = guide[match[1] as "steps" | "requirements" | "blockers" | "nuances" | "shortcuts"] as Array<{ title?: string; label?: string; evidence: Evidence }>;
  const item = list[Number(match[2])];
  if (!item) return null;
  return { title: item.title ?? item.label ?? "", evidence: item.evidence };
}
