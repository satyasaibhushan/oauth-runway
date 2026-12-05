import { appIconPath } from "@/components/runway/icon-path";
import { listGuides, toSummary } from "@/lib/guides";
import { waitGroup, type PickerApp, type WaitGroup } from "./apps";

/** Server only. Every guide as a picker entry, with its icon resolved here so the client never loads the icon set. */
export function listPickerApps(): PickerApp[] {
  return listGuides().map((entry) => ({
    ...toSummary(entry),
    icon: appIconPath(entry.guide),
    note: entry.guide.production.note,
    steps: entry.guide.steps.length,
  }));
}

/**
 * The home preview's example plan: one app with no published timeline, two
 * bounded waits of different lengths and one same-day app, so the chart shows
 * every kind of mark. Each slot takes the first preferred app that still falls
 * in that group after data corrections, else the first app in the group.
 */
const EXAMPLE_SLOTS: Array<{ group: WaitGroup; prefer: string[] }> = [
  { group: "unknown", prefer: ["gmail", "slack", "hubspot"] },
  { group: "wait", prefer: ["zendesk", "intercom", "figma"] },
  { group: "wait", prefer: ["quickbooks", "google-sheets", "youtube"] },
  { group: "none", prefer: ["notion", "github", "stripe"] },
];

export function examplePlan(apps: PickerApp[]): PickerApp[] {
  const picked: PickerApp[] = [];
  for (const slot of EXAMPLE_SLOTS) {
    const inGroup = apps.filter((app) => waitGroup(app.prodDays) === slot.group && !picked.includes(app));
    const preferred = slot.prefer.map((slug) => inGroup.find((app) => app.slug === slug)).find(Boolean);
    const choice = preferred ?? inGroup.find((app) => app.notable) ?? inGroup[0];
    if (choice) picked.push(choice);
  }
  return picked;
}
