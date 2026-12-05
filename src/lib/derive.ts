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

export function feeLine(cost: Guide["cost"]): string {
  const note = firstSentence(cost.note);
  return note ? `${FEE_WORDS[cost.level]}. ${note}` : FEE_WORDS[cost.level];
}

/* ---------- D4. Submit step ---------- */

const SUBMIT_WORDS = /\b(submit|apply|send|request)\b/i;
const GATE_WORDS = /review|approv|verif|publish|partner|certif|go.live/i;

/**
 * Index of the step that starts the provider's clock, or null. Only apps with
 * a wait (bounded past one day, or unknown) have one.
 */
export function submitStepIndex(guide: Pick<Guide, "steps" | "production">): number | null {
  if (!hasWait(guide.production.days)) return null;
  const { steps } = guide;
  for (let index = steps.length - 1; index >= 0; index--) {
    if (SUBMIT_WORDS.test(steps[index].title)) return index;
  }
  for (let index = steps.length - 1; index >= 0; index--) {
    if (steps[index].actor !== "agent" && GATE_WORDS.test(steps[index].title)) return index;
  }
  return null;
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

type PlanGuide = Pick<Guide, "slug" | "name" | "provider" | "production" | "steps" | "composio">;

export type PlanMath<G extends PlanGuide = PlanGuide> = {
  /** Start order: unknown waits first, then bounded by longest wait, then same-day. */
  order: G[];
  bounded: G[];
  unknown: G[];
  sameDay: G[];
  /** max(days.min) to max(days.max) over bounded apps that wait longer than a day. Null when none do. */
  range: Range | null;
  /** The app with the largest days.max, when it waits longer than a day. */
  setsDate: G | null;
  counts: ActorCounts;
};

export function planMath<G extends PlanGuide>(guides: G[]): PlanMath<G> {
  const bounded = guides.filter((guide) => guide.production.days !== null);
  const unknown = guides.filter((guide) => guide.production.days === null);
  const waiting = bounded.filter((guide) => guide.production.days!.max > 1).sort((a, b) => b.production.days!.max - a.production.days!.max);
  const sameDay = bounded.filter((guide) => guide.production.days!.max <= 1);
  const range = waiting.length
    ? { min: Math.max(...waiting.map((guide) => guide.production.days!.min)), max: Math.max(...waiting.map((guide) => guide.production.days!.max)) }
    : null;
  return {
    order: [...unknown, ...waiting, ...sameDay],
    bounded,
    unknown,
    sameDay,
    range,
    setsDate: waiting[0] ?? null,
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

/* ---------- Wait status (the four wait-row states) ---------- */

export type WaitStatus =
  | { kind: "not-submitted" }
  | { kind: "waiting"; day: number; submitted: string; earliest: string; latest: string }
  | { kind: "overdue"; day: number; submitted: string; overBy: number; latest: string }
  | { kind: "unknown"; day: number; submitted: string };

/**
 * Where a submitted app stands. `submittedDay` counts days from the plan start
 * to the day the submit step was checked.
 */
export function waitStatus(days: Range | null, start: string | null, submittedDay: number | null, today: string): WaitStatus {
  if (start === null || submittedDay === null) return { kind: "not-submitted" };
  const submitted = addDays(start, submittedDay);
  const day = Math.max(0, daysBetween(submitted, today));
  if (!days) return { kind: "unknown", day, submitted };
  const { earliest, latest } = waitDates(submitted, days);
  if (day > days.max) return { kind: "overdue", day, submitted, overBy: day - days.max, latest };
  return { kind: "waiting", day, submitted, earliest, latest };
}

/* ---------- Sentences ---------- */

const lowerFirst = (text: string) => (text ? text[0].toLowerCase() + text.slice(1) : text);
const stripPeriod = (text: string) => text.trim().replace(/[.\s]+$/, "");

/** "Gmail", "Gmail and Slack", "Gmail, Slack and HubSpot" */
export function joinNames(names: string[]): string {
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

const DURATION_LABEL = /^(about|around|roughly|up to|under|less than|same|an? |\d)/i;
const PREREQUISITE_LABEL = /\b(first|required|requires|until|must)\b/i;

/** "10 to 30 minutes", "1 to 2 hours", for prose. */
function minutesInWords(range: Range): string {
  return formatMinutes(range).replace(/\bmin\b/, "minutes").replace(/\bhr\b/, (match) => (range.max <= 60 ? "hour" : `${match}s`)).replace(/\bhrs\b/, "hours");
}

/** The first sentence of the verdict: what the developer's own setup takes. */
export function yourPartSentence(devReady: Pick<Guide["devReady"], "label" | "minutes">): string {
  const label = stripPeriod(devReady.label);
  if (DURATION_LABEL.test(label)) return `Your part takes ${lowerFirst(label)}.`;
  // A label such as "Tenant provisioning comes first" names a prerequisite; one such as "Internal test install" names what the minutes cover.
  if (PREREQUISITE_LABEL.test(label)) return `${label}. After that, your part takes ${minutesInWords(devReady.minutes)}.`;
  return `Your part takes ${minutesInWords(devReady.minutes)} (${lowerFirst(label)}).`;
}

/** The verdict sentence on a guide page (spec 3.2). */
export function verdictSentence(guide: Pick<Guide, "devReady" | "provider" | "production">): string {
  const yourPart = yourPartSentence(guide.devReady);
  const days = guide.production.days;
  if (!days) return `${yourPart} ${guide.provider} publishes no timeline for the approval that follows.`;
  if (days.max <= 1) return `${yourPart} There is no review, so any user can connect the same day.`;
  return `${yourPart} Then ${guide.provider} takes ${formatDays(days).toLowerCase()}.`;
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

/** The one-line summary under the home preview chart. */
export function previewSummary(guides: PlanGuide[]): string {
  if (!guides.length) return "";
  const math = planMath(guides);
  if (math.unknown.length) return `${math.unknown[0].provider} publishes no timeline. Apply today and ask for a date.`;
  if (math.setsDate) return `${math.setsDate.name} sets the date. Start it first.`;
  return "No reviews. Your users can connect the day you finish setup.";
}

/** Plan page summary sentence one. */
export function planSentenceOne(guides: PlanGuide[]): string {
  const math = planMath(guides);
  if (!math.range && !math.unknown.length) return "None of these apps has a review. Your users can connect the day you finish setup.";
  if (!math.unknown.length) {
    const lead = guides.length === 1 ? "Your own OAuth app can be live in" : "Your own OAuth apps can all be live in";
    return `${lead} ${formatDays(math.range).toLowerCase()}. ${math.setsDate!.name} sets the date, so start it first.`;
  }
  const unknownNames = joinNames(math.unknown.map((guide) => guide.provider));
  const verb = math.unknown.length === 1 ? "publishes" : "publish";
  const tail = `${unknownNames} ${verb} no timeline, so apply today and ask for a date.`;
  if (!math.range) return tail[0].toUpperCase() + tail.slice(1);
  const waiting = math.order.filter((guide) => guide.production.days && guide.production.days.max > 1);
  return `${joinNames(waiting.map((guide) => guide.name))} can be live in ${formatDays(math.range).toLowerCase()}. ${tail}`;
}

const COUNT_WORDS = ["", "one", "both", "all three", "all four", "all five", "all six", "all seven", "all eight", "all nine", "all ten"];

/** Plan page summary sentence two, or null when no picked app has a Composio app. */
export function planSentenceTwo(guides: PlanGuide[]): string | null {
  const managed = planMath(guides).order.filter((guide) => guide.composio.managedOAuth === true);
  if (!managed.length) return null;
  const all = managed.length === guides.length && guides.length > 1;
  const names = all ? COUNT_WORDS[guides.length] ?? `all ${guides.length}` : joinNames(managed.map((guide) => guide.name));
  const apps = managed.length === 1 ? "app" : "apps";
  return `Your users can connect today through Composio's ${apps} for ${names}, with Composio's name on the consent screen.`;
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
    ...guide.openQuestions,
    ...extraQuestions,
  ];
  const lines = [
    `Hello ${guide.provider} team,`,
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
