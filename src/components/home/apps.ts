import { knownWait, waitWords, type KnownWait } from "@/lib/derive";
import type { AppSummary } from "@/lib/guides";

/**
 * What the plan page's picker knows about every app. Small enough to ship to
 * the client for the whole library. Client safe.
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

/** Suggestion chips under the picker, in this order, when the library has them. */
export const SUGGESTED = ["gmail", "slack", "hubspot", "salesforce", "notion", "shopify"];
