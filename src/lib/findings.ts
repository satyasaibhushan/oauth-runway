import { DIFFICULTIES, midpoint } from "@/lib/format";
import type { Difficulty, EvidenceStatus, Guide } from "@/lib/guide-schema";

/** Aggregates behind /findings. Pure, so the numbers on the page are the guides' own data. */

export type Tally = { label: string; count: number };

export type Findings = {
  total: number;
  reviewedByHand: number;
  difficulty: Record<Difficulty, number>;
  /** share of guides where no review stands between the client ID and any user */
  noReviewShare: number;
  devMedianMinutes: number | null;
  /** production wait for reviewed, audited and partner-gated guides that state a bound */
  wait: { sample: number; unbounded: number; median: number | null; p75: number | null; longest: { name: string; slug: string; days: number } | null };
  requirements: Tally[];
  blockers: Tally[];
  composio: { managed: number; byo: number; absent: number };
  evidence: Record<EvidenceStatus, number>;
  evidenceTotal: number;
  actors: { agent: number; human: number; both: number };
  attempts: { performed: number; walls: Tally[] };
  paid: number;
  openQuestions: number;
};

/**
 * Requirement and blocker labels are free text, so the same thing shows up under
 * many names. Each theme lists the words that identify it; a guide counts once
 * per theme however many of its items match.
 */
const REQUIREMENT_THEMES: Array<[string, RegExp]> = [
  ["Privacy policy URL", /privacy/i],
  ["Verified domain", /domain|dns/i],
  ["Terms of service URL", /terms/i],
  ["Demo video or recording", /video|recording|demo/i],
  ["Test access for reviewers", /reviewer|test (instance|account|access)|sandbox access|testing (site|instructions)/i],
  ["Logo or app icon", /logo|icon|branding/i],
  ["Business or partner verification", /business verification|partner|access verification|registered organi[sz]ation|allowlist/i],
  ["Security assessment", /security|assessment|audit|sast|penetration/i],
  ["Registered redirect URI", /redirect|callback/i],
  ["Admin consent or role", /admin|role|privilege|permission/i],
  ["Paid plan or credits", /paid|premium|subscription|credits|plan\b/i],
  ["Eligible developer account", /developer account|tenant account|work or school|development workspace|developer terms/i],
];

const BLOCKER_THEMES: Array<[string, RegExp]> = [
  ["Tokens expire while the app is in test mode", /expire|seven-day|7-day|temporary|token/i],
  ["User cap before approval", /cap\b|users? in development|authorized users|test users|limit per app|enterprise threshold/i],
  ["Scope changes restart review", /scope/i],
  ["Admin must consent per tenant or workspace", /admin|consent|tenant|workspace|customer administrators/i],
  ["Unverified app warning or block", /unverified|warning|verified publishers|risk-based/i],
  ["Rate limits for unreviewed apps", /rate|concurrent|requests/i],
  ["Review needed even when unlisted", /review|unlisted|audit|private by default|unpublished/i],
  ["Partner or paid access required", /partner|paid|plan|credits|allowlist|restricted-use|intake/i],
  ["Account type or role limits", /role|personal accounts|account-bound|account permissions|standard access/i],
  ["Sandbox and production are separate", /sandbox/i],
];

function tallyThemes(guides: Guide[], themes: Array<[string, RegExp]>, pick: (guide: Guide) => string[]): Tally[] {
  const counts = new Map<string, number>();
  for (const guide of guides) {
    const matched = new Set<string>();
    for (const text of pick(guide)) {
      const theme = themes.find(([, pattern]) => pattern.test(text));
      if (theme) matched.add(theme[0]);
    }
    for (const label of matched) counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

/** Linear-interpolated quantile of an unsorted list. */
export function quantile(values: number[], q: number): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const position = (sorted.length - 1) * q;
  const low = Math.floor(position);
  const high = Math.ceil(position);
  return sorted[low] + (sorted[high] - sorted[low]) * (position - low);
}

export function computeFindings(guides: Guide[]): Findings {
  const difficulty = Object.fromEntries(DIFFICULTIES.map((level) => [level, 0])) as Record<Difficulty, number>;
  const evidence: Record<EvidenceStatus, number> = { tested: 0, sourced: 0, inferred: 0, uncertain: 0 };
  const actors = { agent: 0, human: 0, both: 0 };
  const composio = { managed: 0, byo: 0, absent: 0 };
  const walls = new Map<string, number>();
  const waits: Array<{ name: string; slug: string; days: number }> = [];
  let unbounded = 0;
  let performed = 0;
  let paid = 0;
  let openQuestions = 0;
  let reviewedByHand = 0;

  for (const guide of guides) {
    difficulty[guide.difficulty]++;
    if (guide.meta.reviewed) reviewedByHand++;
    if (guide.cost.level !== "free" && guide.cost.level !== "unknown") paid++;
    openQuestions += guide.openQuestions.length;

    if (guide.composio.managedOAuth === true) composio.managed++;
    else if (guide.composio.managedOAuth === false) composio.byo++;
    else composio.absent++;

    for (const step of guide.steps) {
      actors[step.actor]++;
      evidence[step.evidence.status]++;
    }
    for (const item of [...guide.requirements, ...guide.blockers, ...guide.nuances, ...guide.shortcuts]) {
      evidence[item.evidence.status]++;
    }

    if (guide.attempt.performed) {
      performed++;
      const wall = guide.attempt.stoppedAt?.trim();
      if (wall) walls.set(wall, (walls.get(wall) ?? 0) + 1);
    }

    if (guide.difficulty === "reviewed" || guide.difficulty === "audited" || guide.difficulty === "partner-gated") {
      if (guide.production.days) waits.push({ name: guide.name, slug: guide.slug, days: midpoint(guide.production.days) });
      else unbounded++;
    }
  }

  const waitDays = waits.map((entry) => entry.days);
  const longest = waits.reduce<(typeof waits)[number] | null>((top, entry) => (!top || entry.days > top.days ? entry : top), null);
  const total = guides.length;

  return {
    total,
    reviewedByHand,
    difficulty,
    noReviewShare: total ? (difficulty.instant + difficulty["self-serve"]) / total : 0,
    devMedianMinutes: quantile(guides.map((guide) => midpoint(guide.devReady.minutes)), 0.5),
    wait: { sample: waits.length, unbounded, median: quantile(waitDays, 0.5), p75: quantile(waitDays, 0.75), longest },
    requirements: tallyThemes(guides, REQUIREMENT_THEMES, (guide) => guide.requirements.map((item) => item.label)),
    blockers: tallyThemes(guides, BLOCKER_THEMES, (guide) => guide.blockers.map((item) => `${item.title} ${item.detail}`)),
    composio,
    evidence,
    evidenceTotal: evidence.tested + evidence.sourced + evidence.inferred + evidence.uncertain,
    actors,
    attempts: {
      performed,
      walls: [...walls.entries()].map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count),
    },
    paid,
    openQuestions,
  };
}
