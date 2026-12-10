import { GATE_LABEL, KIT, WAIT_BUCKET_LABEL, deadlineRange, kitKinds, knownWait, managedAvailable, resolveRoute, waitBucket, type KitKind, type WaitBucket } from "@/lib/derive";
import type { Difficulty, Guide } from "@/lib/guide-schema";

/**
 * Aggregates behind /findings. Pure functions over the guides, so every number
 * on the page is the library's own data and nothing here is typed in by hand.
 */

export type AppRef = { name: string; slug: string };

export const WAIT_BUCKET_ORDER: WaitBucket[] = ["same-day", "two-weeks", "six-weeks", "longer", "none"];

/** Gates in the order the no-timeline list shows them: the ones with the least to go on first. */
const GATE_ORDER: Difficulty[] = ["partner-gated", "reviewed", "audited", "self-serve", "instant"];

export type Findings = {
  total: number;
  /** apps per gate, by the default route's difficulty */
  gates: Record<Difficulty, number>;
  /** guides by how they were made (meta.generatedBy) */
  tiers: Record<Guide["meta"]["generatedBy"], number>;
  /** apps whose upper setup estimate is an hour or less, and the apps that need longer */
  setup: { withinHour: number; immediate: number; conditional: number; unbounded: number; longer: Array<AppRef & { maxMinutes: number }> };
  /** apps per wait bucket, in WAIT_BUCKET_ORDER */
  waits: Array<{ bucket: WaitBucket; label: string; apps: AppRef[] }>;
  timing: { sameDay: number; published: number; partial: number; unknown: number };
  probes: { observed: number; discovery: number; portal: number };
  /** The slowest published upper bound across all apps, or null when none publish one. */
  longestPublished: (AppRef & { maxDays: number }) | null;
  /** apps with no published timeline, grouped by the gate that applies */
  noTimeline: Array<{ difficulty: Difficulty; gate: string; apps: AppRef[] }>;
  /** apps whose requirements include each kind of prep, most to fewest */
  kit: Array<{ kind: KitKind; label: string; apps: AppRef[] }>;
  /** steps by who does them */
  actors: { agent: number; both: number; human: number; total: number };
  /** every claim in the guides by evidence status */
  evidence: { tested: number; sourced: number; inferred: number; uncertain: number; total: number };
  attempts: { performed: number; atSignIn: number };
  /** Composio runs its own OAuth app: all apps, and only those with a wait or an unknown wait */
  managed: { all: number; ofWaiting: number; waiting: number };
};

const ref = (guide: Guide): AppRef => ({ name: guide.name, slug: guide.slug });
const byName = (a: AppRef, b: AppRef) => a.name.localeCompare(b.name);

const SIGN_IN_WORDS = /sign-?in|log-?in|account|registration/i;

export function computeFindings(guides: Guide[]): Findings {
  const tiers: Findings["tiers"] = { "hand-reviewed": 0, "agent-batch": 0, "agent-live": 0 };
  const gates: Findings["gates"] = { instant: 0, "self-serve": 0, reviewed: 0, audited: 0, "partner-gated": 0 };
  const buckets = new Map<WaitBucket, AppRef[]>(WAIT_BUCKET_ORDER.map((bucket) => [bucket, []]));
  const noTimeline = new Map<Difficulty, AppRef[]>();
  const kit = new Map<KitKind, AppRef[]>(KIT.map((entry) => [entry.kind, []]));
  const actors = { agent: 0, both: 0, human: 0, total: 0 };
  const evidence = { tested: 0, sourced: 0, inferred: 0, uncertain: 0, total: 0 };
  const longer: Findings["setup"]["longer"] = [];
  const managed = { all: 0, ofWaiting: 0, waiting: 0 };
  const setup = { withinHour: 0, immediate: 0, conditional: 0, unbounded: 0, longer };
  const timing = { sameDay: 0, published: 0, partial: 0, unknown: 0 };
  const probes = { observed: 0, discovery: 0, portal: 0 };
  let performed = 0;
  let atSignIn = 0;
  let longest: Findings["longestPublished"] = null;

  const unique = [...new Map(guides.map((guide) => [guide.slug, guide])).values()];
  for (const guide of unique) {
    const active = resolveRoute(guide);
    tiers[guide.meta.generatedBy]++;
    gates[active.difficulty]++;

    const start = active.devReady.start ?? "immediate";
    setup[start]++;
    if (start === "immediate") {
      if (active.devReady.minutes.max <= 60) setup.withinHour++;
      else longer.push({ ...ref(guide), maxMinutes: active.devReady.minutes.max });
    }
    const wait = knownWait(active);
    const published = deadlineRange(wait);
    const bucket = wait.kind === "bounded" && wait.days.max <= 1 ? "two-weeks" : waitBucket(published);
    const timingKey = { "same-day": "sameDay", bounded: "published", partly: "partial", unknown: "unknown" } as const;
    timing[timingKey[wait.kind]]++;
    buckets.get(bucket)!.push(ref(guide));
    if (wait.kind === "unknown") noTimeline.set(active.difficulty, [...(noTimeline.get(active.difficulty) ?? []), ref(guide)]);
    if (wait.kind === "bounded" && (!longest || wait.days.max > longest.maxDays)) longest = { ...ref(guide), maxDays: wait.days.max };

    const available = managedAvailable(active);
    if (available) managed.all++;
    if (wait.kind !== "same-day") {
      managed.waiting++;
      if (available) managed.ofWaiting++;
    }

    const kinds = new Set<KitKind>(active.requirements.flatMap(({ requirement }) => kitKinds(requirement.label)));
    for (const kind of kinds) kit.get(kind)!.push(ref(guide));

    for (const { step } of active.steps) {
      actors[step.actor]++;
      actors.total++;
      evidence[step.evidence.status]++;
      evidence.total++;
    }
    const policy = guide.aiPolicy ? [guide.aiPolicy] : [];
    const reasons = (guide.rejectionReasons ?? []).filter((reason) => !reason.stepId || active.steps.some(({ step }) => step.id === reason.stepId));
    for (const item of [...active.requirements.map(({ requirement }) => requirement), ...guide.blockers, ...guide.nuances, ...guide.shortcuts, ...policy, ...reasons]) {
      if (!item.evidence) continue;
      evidence[item.evidence.status]++;
      evidence.total++;
    }

    if (guide.oauthProbe) {
      probes.observed++;
      if (guide.oauthProbe.discoveryUrl) probes.discovery++;
      if (guide.oauthProbe.portalHttpStatus !== undefined) probes.portal++;
    }
    if (guide.attempt.performed) {
      performed++;
      if (guide.attempt.stoppedAt && SIGN_IN_WORDS.test(guide.attempt.stoppedAt)) atSignIn++;
    }
  }

  return {
    total: unique.length,
    gates,
    tiers,
    setup: { ...setup, longer: longer.sort((a, b) => a.maxMinutes - b.maxMinutes) },
    timing,
    probes,
    waits: WAIT_BUCKET_ORDER.map((bucket) => ({ bucket, label: WAIT_BUCKET_LABEL[bucket], apps: buckets.get(bucket)!.sort(byName) })),
    longestPublished: longest,
    noTimeline: GATE_ORDER.filter((difficulty) => noTimeline.has(difficulty)).map((difficulty) => ({
      difficulty,
      gate: GATE_LABEL[difficulty],
      apps: noTimeline.get(difficulty)!.sort(byName),
    })),
    kit: KIT.map((entry) => ({ kind: entry.kind, label: entry.label, apps: kit.get(entry.kind)!.sort(byName) })).sort(
      (a, b) => b.apps.length - a.apps.length || a.label.localeCompare(b.label),
    ),
    actors,
    evidence,
    attempts: { performed, atSignIn },
    managed,
  };
}

/** Whole-number percent, never 0 for a nonzero part and never 100 for a part short of the whole. */
export function percent(part: number, whole: number): number {
  if (!whole) return 0;
  const value = Math.round((part / whole) * 100);
  if (part > 0 && value === 0) return 1;
  if (part < whole && value === 100) return 99;
  return value;
}

/**
 * Heading for the actor finding. It says "prepares most" only when shared
 * steps are the largest group, so the sentence follows the data.
 */
export function actorHeading(actors: Pick<Findings["actors"], "agent" | "both" | "human">): string {
  if (actors.both > actors.agent && actors.both > actors.human) return "An agent can prepare most steps and finish few.";
  if (actors.human > actors.agent && actors.human >= actors.both) return "Most steps still need a person.";
  return "An agent can do many of these steps alone.";
}

const METHOD_WORDS: Record<Guide["meta"]["generatedBy"], string> = {
  "hand-reviewed": "checked by a person and tried in a browser",
  "agent-batch": "researched by an agent",
  "agent-live": "researched live",
};

/** "8 guides were checked by a person and tried in a browser, 94 were researched by an agent, and 5 were researched live." */
export function methodSentence(tiers: Findings["tiers"]): string {
  const order: Array<Guide["meta"]["generatedBy"]> = ["hand-reviewed", "agent-batch", "agent-live"];
  const parts = order.filter((tier) => tiers[tier] > 0).map((tier, index) => `${tiers[tier]}${index === 0 ? ` ${tiers[tier] === 1 ? "guide was" : "guides were"}` : tiers[tier] === 1 ? " was" : " were"} ${METHOD_WORDS[tier]}`);
  if (!parts.length) return "";
  const joined = parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(", ")}${parts.length > 2 ? "," : ""} and ${parts[parts.length - 1]}`;
  return `${joined}.`;
}
