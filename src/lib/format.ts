import type { Difficulty, EvidenceStatus, Guide } from "@/lib/guide-schema";

/** Display helpers shared by server and client components. No Node APIs here. */

export type Range = { min: number; max: number };

export const DIFFICULTIES: Difficulty[] = ["instant", "self-serve", "reviewed", "audited", "partner-gated"];

export const DIFFICULTY_META: Record<Difficulty, { label: string; color: string; meaning: string }> = {
  instant: {
    label: "Instant",
    color: "var(--d-instant)",
    meaning: "The client ID works for any user. No review.",
  },
  "self-serve": {
    label: "Self-serve",
    color: "var(--d-self)",
    meaning: "A few forms, no human review before going live.",
  },
  reviewed: {
    label: "Reviewed",
    color: "var(--d-reviewed)",
    meaning: "The provider reviews the app before outside users can connect.",
  },
  audited: {
    label: "Audited",
    color: "var(--d-audited)",
    meaning: "Review plus a security assessment or paid audit.",
  },
  "partner-gated": {
    label: "Partner-gated",
    color: "var(--d-partner)",
    meaning: "Useful scopes need a partner program, paid tier or business approval.",
  },
};

export const EVIDENCE_META: Record<EvidenceStatus, { label: string; meaning: string }> = {
  tested: { label: "Tested", meaning: "The agent did this in a sandbox browser." },
  sourced: { label: "Sourced", meaning: "Read on a cited page during the run." },
  inferred: { label: "Inferred", meaning: "Reasoned from sourced facts, not stated outright." },
  uncertain: { label: "Uncertain", meaning: "Sources conflict or say nothing. Treat as a guess." },
};

export const PHASE_COLOR: Record<Guide["phases"][number]["kind"], string> = {
  setup: "var(--d-instant)",
  review: "var(--d-reviewed)",
  audit: "var(--d-audited)",
  partner: "var(--d-partner)",
  wait: "var(--d-self)",
};

function trim(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1).replace(/\.0$/, "");
}

function plural(value: number, unit: string): string {
  return `${trim(value)} ${unit}${value === 1 ? "" : "s"}`;
}

function span(range: Range, divisor: number, unit: string, pluralise: boolean): string {
  const min = range.min / divisor;
  const max = range.max / divisor;
  const one = (value: number) => (pluralise ? plural(value, unit) : `${trim(value)} ${unit}`);
  if (min === max) return one(max);
  if (min === 0) return `Up to ${one(max)}`;
  return `${trim(min)} to ${one(max)}`;
}

/** "5 min", "10 to 25 min", "1 to 3 hr" */
export function formatMinutes(range: Range): string {
  if (range.max === 0) return "Not stated";
  if (range.max <= 90) return span(range, 1, "min", false);
  // "45 min to 2 hr", never "0.8 to 2 hr".
  if (range.max < 2880 && range.min > 0 && range.min < 60) return `${trim(range.min)} min to ${trim(range.max / 60)} hr`;
  if (range.max < 2880) return span(range, 60, "hr", false);
  return span(range, 1440, "day", true);
}

const isMultiple = (value: number, of: number) => value % of === 0;

/** "No wait", "Same day", "1 to 3 days", "4 to 12 weeks", "No set timeline" */
export function formatDays(range: Range | null): string {
  if (!range) return "No set timeline";
  if (range.max === 0) return "No wait";
  if (range.max <= 1) return "Same day";
  if (range.max >= 60 && isMultiple(range.min, 30) && isMultiple(range.max, 30)) return span(range, 30, "month", true);
  if (range.max >= 14 && isMultiple(range.min, 7) && isMultiple(range.max, 7)) return span(range, 7, "week", true);
  // Long waits read better in whole weeks ("2 to 13 weeks") than in odd day counts ("14 to 90 days").
  if (range.max >= 28 && (range.min === 0 || range.min >= 7)) {
    return span({ min: Math.round(range.min / 7) * 7, max: Math.round(range.max / 7) * 7 }, 7, "week", true);
  }
  return span(range, 1, "day", true);
}

export const midpoint = (range: Range) => (range.min + range.max) / 2;

export function formatDate(iso: string): string {
  const date = new Date(/^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${iso}T00:00:00Z` : iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

export function formatElapsed(seconds: number): string {
  const whole = Math.max(0, Math.round(seconds));
  const minutes = Math.floor(whole / 60);
  return minutes ? `${minutes}m ${String(whole % 60).padStart(2, "0")}s` : `${whole}s`;
}

export function composioDocsUrl(composioSlug: string): string {
  return `https://docs.composio.dev/toolkits/${composioSlug.toLowerCase()}`;
}

/**
 * How a guide was made, by meta.generatedBy, in words a developer reads
 * without knowing the pipeline.
 */
export const TIER_LABEL: Record<Guide["meta"]["generatedBy"], string> = {
  "hand-reviewed": "Checked by a person and tried in a browser",
  "agent-batch": "Researched by an agent, not reviewed line by line",
  "agent-live": "Researched live on this site",
};

export const COST_LABEL: Record<Guide["cost"]["level"], string> = {
  free: "Free",
  $: "$",
  $$: "$$",
  $$$: "$$$",
  unknown: "Unknown",
};

export const COST_MEANING: Record<Guide["cost"]["level"], string> = {
  free: "No required spend",
  $: "Under $100",
  $$: "Hundreds to low thousands a year",
  $$$: "More, or an enterprise contract",
  unknown: "No reliable price found",
};

/** What the library, the map and the cards need. Small enough to ship to the client for every guide. */
export type GuideSummary = {
  slug: string;
  name: string;
  provider: string;
  category: string;
  difficulty: Difficulty;
  devMinutes: Range;
  prodDays: Range | null;
  prodLabel: string;
  gate: string;
  managed: boolean | null;
  cost: Guide["cost"]["level"];
  tier: Guide["meta"]["generatedBy"];
  origin: "library" | "generated" | "fixture";
  notable: boolean;
};
