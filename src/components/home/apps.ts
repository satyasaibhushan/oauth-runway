import { GATE_LABEL } from "@/lib/derive";
import { formatDays, formatMinutes } from "@/lib/format";
import type { Guide } from "@/lib/guide-schema";
import type { AppSummary } from "@/lib/guides";

/**
 * What the picker, the home preview and the guides table know about every
 * app. Small enough to ship to the client for the whole library. Client safe.
 */
export type PickerApp = AppSummary & {
  /** simple-icons path, resolved on the server */
  icon: string | null;
  note: string;
  steps: number;
};

type Range = { min: number; max: number };

/** "2 to 13 weeks", "Same day", "No wait", or "No published timeline". */
export function waitText(days: Range | null): string {
  return days ? formatDays(days) : "No published timeline";
}

export function setupText(app: Pick<PickerApp, "devMinutes">): string {
  return formatMinutes(app.devMinutes);
}

export function gateLabel(app: Pick<PickerApp, "difficulty">): string {
  return GATE_LABEL[app.difficulty];
}

export type WaitGroup = "wait" | "unknown" | "none";

/** Review wait longer than a day, no published timeline, or no wait at all. */
export function waitGroup(days: Range | null): WaitGroup {
  if (!days) return "unknown";
  return days.max > 1 ? "wait" : "none";
}

/**
 * The fields the plan math reads, from a summary. Steps are left empty, so
 * use it only for the date and order math, never for step counts.
 */
export function asPlanGuide(app: PickerApp): Pick<Guide, "slug" | "name" | "provider" | "production" | "steps" | "composio"> {
  return {
    slug: app.slug,
    name: app.name,
    provider: app.provider,
    production: { days: app.prodDays, label: app.prodLabel, gate: app.gate, note: app.note },
    steps: [],
    composio: { managedOAuth: app.managed },
  };
}

/** Suggestion chips under the picker, in this order, when the library has them. */
export const SUGGESTED = ["gmail", "slack", "hubspot", "salesforce", "notion", "shopify"];
