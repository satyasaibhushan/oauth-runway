import { DIFFICULTIES, midpoint } from "@/lib/format";
import type { Difficulty, EvidenceStatus, Guide } from "@/lib/guide-schema";

/** Aggregates behind /findings. Pure, so the numbers on the page are the guides' own data. */

export type Tally = { label: string; count: number };

export type Findings = {
  total: number;
  /** guides by how they were made (meta.generatedBy) */
  tiers: Record<Guide["meta"]["generatedBy"], number>;
  difficulty: Record<Difficulty, number>;
  /** share of guides where no review stands between the client ID and any user */
  noReviewShare: number;
  devMedianMinutes: number | null;
  /**
   * Production wait for gated guides (reviewed, audited, partner-gated). gated counts all of
   * them, unbounded those with no bounded estimate; median and p75 cover only the bounded ones.
   */
  wait: { gated: number; sample: number; unbounded: number; median: number | null; p75: number | null; longest: { name: string; slug: string; days: number } | null };
  composio: { managed: number; byo: number; absent: number };
  evidence: Record<EvidenceStatus, number>;
  evidenceTotal: number;
  actors: { agent: number; human: number; both: number };
  attempts: { performed: number; walls: Tally[] };
  paid: number;
  openQuestions: number;
};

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
  const tiers: Findings["tiers"] = { "hand-reviewed": 0, "agent-batch": 0, "agent-live": 0 };

  for (const guide of guides) {
    difficulty[guide.difficulty]++;
    tiers[guide.meta.generatedBy]++;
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
    tiers,
    difficulty,
    noReviewShare: total ? (difficulty.instant + difficulty["self-serve"]) / total : 0,
    devMedianMinutes: quantile(guides.map((guide) => midpoint(guide.devReady.minutes)), 0.5),
    wait: { gated: waits.length + unbounded, sample: waits.length, unbounded, median: quantile(waitDays, 0.5), p75: quantile(waitDays, 0.75), longest },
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
