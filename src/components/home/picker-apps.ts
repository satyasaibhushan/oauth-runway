import { appIconPath } from "@/components/runway/icon-path";
import { listGuides, toSummary } from "@/lib/guides";
import type { KnownWait } from "@/lib/derive";
import { appWait, type PickerApp } from "./apps";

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
 * The home preview's example plan. Gmail, Slack and HubSpot when all three
 * have published review stages (partly known bars). Otherwise a mix computed
 * from the data: one bounded wait, one partly known wait and one same-day
 * app, each the first preferred app still in that kind, else the first in it.
 */
const PREFERRED = ["gmail", "slack", "hubspot"];
const EXAMPLE_SLOTS: Array<{ kind: KnownWait["kind"]; prefer: string[] }> = [
  { kind: "partly", prefer: ["gmail", "slack", "hubspot"] },
  { kind: "bounded", prefer: ["zendesk", "quickbooks", "figma", "intercom"] },
  { kind: "same-day", prefer: ["notion", "github", "stripe"] },
];

export function examplePlan(apps: PickerApp[]): PickerApp[] {
  const bySlug = new Map(apps.map((app) => [app.slug, app]));
  const preferred = PREFERRED.map((slug) => bySlug.get(slug));
  if (preferred.every((app) => app && appWait(app).kind === "partly")) return preferred as PickerApp[];

  const picked: PickerApp[] = [];
  for (const slot of EXAMPLE_SLOTS) {
    const inKind = apps.filter((app) => appWait(app).kind === slot.kind && !picked.includes(app));
    const choice = slot.prefer.map((slug) => inKind.find((app) => app.slug === slug)).find(Boolean) ?? inKind.find((app) => app.notable) ?? inKind[0];
    if (choice) picked.push(choice);
  }
  return picked;
}
