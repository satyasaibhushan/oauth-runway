import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import apps from "../../data/apps.json";
import catalog from "../../data/composio-catalog.json";
import { deadlineRange, knownWait, managedAvailable, resolveRoute } from "@/lib/derive";
import { computeFindings, type Findings } from "@/lib/findings";
import type { GuideSummary } from "@/lib/format";
import { slugify } from "@/lib/generate/input";
import type { Guide } from "@/lib/guide-schema";
import { validateGuide } from "@/lib/generate/validate";

/**
 * Server-side guide loader. Reads data/guides (the library) and data/generated
 * (live runs) on every call so a guide written a second ago shows up without a
 * rebuild. Pages that call it must be dynamic.
 */

export type GuideOrigin = "library" | "generated" | "fixture";
export type LoadedGuide = { guide: Guide; origin: GuideOrigin };

const ROOT = process.cwd();
const LIBRARY_DIR = path.join(ROOT, "data", "guides");
const GENERATED_DIR = path.join(ROOT, "data", "generated");
const FIXTURE_DIR = path.join(ROOT, "tests", "fixtures", "guides");

/** Parsed files keyed by path. A file is parsed again only when its mtime changes. */
const cache = new Map<string, { mtimeMs: number; guide: Guide | null }>();

function readGuideFile(file: string): Guide | null {
  let mtimeMs: number;
  try {
    mtimeMs = statSync(file).mtimeMs;
  } catch {
    return null;
  }
  const hit = cache.get(file);
  if (hit && hit.mtimeMs === mtimeMs) return hit.guide;

  let guide: Guide | null = null;
  try {
    const parsed = validateGuide(JSON.parse(readFileSync(file, "utf8")), path.basename(file, ".json"));
    if (parsed.guide) guide = parsed.guide;
    else {
      const first = parsed.problems[0];
      console.warn(`[guides] skipped ${path.relative(ROOT, file)}: ${first}`);
    }
  } catch (error) {
    console.warn(`[guides] skipped ${path.relative(ROOT, file)}: ${(error as Error).message}`);
  }
  cache.set(file, { mtimeMs, guide });
  return guide;
}

function readDir(dir: string, origin: GuideOrigin): LoadedGuide[] {
  if (!existsSync(dir)) return [];
  const loaded: LoadedGuide[] = [];
  for (const name of readdirSync(dir)) {
    if (!name.endsWith(".json")) continue;
    const guide = readGuideFile(path.join(dir, name));
    if (guide) loaded.push({ guide, origin });
  }
  return loaded;
}

/** Every valid guide, A to Z. A library guide wins over a generated one with the same slug. */
export function listGuides(): LoadedGuide[] {
  let library = readDir(LIBRARY_DIR, "library");
  // Fixtures stand in for the library only while it is empty, and never in production.
  if (library.length === 0 && process.env.NODE_ENV !== "production") library = readDir(FIXTURE_DIR, "fixture");

  const bySlug = new Map<string, LoadedGuide>();
  for (const entry of readDir(GENERATED_DIR, "generated")) bySlug.set(entry.guide.slug, entry);
  for (const entry of library) bySlug.set(entry.guide.slug, entry);
  return [...bySlug.values()].sort((a, b) => a.guide.name.localeCompare(b.guide.name));
}

export function getGuide(slug: string): LoadedGuide | null {
  if (!/^[a-z0-9-]+$/.test(slug)) return null;
  return listGuides().find((entry) => entry.guide.slug === slug) ?? null;
}

/** The newest live-generated guide that /g/<slug> actually shows (not shadowed by a library guide). */
export function latestGenerated(): Guide | null {
  if (!existsSync(GENERATED_DIR)) return null;
  const library = new Set(readDir(LIBRARY_DIR, "library").map(({ guide }) => guide.slug));
  let latest: { guide: Guide; mtimeMs: number } | null = null;
  for (const name of readdirSync(GENERATED_DIR)) {
    if (!name.endsWith(".json")) continue;
    const file = path.join(GENERATED_DIR, name);
    const guide = readGuideFile(file);
    if (!guide || library.has(guide.slug)) continue;
    const mtimeMs = cache.get(file)?.mtimeMs ?? 0;
    const newer = !latest || guide.meta.lastChecked > latest.guide.meta.lastChecked
      || (guide.meta.lastChecked === latest.guide.meta.lastChecked && mtimeMs > latest.mtimeMs);
    if (newer) latest = { guide, mtimeMs };
  }
  return latest?.guide ?? null;
}

/**
 * Lowercase keys a typed app name could match: slug, slugified name, and the
 * website's first host label ("monday" for monday.com).
 */
export function knownAppKeys(): Set<string> {
  const keys = new Set<string>();
  const all = [...readDir(LIBRARY_DIR, "library"), ...readDir(GENERATED_DIR, "generated")];
  for (const { guide } of all) {
    keys.add(guide.slug);
    keys.add(slugify(guide.name));
    try {
      keys.add(slugify(new URL(guide.website).hostname.replace(/^www\./, "").split(".")[0]));
    } catch {
      // The schema already requires a URL; a bad one only loses this key.
    }
  }
  return keys;
}

const deepSlugs = new Set(apps.filter((app) => app.tier === "deep").map((app) => app.slug));

/** A summary plus the addresses the lookup resolver matches typed hosts against. */
export type AppSummary = GuideSummary & {
  website: string;
  developerPortal?: string;
  /** Stage kinds and days only, for the known-wait math (derive.knownWait). */
  wait?: ReturnType<typeof knownWait>;
  phases: Array<Pick<Guide["phases"][number], "kind" | "days" | "label" | "timing">>;
};

export function toSummary({ guide, origin }: LoadedGuide): AppSummary {
  const active = resolveRoute(guide);
  const wait = knownWait(active);
  return {
    slug: guide.slug,
    name: guide.name,
    provider: guide.provider,
    website: guide.website,
    developerPortal: guide.developerPortal,
    category: guide.category,
    difficulty: active.difficulty,
    devMinutes: active.devReady.minutes,
    prodDays: deadlineRange(wait),
    wait,
    phases: active.phases,
    prodLabel: active.production.label,
    gate: active.production.gate,
    managed: guide.composio.managedOAuth === null ? null : managedAvailable(active),
    cost: active.cost.level,
    tier: guide.meta.generatedBy,
    origin,
    notable: guide.meta.reviewed || deepSlugs.has(guide.slug),
  };
}

export function listSummaries(): AppSummary[] {
  return listGuides().map(toSummary);
}

/** Composio's own split of OAuth toolkits, from its docs (data/composio-catalog.json). */
export const composioCatalog = { managed: catalog.managed.length, byo: catalog.byo.length };

/** Size of the planned library, for copy that says how far along it is. */
export const plannedApps = apps.length;

export function getFindings(): Findings {
  return computeFindings(listGuides().map((entry) => entry.guide));
}

/** Absolute origin of the current request, for links handed to agents. */
export function requestOrigin(headers: Headers): string {
  const configured = process.env.NEXT_PUBLIC_SITE_URL;
  if (configured) return configured.replace(/\/$/, "");
  const host = headers.get("x-forwarded-host") ?? headers.get("host") ?? "localhost:3000";
  const proto = headers.get("x-forwarded-proto") ?? (host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https");
  return `${proto}://${host}`;
}
