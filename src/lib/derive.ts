import { formatDate, formatDays, formatMinutes } from "@/lib/format";
import type { Review } from "@/lib/plan-state";
import type { Difficulty, Guide, RouteOption } from "@/lib/guide-schema";

/**
 * Derived fields the pages need, computed from the guide schema alone.
 * Pure functions, no Node or browser APIs, safe on server and client.
 */

type Range = { min: number; max: number };
type Step = Guide["steps"][number];
type Actor = Step["actor"];

export type ActiveGuide = Pick<Guide, "summary" | "difficulty" | "devReady" | "production" | "cost" | "phases" | "scopes"> & {
  base: Guide;
  route: RouteOption | null;
  routeId: string;
  steps: { index: number; step: Step }[];
  requirements: { index: number; requirement: Guide["requirements"][number] }[];
};

export function resolveRoute(base: Guide, requested?: string): ActiveGuide {
  const routes = base.routes ?? [];
  const route = requested === "default" ? null :
    routes.find((item) => item.id === requested) ?? routes.find((item) => item.default) ?? routes[0] ?? null;
  const included = <T,>(value: T, include?: T[], exclude?: T[]) =>
    (!include || include.includes(value)) && !exclude?.includes(value);
  const production = route?.production ?? base.production;
  const phases = route?.phases ?? base.phases;
  let difficulty = route?.difficulty ?? base.difficulty;
  if (route && !route.difficulty && production.reviewRequired !== undefined) {
    if (!production.reviewRequired) difficulty = difficulty === "instant" ? "instant" : "self-serve";
    else if (phases.some(({ kind }) => kind === "partner")) difficulty = "partner-gated";
    else if (phases.some(({ kind }) => kind === "audit")) difficulty = "audited";
    else difficulty = "reviewed";
  }
  const scopes = new Map(base.scopes.map((scope) => [scope.name, scope]));
  return {
    base,
    route,
    routeId: route?.id ?? "default",
    summary: route?.summary ?? base.summary,
    difficulty,
    devReady: route?.devReady ?? base.devReady,
    production,
    cost: route?.cost ?? base.cost,
    phases,
    steps: base.steps.map((step, index) => ({ index, step }))
      .filter(({ step }) => included(step.id, route?.includeStepIds, route?.excludeStepIds)),
    requirements: base.requirements.map((requirement, index) => ({ index, requirement }))
      .filter(({ index }) => included(index, route?.includeRequirementIndices, route?.excludeRequirementIndices)),
    scopes: route?.scopes ? route.scopes.flatMap((name) => {
      const scope = scopes.get(name);
      return scope ? [scope] : [];
    }) : base.scopes,
  };
}

export function managedAvailable(active: ActiveGuide): boolean {
  return active.base.composio.managedOAuth === true && (!active.route || active.route.managedEligible === true);
}

export function requirementOwner(requirement: Guide["requirements"][number]): NonNullable<Guide["requirements"][number]["owner"]> {
  if (requirement.owner) return requirement.owner;
  const kinds = kitKinds(requirement.label);
  if (kinds.includes("domain")) return "devops";
  if (kinds.includes("privacy") || kinds.includes("terms")) return "legal-pm";
  if (/\b(?:contract|agreement)\b/i.test(requirement.label)) return "founder";
  return "dev";
}

export function actionableRequirement(requirement: Guide["requirements"][number]): boolean {
  return Boolean(requirement.owner) || !isGranted(requirement.label);
}

/** The authored reviewer objections that can happen on this route: the ones tied to no step, or to a step the route keeps. */
export function routeRejectionReasons(active: ActiveGuide): NonNullable<Guide["rejectionReasons"]> {
  return (active.base.rejectionReasons ?? []).filter(({ stepId }) => !stepId || active.steps.some(({ step }) => step.id === stepId));
}

/**
 * Whether a requirement is a rejection trap on this route, and the objection
 * that backs it. A guide that authors rejection reasons marks only the
 * requirements a reason names, so the mark stays rare enough to mean
 * something. A guide with no authored reasons keeps its own risk flag.
 */
export function rejectionTrap(active: ActiveGuide, index: number): { symptom: string | null } | null {
  const requirement = active.base.requirements[index];
  if (!requirement?.highRejectionRisk) return null;
  if (!active.base.rejectionReasons?.length) return { symptom: null };
  const reason = routeRejectionReasons(active).find((item) => item.requirementIndexes?.includes(index));
  return reason ? { symptom: reason.symptom } : null;
}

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

type PhaseLike = Pick<Guide["phases"][number], "kind" | "days" | "timing"> & { label?: string };
export type WaitInput = {
  production: Pick<Guide["production"], "days" | "timing" | "submitStepId" | "reviewRequired">;
  phases: PhaseLike[];
  difficulty?: Difficulty;
  devReady?: Pick<Guide["devReady"], "start">;
};

export type KnownWait =
  | { kind: "same-day"; days: Range }
  | { kind: "bounded"; days: Range }
  | { kind: "partly"; days: Range; open: number; stages?: PhaseLike[] }
  | { kind: "unknown" };

export function knownWait(value: WaitInput): KnownWait {
  const guide = "routes" in value && value.routes ? resolveRoute(value as Guide) : value;
  const { production, phases } = guide;
  const { days, timing, submitStepId, reviewRequired } = production;
  const setupOnly = reviewRequired === false || (reviewRequired === undefined && submitStepId == null &&
    (!guide.difficulty || guide.difficulty === "instant" || guide.difficulty === "self-serve"));
  if (days && days.max <= 1 && setupOnly && (!guide.devReady?.start || guide.devReady.start === "immediate") &&
      (!timing || timing.kind === "provider-estimate")) return { kind: "same-day", days };
  if (days && timing?.kind === "provider-estimate" && timing.sourceIds.length) return { kind: "bounded", days };
  const stages = phases.filter((phase) => phase.kind !== "setup");
  const published = stages.filter(({ timing }) => timing?.kind === "provider-estimate" && timing.sourceIds.length);
  if (!published.length) return { kind: "unknown" };
  return { kind: "partly", days: published[0].days, open: stages.length - published.length, stages: published };
}

/** A cited stage can be drawn on its own. It never drives a deadline. */
export function waitRange(wait: KnownWait): Range | null {
  return wait.kind === "unknown" ? null : wait.days;
}

export function deadlineRange(wait: KnownWait): Range | null {
  return wait.kind === "same-day" || wait.kind === "bounded" ? wait.days : null;
}

/** True when the provider keeps you waiting past the day you finish, or will not say how long. */
export function waits(wait: KnownWait): boolean {
  return wait.kind !== "same-day";
}

/** "2 to 7 weeks", "2 to 7 weeks, then unpublished", "Same day", "No published timeline". */
export function waitWords(wait: KnownWait): string {
  if (wait.kind === "unknown") return "No published timeline";
  if (wait.kind === "partly") {
    const stage = wait.stages?.[0];
    return stage ? `${formatDays(wait.days)} for ${stage.label ?? "a review stage"} from ${stage.timing?.startEvent}. No published total`
      : `${formatDays(wait.days)}, then unpublished`;
  }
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
  instant: "Instant",
  "self-serve": "Self-serve",
  reviewed: "Reviewed",
  audited: "Audited",
  "partner-gated": "Partner",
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

/** Original index of the actual submission step, with a fallback for older guides that omit it. */
export function submitStepIndex(guide: ActiveGuide | (Pick<Guide, "steps" | "production"> & {
  phases?: PhaseLike[];
})): number | null {
  const authored = guide.production.submitStepId;
  if (guide.production.reviewRequired === false || authored === null) return null;
  if ("base" in guide) {
    if (authored !== undefined) return guide.steps.find(({ step }) => step.id === authored)?.index ?? null;
    if (guide.route) return null;
    const index = submitStepIndex({ steps: guide.base.steps, production: guide.production, phases: guide.phases });
    return guide.steps.some((item) => item.index === index) ? index : null;
  }
  const { steps } = guide;
  if (authored !== undefined) {
    const index = steps.findIndex((step) => step.id === authored);
    return index < 0 ? null : index;
  }
  if (!waits(knownWait({ production: guide.production, phases: guide.phases ?? [] }))) return null;
  for (let index = steps.length - 1; index >= 0; index--) {
    if (SUBMIT_WORDS.test(steps[index].title)) return index;
  }
  for (let index = steps.length - 1; index >= 0; index--) {
    if (steps[index].actor !== "agent" && GATE_WORDS.test(steps[index].title)) return index;
  }
  return null;
}

export function reviewSteps(active: ActiveGuide) {
  const submitted = submitStepIndex(active);
  const prep = active.steps.filter(({ index, step }) =>
    !step.lifecycle && (submitted === null || index <= submitted));
  const cutover = active.steps.filter(({ index, step }) =>
    step.lifecycle === "cutover" || (!step.lifecycle && submitted !== null && index > submitted));
  const renewal = active.steps.filter(({ step }) => step.lifecycle === "renewal");
  return { prep, cutover, renewal };
}

export const CUTOVER_IDS = ["switch", "production", "credentials", "connect"] as const;
export type CutoverId = typeof CUTOVER_IDS[number];

export function cutoverChecks(active: ActiveGuide): { id: CutoverId; label: string }[] {
  return [
    ...(managedAvailable(active) ? [{ id: "switch" as const, label: "Switch the Composio auth config to your verified OAuth client." }] : []),
    { id: "production", label: active.base.provider.startsWith("Google")
      ? "Set the consent screen to In production in Google Auth Platform."
      : `Enable the approved app for production in the ${providerShort(active.base)} developer console.` },
    { id: "credentials", label: "Configure your verified production client ID and store its secret in your production secret store." },
    { id: "connect", label: "Connect an eligible external account and run the first production connection test." },
  ];
}

export function remainingCutover(active: ActiveGuide, stepDone: (index: number) => boolean, completed: readonly CutoverId[] = []): string[] {
  const steps = reviewSteps(active).cutover.filter(({ index }) => !stepDone(index)).map(({ step }) => step.title);
  return [...steps, ...cutoverChecks(active).filter(({ id }) => !completed.includes(id)).map(({ label }) => label)];
}

export function managedSetup(active: ActiveGuide) {
  const documented = active.base.composio.managedScopes;
  const scopesConfirmed = Boolean(active.route?.scopes?.length &&
    active.route.scopes.every((scope) => documented?.includes(scope)));
  return {
    scopesConfirmed,
    action: scopesConfirmed ? "Connect your first user through Composio."
      : "Confirm the scopes and account types on Composio’s consent screen with a test account.",
  };
}

export function shipCondition(active: ActiveGuide): string | null {
  return active.base.slug === "spotify" && active.routeId === "dev-mode"
    ? "Only allowlisted test users can connect. Keep Spotify content out of AI models."
    : null;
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
export function planKit(guides: Array<ActiveGuide | Pick<Guide, "slug" | "name" | "requirements">>): KitLine[] {
  return KIT.map((entry) => ({
    kind: entry.kind,
    bit: entry.bit,
    label: entry.label,
    needs: guides.flatMap((guide) => {
      const { slug, name } = "base" in guide ? guide.base : guide;
      const requirements = "base" in guide ? guide.requirements.map(({ requirement }) => requirement) : guide.requirements;
      return requirements.filter((requirement) => entry.test(requirement.label))
        .map(({ label, when }) => ({ slug, name, label, when }));
    }),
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

export type PlanGuide = Pick<Guide, "slug" | "name" | "provider" | "production" | "steps" | "composio"> & { phases: PhaseLike[]; wait?: KnownWait };

export type PlanDates = {
  start: string | null;
  today: string;
  submittedDay: (slug: string) => number | null;
  review?: (slug: string) => Review | undefined;
  approved?: (slug: string) => boolean;
  active?: (slug: string) => ActiveGuide | undefined;
  canShipToday?: (slug: string) => boolean;
  isLive?: (slug: string) => boolean;
};

export type AppDates = {
  from: string;
  submitted: boolean;
  approved: boolean;
  earliest: string | null;
  latest: string | null;
  approvedDate: string | null;
  status: "unsubmitted" | "scheduled" | "waiting" | "overdue" | "changes_requested" | "approved";
};

export function appDates(wait: KnownWait, start: string | null, submittedDay: number | null, today: string, approved = false, review?: Review): AppDates {
  const date = isIsoDate(start) && submittedDay !== null ? calendarDay(start, submittedDay) : null;
  const submitted = date !== null;
  const from = date ?? today;
  const started = submitted && from <= today;
  const decision = started && (review?.status === "approved" ? review.date === null || review.date <= today : !review && approved);
  const changes = started && review?.status === "changes_requested" && review.date <= today;
  const range = changes || decision ? null : deadlineRange(wait);
  const approvedDate = decision && review?.status === "approved" ? review.date : null;
  const earliest = range ? calendarDay(from, Math.ceil(range.min)) : approvedDate;
  const latest = range ? calendarDay(from, Math.ceil(range.max)) : approvedDate;
  const status = decision ? "approved" : changes ? "changes_requested" : !submitted ? "unsubmitted"
    : from > today ? "scheduled" : latest && latest < today ? "overdue" : "waiting";
  return { from, submitted, approved: decision, approvedDate, earliest, latest, status };
}

export type PlanMath<G extends PlanGuide = PlanGuide> = {
  order: G[];
  unknown: G[];
  partly: G[];
  waiting: G[];
  sameDay: G[];
  approved: G[];
  unresolved: G[];
  wait: Map<string, KnownWait>;
  dates: Map<string, AppDates>;
  range: Range | null;
  forecast: { earliest: string; latest: string } | null;
  setsDate: G | null;
  setsDateTag: "sets the date" | "latest known estimate" | null;
  counts: ActorCounts;
};

export function planMath<G extends PlanGuide>(guides: G[], dated?: PlanDates): PlanMath<G> {
  const active = new Map(guides.map((guide) => [guide.slug, dated?.active?.(guide.slug) ??
    ("routes" in guide && guide.routes ? resolveRoute(guide as unknown as Guide) : undefined)] as const));
  const wait = new Map(guides.map((guide) => {
    const path = active.get(guide.slug);
    return [guide.slug, path ? knownWait(path) : guide.wait ?? knownWait(guide)] as const;
  }));
  const dates = new Map<string, AppDates>();
  if (dated) {
    for (const guide of guides) {
      const path = active.get(guide.slug);
      const offset = path && (path.production.reviewRequired === false || (path.route && submitStepIndex(path) === null))
        ? null : dated.submittedDay(guide.slug);
      dates.set(guide.slug, appDates(wait.get(guide.slug)!, dated.start, offset,
        dated.today, dated.approved?.(guide.slug), dated.review?.(guide.slug)));
    }
  }
  const status = (guide: G) => dates.get(guide.slug)?.status ?? "unsubmitted";
  const isApproved = (guide: G) => status(guide) === "approved";
  const end = (guide: G, pick: "min" | "max") => {
    const app = dates.get(guide.slug);
    const date = pick === "max" ? app?.latest : app?.earliest;
    if (dated && date) return daysBetween(dated.today, date);
    return waitRange(wait.get(guide.slug)!)?.[pick] ?? 0;
  };
  const index = new Map(guides.map((guide, index) => [guide, index]));
  const byEnd = (a: G, b: G) => end(b, "max") - end(a, "max") || end(b, "min") - end(a, "min") || index.get(a)! - index.get(b)!;
  const of = (kind: KnownWait["kind"]) => guides.filter((guide) => !isApproved(guide) && wait.get(guide.slug)!.kind === kind);
  const unknown = of("unknown");
  const partly = of("partly");
  const waiting = of("bounded").sort(byEnd);
  const sameDay = of("same-day");
  const approved = guides.filter(isApproved);
  const comparable = (guide: G) => {
    const date = dates.get(guide.slug);
    const path = active.get(guide.slug);
    if (!date?.submitted && path?.devReady.start && path.devReady.start !== "immediate") return false;
    return deadlineRange(wait.get(guide.slug)!) !== null && status(guide) !== "changes_requested" &&
      status(guide) !== "overdue" && (!dated || Boolean(date?.earliest && date.latest));
  };
  const unresolved = guides.filter((guide) => !isApproved(guide) && !comparable(guide));
  const candidates = [...waiting, ...sameDay].filter(comparable).sort(byEnd);
  const forecast = dated && candidates.length ? {
    earliest: candidates.map((guide) => dates.get(guide.slug)!.earliest!).sort().at(-1)!,
    latest: candidates.map((guide) => dates.get(guide.slug)!.latest!).sort().at(-1)!,
  } : null;
  const ranges = candidates.filter((guide) => wait.get(guide.slug)?.kind === "bounded")
    .map((guide) => deadlineRange(wait.get(guide.slug)!)!);
  const range = ranges.length ? { min: Math.max(...ranges.map((r) => r.min)), max: Math.max(...ranges.map((r) => r.max)) } : null;
  const setsDate = candidates.some((guide) => wait.get(guide.slug)?.kind === "bounded") ? candidates[0] : null;
  const priority = (guide: G) => {
    switch (status(guide)) {
      case "changes_requested": return 0;
      case "overdue": return 1;
      case "unsubmitted": return unresolved.includes(guide) ? 2 : sameDay.includes(guide) ? 4 : 3;
      case "approved": return 6;
      default: return 5;
    }
  };
  const order = [...guides].sort((a, b) => priority(a) - priority(b) ||
    ([1, 3, 5].includes(priority(a)) ? byEnd(a, b) : 0) || index.get(a)! - index.get(b)!);
  return {
    order, unknown, partly, waiting, sameDay, approved, unresolved, wait, dates, range, forecast, setsDate,
    setsDateTag: setsDate ? (unresolved.length ? "latest known estimate" : "sets the date") : null,
    counts: actorCounts(guides.map((guide) => ({ steps: active.get(guide.slug)?.steps.map(({ step }) => step) ?? guide.steps }))),
  };
}

/* ---------- Dates ---------- */

const DAY_MS = 86_400_000;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function isIsoDate(value: string | null | undefined): value is string {
  if (!value || !ISO_DATE.test(value) || value.startsWith("0000-")) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function addDays(iso: string, days: number): string {
  return new Date(Date.parse(`${iso}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

export function calendarDay(iso: string, days: number): string | null {
  if (!isIsoDate(iso) || !Number.isInteger(days)) return null;
  const stamp = Date.parse(`${iso}T00:00:00Z`) + days * DAY_MS;
  if (stamp < Date.parse("0001-01-01") || stamp > Date.parse("9999-12-31")) return null;
  return new Date(stamp).toISOString().slice(0, 10);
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
  return { earliest: addDays(submittedIso, Math.ceil(days.min)), latest: addDays(submittedIso, Math.ceil(days.max)) };
}

/* ---------- Wait status ---------- */

export type WaitStatus =
  | { kind: "not-submitted" }
  | { kind: "approved"; submitted: string }
  | { kind: "scheduled"; submitted: string }
  | { kind: "changes_requested"; submitted: string; date: string; note?: string }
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
export function waitStatus(
  wait: KnownWait, start: string | null, submittedDay: number | null, today: string, approved = false, review?: Review,
): WaitStatus {
  const dates = appDates(wait, start, submittedDay, today, approved, review);
  const submitted = dates.from;
  switch (dates.status) {
    case "unsubmitted": return { kind: "not-submitted" };
    case "approved": return { kind: "approved", submitted };
    case "scheduled": return { kind: "scheduled", submitted };
    case "changes_requested":
      if (review?.status === "changes_requested") return { kind: "changes_requested", submitted, date: review.date, note: review.note };
      break;
  }
  const day = daysBetween(submitted, today);
  if (wait.kind === "partly" && !wait.stages?.length) {
    const earliest = calendarDay(submitted, Math.ceil(wait.days.min));
    const latest = calendarDay(submitted, Math.ceil(wait.days.max));
    if (earliest && latest) return { kind: "partly", day, submitted, earliest, latest, past: today > latest };
  }
  const { earliest, latest } = dates;
  if (!earliest || !latest) return { kind: "unknown", day, submitted };
  if (dates.status === "overdue") return { kind: "overdue", day, submitted, overBy: daysBetween(latest, today), latest };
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
      return { yourPart, wait: "Eligible users can connect after setup on this path." };
    }
    case "bounded":
      return { yourPart, wait: `${provider} estimates ${formatDays(wait.days).toLowerCase()} from ${guide.production.timing?.startEvent ?? "submission"}.` };
    case "partly":
      return { yourPart, wait: `${waitWords(wait)}. ${partlyTail(wait, provider)}` };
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

/** Plan summary uses the same dated estimates and action order as the chart. */
export function planSentenceOne(guides: PlanGuide[], dated?: PlanDates): string {
  const math = planMath(guides, dated);
  const parts: string[] = [];
  const changes = math.order.filter((guide) => math.dates.get(guide.slug)?.status === "changes_requested");
  if (changes.length) parts.push(`Address the requested changes for ${joinNames(changes.map((guide) => guide.name))} before resubmitting.`);
  const overdue = math.order.filter((guide) => math.dates.get(guide.slug)?.status === "overdue");
  if (overdue.length) parts.push(`Follow up with ${joinNames(overdue.map(providerShort))} about the overdue review${overdue.length === 1 ? "" : "s"}.`);
  const unknown = [...math.unknown, ...math.partly].filter((guide) =>
    !changes.includes(guide) && !overdue.includes(guide));
  if (unknown.length) {
    const first = math.order.find((guide) => unknown.includes(guide))!;
    const wait = math.wait.get(first.slug);
    const owner = providerShort(first);
    const provider = owner === first.name ? "it" : owner;
    const prerequisite = dated?.active?.(first.slug)?.devReady;
    parts.push(unknown.length === 1
      ? `${first.name} sets your launch date and ${provider} publishes no ${wait?.kind === "partly" ? "total review time" : "end date"}.`
      : `Ask about review timing for ${joinNames(unknown.map((guide) => guide.name))}.`);
    if (unknown.length === 1 && !math.dates.get(first.slug)?.submitted) {
      parts.push(prerequisite?.start && prerequisite.start !== "immediate"
        ? `Start with ${first.name}’s access requirement.` : "Submit it today.");
    }
  }
  const access = math.unresolved.filter((guide) => !unknown.includes(guide) && !changes.includes(guide) && !overdue.includes(guide) &&
    !math.dates.get(guide.slug)?.submitted && dated?.active?.(guide.slug)?.devReady.start !== "immediate");
  if (access.length) parts.push(`Check the access requirements for ${joinNames(access.map((guide) => guide.name))}.`);
  if (math.setsDate) {
    const { forecast, setsDate } = math;
    const when = forecast && dated
      ? forecast.earliest === forecast.latest
        ? shortDate(forecast.latest, dated.today)
        : `${shortDate(forecast.earliest, dated.today)} to ${shortDate(forecast.latest, dated.today)}`
      : formatDays(math.range).toLowerCase();
    if (!math.unresolved.length && !math.dates.get(setsDate.slug)?.submitted) parts.push(`Submit ${setsDate.name} first.`);
    parts.push(math.unresolved.length ? `${setsDate.name} has the latest published estimate, ${when}.`
      : `${setsDate.name} sets the estimated launch date, ${when}.`);
  }
  const today = math.sameDay.filter((guide) => !math.unresolved.includes(guide) &&
    (!dated?.canShipToday || dated.canShipToday(guide.slug)));
  if (today.length) parts.push(`${joinNames(today.map((guide) => guide.name))} can ship once setup is done.`);
  if (math.approved.length) {
    const cutover = math.approved.filter((guide) => !dated?.isLive?.(guide.slug));
    if (cutover.length) parts.push(`Finish the go-live checks for ${joinNames(cutover.map((guide) => guide.name))}.`);
    const live = math.approved.filter((guide) => !cutover.includes(guide));
    if (live.length) parts.push(`${joinNames(live.map((guide) => guide.name))} ${live.length === 1 ? "is" : "are"} live.`);
  }
  return parts.join(" ") || "Check each app for its next setup step.";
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

export function guideMarkdownUrl(origin: string, slug: string, route?: string): string {
  return `${origin.replace(/\/$/, "")}/api/guides/${slug}.md${route ? `?route=${encodeURIComponent(route)}` : ""}`;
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

function guidePromptHead(guide: Pick<Guide, "name" | "slug" | "steps">, done: number, origin: string, route?: string): string[] {
  const finished = doneSteps(done, guide.steps.length);
  return [
    `Follow this OAuth setup guide for ${guide.name}: ${guideMarkdownUrl(origin, guide.slug, route)}`,
    `Steps already done: ${finished.length ? finished.join(", ") : "none"}.`,
  ];
}

export function guidePrompt(guide: Pick<Guide, "name" | "slug" | "steps">, done: number, origin: string): string {
  return [...guidePromptHead(guide, done, origin), ...PROMPT_RULES].join("\n");
}

/** One head per app, in the order given (pass start order), then the rules once. A route makes each Markdown link route-aware. */
export function planPrompt(entries: Array<{ guide: Pick<Guide, "name" | "slug" | "steps">; done: number; route?: string }>, origin: string): string {
  return [...entries.flatMap(({ guide, done, route }) => guidePromptHead(guide, done, origin, route)), ...PROMPT_RULES].join("\n");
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
