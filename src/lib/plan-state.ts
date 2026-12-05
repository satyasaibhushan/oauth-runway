import { daysBetween, isIsoDate } from "@/lib/derive";

/**
 * Launch plan state and its URL encoding. The URL is the share format, and
 * localStorage holds the visitor's own plan in the same shape.
 *
 *   Plan:  /plan?a=gmail.1f.2,slack.3,hubspot&k=5&s=2026-12-06
 *   Guide: /g/gmail?p=1f.2&k=5&s=2026-12-06
 *
 * Each app entry is slug[.doneHex[.submittedDay[.a]]], hex lowercase. The
 * fourth segment `a` records that the developer confirmed the provider's
 * approval. Links made before it existed decode unchanged.
 */

export type PlanApp = {
  slug: string;
  /** bit i set means steps[i] is checked */
  done: number;
  /** days from `start` to the day the submit step was checked */
  submitted: number | null;
  /** The developer confirmed the provider approved the app. Only set once submitted. */
  approved?: boolean;
};

export type PlanState = {
  /** ISO date of the first checkmark. Null until then. */
  start: string | null;
  /** bitmask over the kit kinds, in KIT bit order */
  kit: number;
  apps: PlanApp[];
};

export const STORAGE_KEY = "runway.plan.v1";

export const EMPTY_PLAN: PlanState = { start: null, kit: 0, apps: [] };

const SLUG = /^[a-z0-9-]+$/;
const HEX = /^[0-9a-f]{1,8}$/;
const DAY = /^\d{1,4}$/;

/* ---------- One app entry ---------- */

export function encodeApp(app: PlanApp): string {
  if (app.submitted !== null && app.approved) return `${app.slug}.${app.done.toString(16)}.${app.submitted}.a`;
  if (app.submitted !== null) return `${app.slug}.${app.done.toString(16)}.${app.submitted}`;
  if (app.done) return `${app.slug}.${app.done.toString(16)}`;
  return app.slug;
}

/** Progress part only, as the guide's `p` param carries it: doneHex[.submittedDay[.a]]. */
export function encodeProgress(app: Pick<PlanApp, "done" | "submitted" | "approved">): string {
  return encodeApp({ slug: "x", done: app.done, submitted: app.submitted, approved: app.approved }).replace(/^x\.?/, "");
}

function decodeProgress(done: string | undefined, submitted: string | undefined, flag: string | undefined): Omit<PlanApp, "slug"> | null {
  if (done !== undefined && !HEX.test(done)) return null;
  if (submitted !== undefined && !DAY.test(submitted)) return null;
  if (flag !== undefined && (flag !== "a" || submitted === undefined)) return null;
  const progress: Omit<PlanApp, "slug"> = { done: done ? parseInt(done, 16) : 0, submitted: submitted !== undefined ? Number(submitted) : null };
  if (flag === "a") progress.approved = true;
  return progress;
}

export function decodeApp(entry: string): PlanApp | null {
  const [slug, done, submitted, flag, ...rest] = entry.trim().toLowerCase().split(".");
  if (!slug || !SLUG.test(slug) || rest.length) return null;
  const progress = decodeProgress(done, submitted, flag);
  return progress ? { slug, ...progress } : null;
}

/* ---------- Shared params ---------- */

function decodeKit(value: string | null): number {
  if (!value || !/^\d{1,3}$/.test(value)) return 0;
  return Number(value) & 0xff;
}

function decodeStart(value: string | null): string | null {
  return isIsoDate(value) ? value : null;
}

/** True when the params carry any plan state at all. */
export function hasPlanParams(params: URLSearchParams, mode: "plan" | "guide"): boolean {
  return params.has(mode === "plan" ? "a" : "p") || params.has("k") || params.has("s");
}

/* ---------- Plan page ---------- */

export function encodePlan(state: PlanState): URLSearchParams {
  const params = new URLSearchParams();
  if (state.apps.length) params.set("a", state.apps.map(encodeApp).join(","));
  if (state.kit) params.set("k", String(state.kit));
  if (state.start) params.set("s", state.start);
  return params;
}

export function decodePlan(params: URLSearchParams): PlanState {
  const seen = new Set<string>();
  const apps: PlanApp[] = [];
  for (const entry of (params.get("a") ?? "").split(",")) {
    if (!entry.trim()) continue;
    const app = decodeApp(entry);
    if (!app || seen.has(app.slug)) continue;
    seen.add(app.slug);
    apps.push(app);
  }
  return { start: decodeStart(params.get("s")), kit: decodeKit(params.get("k")), apps };
}

/* ---------- Guide page ---------- */

/** The params a guide page carries: its own app's progress plus the plan-wide kit and start. */
export function encodeGuide(state: PlanState, slug: string): URLSearchParams {
  const params = new URLSearchParams();
  const app = state.apps.find((entry) => entry.slug === slug);
  if (app && (app.done || app.submitted !== null)) params.set("p", encodeProgress(app));
  if (state.kit) params.set("k", String(state.kit));
  if (state.start) params.set("s", state.start);
  return params;
}

/** A one-app plan from a guide page's params. The app is present only when `p` is. */
export function decodeGuide(params: URLSearchParams, slug: string): PlanState {
  const raw = params.get("p");
  const parts = raw ? raw.toLowerCase().split(".") : [];
  const progress = raw && parts.length <= 3 ? decodeProgress(parts[0] || undefined, parts[1], parts[2]) : null;
  return {
    start: decodeStart(params.get("s")),
    kit: decodeKit(params.get("k")),
    apps: progress ? [{ slug, ...progress }] : [],
  };
}

/* ---------- Rules ---------- */

/**
 * Rule 4: progress that sets a bit past the guide's step count belongs to an
 * older version of the guide. Drop it and report the slug. Slugs with no
 * known step count are left alone.
 */
export function reconcile(state: PlanState, stepCounts: Record<string, number>): { state: PlanState; reset: string[] } {
  const reset: string[] = [];
  const apps = state.apps.map((app) => {
    const steps = stepCounts[app.slug];
    if (steps === undefined || app.done < 2 ** steps) return app;
    reset.push(app.slug);
    return { slug: app.slug, done: 0, submitted: null };
  });
  return { state: reset.length ? { ...state, apps } : state, reset };
}

/** The part of a plan a guide page shows, for comparing a shared link with the visitor's own plan. */
export function guideView(state: PlanState, slug: string): string {
  return encodeGuide(state, slug).toString();
}

export function samePlan(a: PlanState, b: PlanState): boolean {
  return encodePlan(a).toString() === encodePlan(b).toString();
}

/** Merge one app's progress (plus kit and start) from `from` into `into`, adding the app if needed. */
export function mergeGuide(into: PlanState, from: PlanState, slug: string): PlanState {
  const app = from.apps.find((entry) => entry.slug === slug) ?? { slug, done: 0, submitted: null };
  const exists = into.apps.some((entry) => entry.slug === slug);
  return {
    start: from.start ?? into.start,
    kit: from.kit,
    apps: exists ? into.apps.map((entry) => (entry.slug === slug ? app : entry)) : [...into.apps, app],
  };
}

/** Update one app, adding it to the plan if it is not there yet. */
export function updateApp(state: PlanState, slug: string, change: (app: PlanApp) => PlanApp): PlanState {
  const current = state.apps.find((entry) => entry.slug === slug) ?? { slug, done: 0, submitted: null };
  const next = change(current);
  const exists = state.apps.some((entry) => entry.slug === slug);
  return { ...state, apps: exists ? state.apps.map((entry) => (entry.slug === slug ? next : entry)) : [...state.apps, next] };
}

/**
 * Set the day an app's submit step was done. A date before the plan start
 * moves the start back and shifts every other app's submit day to match.
 */
export function setSubmitDate(state: PlanState, slug: string, iso: string): PlanState {
  if (!isIsoDate(iso)) return state;
  const start = state.start ?? iso;
  const offset = daysBetween(start, iso);
  if (offset >= 0) return updateApp({ ...state, start }, slug, (app) => ({ ...app, submitted: offset }));
  const shift = -offset;
  const apps = state.apps.map((app) => (app.submitted === null ? app : { ...app, submitted: app.submitted + shift }));
  return updateApp({ ...state, start: iso, apps }, slug, (app) => ({ ...app, submitted: 0 }));
}

/** Record or clear the developer's word that the provider approved the app. Needs a submit date. */
export function setApproved(state: PlanState, slug: string, approved: boolean): PlanState {
  return updateApp(state, slug, (app) => {
    if (app.submitted === null) return app;
    const next: PlanApp = { slug: app.slug, done: app.done, submitted: app.submitted };
    if (approved) next.approved = true;
    return next;
  });
}

export function removeApp(state: PlanState, slug: string): PlanState {
  return { ...state, apps: state.apps.filter((entry) => entry.slug !== slug) };
}

/* ---------- Storage ---------- */

export function parseStored(raw: string | null): PlanState | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<PlanState>;
    if (!value || !Array.isArray(value.apps)) return null;
    const apps = value.apps
      .filter((app): app is PlanApp => !!app && typeof app.slug === "string" && SLUG.test(app.slug) && Number.isInteger(app.done) && app.done >= 0)
      .map((app) => {
        const submitted = Number.isInteger(app.submitted) && app.submitted! >= 0 ? app.submitted : null;
        return submitted !== null && app.approved === true ? { slug: app.slug, done: app.done, submitted, approved: true } : { slug: app.slug, done: app.done, submitted };
      });
    return {
      start: decodeStart(typeof value.start === "string" ? value.start : null),
      kit: Number.isInteger(value.kit) ? (value.kit as number) & 0xff : 0,
      apps,
    };
  } catch {
    return null;
  }
}

/* ---------- Today ---------- */

/** Rule 5: today from the browser clock, unless `?demoDate=YYYY-MM-DD` overrides it. */
export function todayFrom(params: URLSearchParams, now: Date = new Date()): string {
  const demo = params.get("demoDate");
  if (isIsoDate(demo)) return demo;
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 10);
}

/** Rebuild a query string with new state params, keeping unrelated ones such as demoDate. */
export function withStateParams(current: URLSearchParams, next: URLSearchParams, mode: "plan" | "guide"): string {
  const merged = new URLSearchParams();
  const owned = new Set(mode === "plan" ? ["a", "k", "s"] : ["p", "k", "s"]);
  for (const [key, value] of current) if (!owned.has(key)) merged.append(key, value);
  for (const [key, value] of next) merged.set(key, value);
  // URLSearchParams escapes the commas and dots that make these links readable. Neither needs escaping in a query value.
  return merged.toString().replace(/%2C/gi, ",");
}
