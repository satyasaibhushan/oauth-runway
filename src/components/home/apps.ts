import { GATE_LABEL, knownWait, waitWords, type KnownWait, type PlanGuide } from "@/lib/derive";
import { formatMinutes } from "@/lib/format";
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


/** What is known about an app's wait, from its summary. */
export function appWait(app: Pick<PickerApp, "prodDays" | "phases" | "wait">): KnownWait {
  return app.wait ?? knownWait({ production: { days: app.prodDays }, phases: app.phases });
}

/** "2 to 13 weeks", "2 to 7 weeks, then unpublished", "Same day", or "No published timeline". */
export function waitText(app: Pick<PickerApp, "prodDays" | "phases" | "wait">): string {
  return waitWords(appWait(app));
}

export function setupText(app: Pick<PickerApp, "devMinutes">): string {
  return formatMinutes(app.devMinutes);
}

export function gateLabel(app: Pick<PickerApp, "difficulty">): string {
  return GATE_LABEL[app.difficulty];
}

export type WaitGroup = "wait" | "unknown" | "none";

/** A drawable wait (end-to-end, or published stages), nothing published, or no wait at all. */
export function waitGroup(app: Pick<PickerApp, "prodDays" | "phases" | "wait">): WaitGroup {
  const wait = appWait(app);
  if (wait.kind === "unknown") return "unknown";
  return wait.kind === "same-day" ? "none" : "wait";
}

/**
 * The fields the plan math reads, from a summary. Steps are left empty, so
 * use it only for the date and order math, never for step counts.
 */
export function asPlanGuide(app: PickerApp): PlanGuide {
  return {
    phases: app.phases,
    wait: app.wait,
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
