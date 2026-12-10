import { appIconPath } from "@/components/runway/icon-path";
import { listGuides, toSummary } from "@/lib/guides";
import type { PickerApp } from "./apps";

/** Server only. Every guide as a picker entry, with its icon resolved here so the client never loads the icon set. */
export function listPickerApps(): PickerApp[] {
  return listGuides().map((entry) => ({
    ...toSummary(entry),
    icon: appIconPath(entry.guide),
    note: entry.guide.production.note,
    steps: entry.guide.steps.length,
  }));
}
