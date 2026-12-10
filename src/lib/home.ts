import { GATE_LABEL, deadlineRange, knownWait, managedAvailable, resolveRoute, type KnownWait } from "@/lib/derive";
import type { Findings } from "@/lib/findings";
import { DIFFICULTIES, formatDays, formatMinutes } from "@/lib/format";
import type { Difficulty, Guide } from "@/lib/guide-schema";
import { resolveLookup } from "@/lib/lookup";

/**
 * What the home page shows for every app, and the search, filter and sort
 * rules over it. Pure functions over the guide schema, safe on server and
 * client. Every value is read from the guide's default route, the same route
 * computeFindings counts, so the rows and the stats can never disagree.
 */

/* ---------- Gates ---------- */

/** The five status color families. A tone has one meaning on every screen. */
export type Tone = "instant" | "wait" | "wall" | "agent" | "unknown";

export type GateGlyph = "bolt" | "check" | "clock" | "shield" | "key";
export type GateFilter = "all" | "none" | "reviewed" | "audited" | "partner";

/**
 * Pill label, tone, glyph and directory filter for each difficulty. Self-serve
 * keeps its own name so it never reads as the "No review" filter, which also
 * covers instant.
 */
export const GATE: Record<Difficulty, { label: string; tone: Tone; glyph: GateGlyph; filter: Exclude<GateFilter, "all"> }> = {
  instant: { label: GATE_LABEL["instant"], tone: "instant", glyph: "bolt", filter: "none" },
  "self-serve": { label: GATE_LABEL["self-serve"], tone: "instant", glyph: "check", filter: "none" },
  reviewed: { label: GATE_LABEL["reviewed"], tone: "wait", glyph: "clock", filter: "reviewed" },
  audited: { label: GATE_LABEL["audited"], tone: "wall", glyph: "shield", filter: "audited" },
  "partner-gated": { label: GATE_LABEL["partner-gated"], tone: "wall", glyph: "key", filter: "partner" },
};

/** Filter pills in display order. "No review" covers instant and self-serve. */
export const GATE_FILTERS: Array<{ id: GateFilter; label: string }> = [
  { id: "all", label: "All" },
  { id: "none", label: "No review" },
  { id: "reviewed", label: "Reviewed" },
  { id: "audited", label: "Audited" },
  { id: "partner", label: "Partner" },
];

/* ---------- Apps ---------- */

export type SetupStart = NonNullable<Guide["devReady"]["start"]>;

export type HomeApp = {
  slug: string;
  name: string;
  provider: string;
  category: string;
  website: string;
  developerPortal?: string;
  /** simple-icons path, resolved on the server */
  icon: string | null;
  difficulty: Difficulty;
  /** Routes the guide offers beyond the default one shown here. */
  moreRoutes: number;
  timing: {
    kind: KnownWait["kind"];
    /** The guide's own words for the default route's timing. */
    text: string;
    /** Upper bound in days, only when the end-to-end wait is published. */
    maxDays: number | null;
  };
  setup: {
    /** "10 to 30 min": hands-on time once any prerequisite is met. */
    text: string;
    maxMinutes: number;
    start: SetupStart;
    prerequisite?: string;
  };
  /** Composio runs its own OAuth app for the default route. Null when the app is not in the catalog. */
  managed: boolean | null;
};

const sentenceCase = (text: string) => (text ? text[0].toUpperCase() + text.slice(1) : text);

export function toHomeApp(guide: Guide, icon: string | null = null): HomeApp {
  const active = resolveRoute(guide);
  const wait = knownWait(active);
  const start = active.devReady.start ?? "immediate";
  return {
    slug: guide.slug,
    name: guide.name,
    provider: guide.provider,
    category: sentenceCase(guide.category.trim()),
    website: guide.website,
    developerPortal: guide.developerPortal,
    icon,
    difficulty: active.difficulty,
    moreRoutes: Math.max(0, (guide.routes?.length ?? 0) - 1),
    timing: { kind: wait.kind, text: active.production.label, maxDays: deadlineRange(wait)?.max ?? null },
    setup: {
      text: formatMinutes(active.devReady.minutes),
      maxMinutes: active.devReady.minutes.max,
      start,
      ...(start !== "immediate" && active.devReady.prerequisite ? { prerequisite: active.devReady.prerequisite } : {}),
    },
    managed: guide.composio.managedOAuth === null ? null : managedAvailable(active),
  };
}

/** What each timing class means, for the glyph beside the timing text. */
export const TIMING: Record<KnownWait["kind"], { tone: Tone; label: string }> = {
  "same-day": { tone: "instant", label: "No review wait" },
  bounded: { tone: "wait", label: "Published estimate" },
  partly: { tone: "unknown", label: "No published total" },
  unknown: { tone: "unknown", label: "No published timeline" },
};

/** The line under a setup time that cannot start today. Null when it can. */
export function setupCaveat(start: SetupStart): string | null {
  if (start === "unbounded") return "after access is granted";
  if (start === "conditional") return "once the prerequisite is met";
  return null;
}

/** The short wait figure for a card: a range when one is published, the timing class in words when not. */
export function waitFigure(wait: KnownWait): string {
  if (wait.kind === "same-day") return "Same day";
  if (wait.kind === "bounded") return formatDays(wait.days);
  return wait.kind === "partly" ? "No published total" : "No published ETA";
}

/* ---------- Stats ---------- */

export type HomeStats = {
  total: number;
  /** One line per stat, in display order. A stat with a count of 0 is left out. */
  lines: Array<{ value: number; label: string }>;
  /** Apps per gate in severity order, for the gate bar and the pill counts. */
  gates: Array<{ difficulty: Difficulty; count: number }>;
  byFilter: Record<GateFilter, number>;
  managed: number;
};

/** The stats strip, read from computeFindings and nowhere else. */
export function homeStats(findings: Findings): HomeStats {
  const gates = DIFFICULTIES.map((difficulty) => ({ difficulty, count: findings.gates[difficulty] }));
  const byFilter: Record<GateFilter, number> = { all: findings.total, none: 0, reviewed: 0, audited: 0, partner: 0 };
  for (const { difficulty, count } of gates) byFilter[GATE[difficulty].filter] += count;
  const noun = (count: number, one: string, many: string) => (count === 1 ? one : many);
  const noEndDate = findings.timing.unknown + findings.timing.partial;
  const lines = [
    { value: findings.total, label: noun(findings.total, "app", "apps") },
    { value: byFilter.none, label: noun(byFilter.none, "needs no review", "need no review") },
    { value: findings.managed.all, label: noun(findings.managed.all, "has Composio managed auth", "have Composio managed auth") },
    { value: noEndDate, label: noun(noEndDate, "publishes no end-to-end review estimate", "publish no end-to-end review estimate") },
  ].filter((line) => line.value > 0);
  return { total: findings.total, lines, gates, byFilter, managed: findings.managed.all };
}

/* ---------- Directory ---------- */

export type DirectorySort = "az" | "shortest" | "longest" | "setup";

export const SORTS: Array<{ id: DirectorySort; label: string }> = [
  { id: "az", label: "A to Z" },
  { id: "shortest", label: "Shortest wait first" },
  { id: "longest", label: "Longest wait first" },
  { id: "setup", label: "Quickest setup first" },
];

export type DirectoryQuery = { gate: GateFilter; managed: boolean; q: string; sort: DirectorySort };

export const DEFAULT_QUERY: DirectoryQuery = { gate: "all", managed: false, q: "", sort: "az" };

const host = (url: string | undefined) => {
  if (!url) return "";
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
};

const fold = (text: string) => text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().trim();

/** Everything a typed word can match on an app: name, provider, slug, category and hosts. */
function haystack(app: HomeApp): string[] {
  return [app.name, app.slug, app.provider, app.category, host(app.website), host(app.developerPortal)].map(fold).filter(Boolean);
}

export function filterApps(apps: HomeApp[], query: Pick<DirectoryQuery, "gate" | "managed" | "q">): HomeApp[] {
  const key = fold(query.q);
  return apps.filter((app) => {
    if (query.gate !== "all" && GATE[app.difficulty].filter !== query.gate) return false;
    if (query.managed && app.managed !== true) return false;
    return !key || haystack(app).some((value) => value.includes(key));
  });
}

const byName = (a: HomeApp, b: HomeApp) => a.name.localeCompare(b.name);

/** Unpublished waits sort last in both wait orders. A setup that cannot start today sorts last by setup. */
export function sortApps(apps: HomeApp[], sort: DirectorySort): HomeApp[] {
  const sorted = [...apps].sort(byName);
  if (sort === "az") return sorted;
  if (sort === "setup") {
    const rank = (app: HomeApp) => (app.setup.start === "immediate" ? 0 : 1);
    return sorted.sort((a, b) => rank(a) - rank(b) || a.setup.maxMinutes - b.setup.maxMinutes);
  }
  const sign = sort === "shortest" ? 1 : -1;
  return sorted.sort((a, b) => {
    if (a.timing.maxDays === null || b.timing.maxDays === null) return Number(a.timing.maxDays === null) - Number(b.timing.maxDays === null);
    return sign * (a.timing.maxDays - b.timing.maxDays);
  });
}

const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";

/** Read the directory state from URL params. Unknown values fall back to the defaults. */
export function parseDirectoryQuery(params: Record<string, string | string[] | undefined>): DirectoryQuery {
  const gate = one(params.gate);
  const sort = one(params.sort);
  return {
    gate: GATE_FILTERS.some((filter) => filter.id === gate) ? (gate as GateFilter) : DEFAULT_QUERY.gate,
    managed: one(params.managed) === "1",
    q: one(params.q).slice(0, 80),
    sort: SORTS.some((option) => option.id === sort) ? (sort as DirectorySort) : DEFAULT_QUERY.sort,
  };
}

/** The query string for a directory state, with defaults left out so a plain list has a plain URL. */
export function directoryParams(query: DirectoryQuery): string {
  const params = new URLSearchParams();
  if (query.gate !== DEFAULT_QUERY.gate) params.set("gate", query.gate);
  if (query.managed) params.set("managed", "1");
  if (query.q.trim()) params.set("q", query.q.trim());
  if (query.sort !== DEFAULT_QUERY.sort) params.set("sort", query.sort);
  return params.toString();
}

/** "40 apps, reviewed", "3 apps, Composio managed, matching goo". Read aloud when the list changes. */
export function resultLine(count: number, query: Pick<DirectoryQuery, "gate" | "managed" | "q">): string {
  const parts = [`${count} ${count === 1 ? "app" : "apps"}`];
  if (query.gate !== "all") parts.push(GATE_FILTERS.find((filter) => filter.id === query.gate)!.label.toLowerCase());
  if (query.managed) parts.push("Composio managed");
  if (query.q.trim()) parts.push(`matching ${query.q.trim()}`);
  return parts.join(", ");
}

/* ---------- Command search ---------- */

export type SearchResult = {
  /** "Did you mean" when a pasted URL or a name matches several apps equally. */
  heading: "In the library" | "Did you mean";
  apps: HomeApp[];
  /** What the research row offers to look up: the typed words, or the host of a pasted URL. */
  research: { label: string; query: string } | null;
};

const URL_LIKE = /:\/\/|^[^\s/]+\.[a-z]{2,}(?:[:/?#]|$)/i;

/** How well a typed key matches an app. Lower is better, null is no match. */
function rank(app: HomeApp, key: string): number | null {
  const name = fold(app.name);
  if (name === key || app.slug === key) return 0;
  if (name.startsWith(key)) return 1;
  if (name.split(/[^a-z0-9]+/).some((word) => word.startsWith(key))) return 2;
  if (name.includes(key) || app.slug.includes(key)) return 3;
  if (fold(app.provider).includes(key)) return 4;
  if ([host(app.website), host(app.developerPortal)].some((value) => value && value.includes(key))) return 5;
  return null;
}

/**
 * Library rows for a typed query, best first, then the research offer. The
 * resolver in lookup.ts decides what a pasted URL or an exact name means, so
 * the search and /generate agree on which app a query names.
 */
export function searchApps(input: string, apps: HomeApp[], limit = 6): SearchResult {
  const query = input.normalize("NFKC").trim().replace(/\s+/g, " ");
  if (!query) return { heading: "In the library", apps: [], research: null };

  const bySlug = new Map(apps.map((app) => [app.slug, app]));
  const resolved = resolveLookup(query, apps);
  const isUrl = URL_LIKE.test(query);
  // A pasted URL is searched and researched by its host, so "https://www.attio.com/pricing" reads "attio.com".
  const term = isUrl ? host(query.includes("://") ? query : `https://${query}`) || query : query;
  const key = fold(term);
  const ranked = apps
    .map((app) => ({ app, score: rank(app, key) }))
    .filter((entry): entry is { app: HomeApp; score: number } => entry.score !== null)
    .sort((a, b) => a.score - b.score || byName(a.app, b.app))
    .map((entry) => entry.app.slug);

  // Several apps behind one pasted host is a real question. Several names sharing typed letters is just typing.
  const choose = isUrl && resolved.kind === "ambiguous";
  const exact = resolved.kind === "match" ? [resolved.slug] : [];
  const candidates = resolved.kind === "ambiguous" ? resolved.candidates : [];
  const slugs = [...new Set(choose ? [...candidates, ...ranked] : [...exact, ...ranked, ...candidates])].slice(0, limit);
  return {
    heading: choose ? "Did you mean" : "In the library",
    apps: slugs.map((slug) => bySlug.get(slug)!),
    research: { label: isUrl ? term : `"${term}"`, query: term },
  };
}

/** Apps to suggest under the search bar: the first few candidates the library does not cover. */
export function researchSuggestions(candidates: string[], apps: HomeApp[], count = 3): string[] {
  return candidates.filter((candidate) => resolveLookup(candidate, apps).kind === "none").slice(0, count);
}
