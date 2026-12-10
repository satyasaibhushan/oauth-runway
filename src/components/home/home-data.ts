import { appIconPath } from "@/components/runway/icon-path";
import type { Guide } from "@/lib/guide-schema";
import { toHomeApp, type HomeApp } from "@/lib/home";

/** Server only. Every guide as a home row, with its icon resolved here so the client never loads the icon set. */
export function listHomeApps(guides: Guide[]): HomeApp[] {
  return guides.map((guide) => toHomeApp(guide, appIconPath(guide)));
}

/**
 * Apps to offer under the search bar. The page keeps only the ones the
 * library does not cover, so a suggestion always shows the live research row.
 */
export const TRY_CANDIDATES = ["attio.com", "Loom", "cal.com", "PostHog", "Plaid", "Retool", "Mixpanel", "Supabase"];
