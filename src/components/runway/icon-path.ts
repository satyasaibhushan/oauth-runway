import * as simpleIcons from "simple-icons";
import { BRAND_MARKS } from "./brand-marks";

/**
 * Server only. Monochrome brand marks, resolved on the server so the client
 * never ships the whole icon set. A local mark in brand-marks.ts wins, then
 * the simple-icons package. Pass the result to AppIcon as `path`.
 */

type Mark = { slug: string; title: string; path: string };

let index: { bySlug: Map<string, Mark>; byTitle: Map<string, Mark> } | null = null;

function marks() {
  if (index) return index;
  const bySlug = new Map<string, Mark>();
  const byTitle = new Map<string, Mark>();
  for (const value of Object.values(simpleIcons) as unknown[]) {
    if (!value || typeof value !== "object" || !("slug" in value) || !("path" in value)) continue;
    const mark = value as Mark;
    bySlug.set(mark.slug, mark);
    byTitle.set(mark.title.toLowerCase(), mark);
  }
  index = { bySlug, byTitle };
  return index;
}

const compact = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, "");

/** The SVG path (24 by 24 viewBox) for an app, or null when there is no mark for it. */
export function appIconPath(app: { slug: string; name: string; website?: string }): string | null {
  const local = BRAND_MARKS[app.slug];
  if (local) return local;
  const { bySlug, byTitle } = marks();
  let host = "";
  try {
    host = app.website ? new URL(app.website).hostname.replace(/^www\./, "").split(".")[0] : "";
  } catch {
    host = "";
  }
  const candidates = [app.slug, app.slug.replace(/-/g, ""), compact(app.name), compact(host)].filter(Boolean);
  for (const candidate of candidates) {
    const mark = bySlug.get(candidate);
    if (mark) return mark.path;
  }
  return byTitle.get(app.name.toLowerCase())?.path ?? null;
}
