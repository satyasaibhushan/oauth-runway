import { z } from "zod";
import { CUTOVER_IDS, actionableRequirement, calendarDay, cutoverChecks, daysBetween, isIsoDate, managedAvailable, rejectionTrap, resolveRoute, submitStepIndex, type ActiveGuide, type CutoverId } from "@/lib/derive";
import { Id, type Guide } from "@/lib/guide-schema";

export type AuthMode = "managed" | "custom";
export type Review =
  | { status: "none" }
  | { status: "waiting"; date: string }
  | { status: "changes_requested"; date: string; note?: string }
  | { status: "approved"; date: string | null; note?: string };

export type PlanApp = {
  slug: string;
  done: number;
  submitted: number | null;
  route?: string;
  auth?: AuthMode;
  review: Review;
  firstSubmitted?: string;
  rejectionReasonId?: string;
  cutoverDone?: CutoverId[];
  /** Locally saved route/auth preference for an app outside the stack. */
  inStack?: false;
  readyRequirements?: number[];
  acceptedRequirements?: number[];
  /** Compatibility for the current checklist and review status. */
  approved?: boolean;
};

export type PlanState = { start: string | null; kit: number; apps: PlanApp[] };

export const STORAGE_KEY = "runway.plan.v1";
export const EMPTY_PLAN: PlanState = { start: null, kit: 0, apps: [] };
export const MAX_SHARE_EXTENSION_BYTES = 16 * 1024;
export const SHARE_EXTENSION_ERROR = "Shorten the review notes before copying this share link.";

const SLUG = /^[a-z0-9-]+$/;
const HEX = /^[0-9a-f]{1,8}$/;
const DAY = /^\d{1,6}$/;
const Auth = z.enum(["managed", "custom"]);
const Note = z.string().refine((value) => !/[\p{Cc}\u2028\u2029]/u.test(value))
  .transform((value) => value.trim()).refine((value) => [...value].length <= 160);
const Day = z.iso.date().refine(isIsoDate);
const TerminalReview = z.discriminatedUnion("status", [
  z.object({ status: z.literal("approved"), date: Day.nullable(), note: Note.optional() }),
  z.object({ status: z.literal("changes_requested"), date: Day, note: Note.optional() }),
]);
type TerminalReview = z.infer<typeof TerminalReview>;
type Extras = Pick<PlanApp, "slug" | "route" | "auth" | "readyRequirements" | "acceptedRequirements" | "firstSubmitted" | "rejectionReasonId" | "cutoverDone"> & {
  review?: TerminalReview;
};
type Progress = Pick<PlanApp, "done" | "submitted" | "approved"> & { review?: Review };

export function emptyApp(slug: string): PlanApp {
  return { slug, done: 0, submitted: null, review: { status: "none" } };
}

export function stepChecked(done: number, index: number): boolean {
  return Number.isInteger(index) && index >= 0 && index < 32 && ((done >>> index) & 1) === 1;
}

function setBit(done: number, index: number, on: boolean): number {
  return (on ? done | (1 << index) : done & ~(1 << index)) >>> 0;
}

function withReview(app: PlanApp, review: Review): PlanApp {
  const next = { ...app, review };
  delete next.approved;
  if (review.status === "approved") next.approved = true;
  else delete next.cutoverDone;
  if (review.status !== "changes_requested") delete next.rejectionReasonId;
  return next;
}

function isApproved(app: Progress): boolean {
  return app.review ? app.review.status === "approved" : app.approved === true;
}

export function encodeApp(app: Progress & { slug: string }): string {
  const hex = (app.done >>> 0).toString(16);
  if (app.submitted !== null) return `${app.slug}.${hex}.${app.submitted}${isApproved(app) ? ".a" : ""}`;
  return app.done ? `${app.slug}.${hex}` : app.slug;
}

export function encodeProgress(app: Progress): string {
  return encodeApp({ ...app, slug: "x" }).replace(/^x\.?/, "");
}

function decodeProgress(done?: string, submitted?: string, flag?: string): Progress | null {
  if (done !== undefined && !HEX.test(done)) return null;
  return {
    done: done ? parseInt(done, 16) : 0,
    submitted: submitted !== undefined && DAY.test(submitted) ? Number(submitted) : null,
    ...(flag === "a" && submitted !== undefined && DAY.test(submitted) ? { approved: true } : {}),
  };
}

/** Decode the base segments. The plan start is applied separately. */
export function decodeApp(entry: string): (Progress & { slug: string }) | null {
  const [slug, done, submitted, flag, ...rest] = entry.trim().toLowerCase().split(".");
  if (!slug || !SLUG.test(slug) || rest.length) return null;
  const progress = decodeProgress(done, submitted, flag);
  return progress ? { slug, ...progress } : null;
}

function indices(value: unknown): number[] | undefined {
  if (!Array.isArray(value)) return;
  const sorted = [...new Set(value.filter((index): index is number => Number.isSafeInteger(index) && index >= 0))]
    .sort((a, b) => a - b);
  return sorted.length ? sorted : undefined;
}

function terminal(value: unknown): TerminalReview | undefined {
  if (!value || typeof value !== "object") return;
  const { note, ...decision } = value as Record<string, unknown>;
  const parsed = TerminalReview.safeParse(decision);
  if (!parsed.success) return;
  const validNote = Note.safeParse(note);
  return { ...parsed.data, ...(validNote.success && validNote.data ? { note: validNote.data } : {}) };
}

function cutoverIds(value: unknown): CutoverId[] | undefined {
  if (!Array.isArray(value)) return;
  const selected = CUTOVER_IDS.filter((id) => value.includes(id));
  return selected.length ? selected : undefined;
}

function extras(raw: unknown): Extras | undefined {
  if (!raw || typeof raw !== "object") return;
  const { slug, route, auth, review, readyRequirements, acceptedRequirements, firstSubmitted, rejectionReasonId, cutoverDone } = raw as Record<string, unknown>;
  if (typeof slug !== "string" || !SLUG.test(slug)) return;
  return {
    slug,
    route: Id.safeParse(route).data,
    auth: Auth.safeParse(auth).data,
    review: terminal(review),
    readyRequirements: indices(readyRequirements),
    acceptedRequirements: indices(acceptedRequirements),
    firstSubmitted: Day.safeParse(firstSubmitted).data,
    rejectionReasonId: Id.safeParse(rejectionReasonId).data,
    cutoverDone: cutoverIds(cutoverDone),
  };
}

export function shareExtensionFits(params: URLSearchParams): boolean {
  return new TextEncoder().encode(params.get("v") ?? "").length <= MAX_SHARE_EXTENSION_BYTES;
}

function readExtras(params: URLSearchParams): Map<string, Extras> {
  const result = new Map<string, Extras>();
  if (!params.has("v") || !shareExtensionFits(params)) return result;
  try {
    const raw: unknown = JSON.parse(params.get("v")!);
    if (Array.isArray(raw)) {
      for (const value of raw) {
        const entry = extras(value);
        if (entry && !result.has(entry.slug) && Object.values(entry).slice(1).some((field) => field !== undefined)) {
          result.set(entry.slug, entry);
        }
      }
    }
  } catch {
    // The base progress is independently readable.
  }
  return result;
}

function writeExtras(params: URLSearchParams, apps: PlanApp[]) {
  const entries = apps.map(extras).filter((entry): entry is Extras => entry !== undefined)
    .filter((entry) => Object.values(entry).slice(1).some((field) => field !== undefined));
  if (entries.length) params.set("v", JSON.stringify(entries));
}

export function submittedDate(start: string | null, app: Pick<PlanApp, "submitted">): string | null {
  return isIsoDate(start) && app.submitted !== null && app.submitted >= 0 ? calendarDay(start, app.submitted) : null;
}

function normalize(app: Progress & { slug: string }, start: string | null, extension?: Extras): PlanApp {
  const date = submittedDate(start, app);
  const decision = extension?.review;
  const review: Review = !date ? { status: "none" }
    : decision && (decision.date === null || decision.date >= date) ? decision
    : app.approved === true ? { status: "approved", date: null }
    : { status: "waiting", date };
  const accepted = review.status === "none" ? undefined : extension?.acceptedRequirements;
  const ready = indices([...(extension?.readyRequirements ?? []), ...(accepted ?? [])]);
  return withReview({
    slug: app.slug,
    done: app.done,
    submitted: date ? app.submitted : null,
    ...(extension?.route ? { route: extension.route } : {}),
    ...(extension?.auth ? { auth: extension.auth } : {}),
    ...(ready ? { readyRequirements: ready } : {}),
    ...(accepted ? { acceptedRequirements: accepted } : {}),
    ...(date && extension?.firstSubmitted && extension.firstSubmitted <= date ? { firstSubmitted: extension.firstSubmitted } : {}),
    ...(review.status === "changes_requested" && extension?.rejectionReasonId ? { rejectionReasonId: extension.rejectionReasonId } : {}),
    ...(review.status === "approved" && extension?.cutoverDone ? { cutoverDone: extension.cutoverDone } : {}),
    review,
  }, review);
}

function decodeKit(value: string | null): number {
  return value && /^\d{1,3}$/.test(value) ? Number(value) & 0xff : 0;
}

function decodeStart(value: string | null): string | null {
  return isIsoDate(value) ? value : null;
}

export function hasPlanParams(params: URLSearchParams, mode: "plan" | "guide"): boolean {
  return params.has(mode === "plan" ? "a" : "p") || params.has("k") || params.has("s") || params.has("v");
}

/** A route permalink is a starting choice. A progress link owns its own route. */
export function requestedGuideRoute(guide: Guide, params: URLSearchParams): string | undefined {
  if (hasPlanParams(params, "guide")) return;
  const route = params.get("route");
  if (route === "default" || guide.routes?.some(({ id }) => id === route)) return route ?? undefined;
}

function writeSharedParams(params: URLSearchParams, state: PlanState, apps: PlanApp[]): URLSearchParams {
  if (state.kit) params.set("k", String(state.kit));
  if (state.start) params.set("s", state.start);
  writeExtras(params, apps);
  return params;
}

export function stackApps(state: PlanState): PlanApp[] {
  return state.apps.filter((app) => app.inStack !== false);
}

export function encodePlan(state: PlanState): URLSearchParams {
  const params = new URLSearchParams();
  const apps = stackApps(state);
  if (apps.length) params.set("a", apps.map(encodeApp).join(","));
  return writeSharedParams(params, state, apps);
}

export function decodePlan(params: URLSearchParams): PlanState {
  const start = decodeStart(params.get("s"));
  const extensions = readExtras(params);
  const apps = new Map<string, PlanApp>();
  for (const entry of (params.get("a") ?? "").split(",")) {
    const base = decodeApp(entry);
    if (base && !apps.has(base.slug)) apps.set(base.slug, normalize(base, start, extensions.get(base.slug)));
  }
  return { start, kit: decodeKit(params.get("k")), apps: [...apps.values()] };
}

export function encodeGuide(state: PlanState, slug: string): URLSearchParams {
  const params = new URLSearchParams();
  const app = state.apps.find((entry) => entry.slug === slug);
  if (app && (app.done || app.submitted !== null)) params.set("p", encodeProgress(app));
  return writeSharedParams(params, state, app ? [app] : []);
}

export function decodeGuide(params: URLSearchParams, slug: string): PlanState {
  const parts = (params.get("p") ?? "").toLowerCase().split(".");
  const base = parts.length <= 3 && parts[0] ? decodeProgress(parts[0], parts[1], parts[2]) : null;
  const extension = readExtras(params).get(slug);
  const start = decodeStart(params.get("s"));
  const app = base || extension ? normalize({ ...emptyApp(slug), ...base }, start, extension) : null;
  return { start, kit: decodeKit(params.get("k")), apps: app ? [app] : [] };
}

export function guideView(state: PlanState, slug: string): string {
  return encodeGuide(state, slug).toString();
}

export function samePlan(a: PlanState, b: PlanState): boolean {
  return encodePlan(a).toString() === encodePlan(b).toString();
}

export function planRoute(guide: Guide, app?: PlanApp): ActiveGuide {
  const requested = app?.route ?? (app && (app.done || app.submitted !== null) ? "default" : undefined);
  const known = requested === undefined || guide.routes?.some((route) => route.id === requested);
  return resolveRoute(guide, known ? requested : "default");
}

export function planAuth(active: ActiveGuide, app: Pick<PlanApp, "auth">): { mode: AuthMode; reason?: string } {
  if (app.auth !== "managed") return { mode: "custom" };
  return managedAvailable(active) ? { mode: "managed" }
    : { mode: "custom", reason: active.route?.managedBridgeNote ?? "Managed authorization is unavailable for this route." };
}

/** Project a route landing in memory until the visitor makes a change. */
export function previewGuideRoute(state: PlanState, guide: Guide, route?: string): PlanState {
  if (route === undefined) return state;
  const app = state.apps.find(({ slug }) => slug === guide.slug);
  const active = planRoute(guide, app);
  if (app && active.routeId === route) return state;
  if (!app && active.routeId === route) return updateApp(state, guide.slug, (entry) => ({ ...entry, route, inStack: false }));
  return reducePlan(state, active, { type: "selectRoute", route }, "");
}

export function reconcile(state: PlanState, stepCounts: Record<string, number>, guides: ReadonlyMap<string, Guide> = new Map()):
  { state: PlanState; reset: string[]; verifySubmission: string[] } {
  const reset: string[] = [];
  const verifySubmission: string[] = [];
  const own = new Map<string, PlanApp>();
  for (const app of state.apps) {
    const guide = guides.get(app.slug);
    const steps = guide?.steps.length ?? stepCounts[app.slug];
    let next = app;
    if (app.route && app.route !== "default" && guide && !guide.routes?.some((route) => route.id === app.route)) reset.push(app.slug);
    if (steps !== undefined && app.done >= 2 ** steps) {
      reset.push(app.slug);
      next = { ...clearSubmission(next), done: 0 };
    }
    if (guide) {
      const active = planRoute(guide, next);
      const ready = next.readyRequirements?.filter((index) => index < guide.requirements.length);
      const accepted = next.acceptedRequirements?.filter((index) => active.requirements.some((item) => item.index === index));
      if (ready?.length !== next.readyRequirements?.length || accepted?.length !== next.acceptedRequirements?.length) {
        next = { ...next, readyRequirements: indices(ready), acceptedRequirements: indices(accepted) };
      }
      if (next.auth === "managed" && !managedAvailable(active)) next = { ...next, auth: "custom" };
      if (!next.route && next.submitted !== null && (guide.slug === "jira" || guide.slug === "neon")) {
        const submit = submitStepIndex(active);
        if (submit !== null && !stepChecked(next.done, submit)) {
          next = clearSubmission(next);
          reset.push(app.slug);
        } else if (guide.steps.some((_, index) => index !== submit && stepChecked(next.done, index) &&
          (guide.slug === "jira" ? guide.steps[index].id === "authorize-flow" : guide.steps[index].id === "api-key-fallback"))) {
          verifySubmission.push(app.slug);
        }
      }
    }
    own.set(app.slug, next);
  }
  const apps = [...own.values()];
  return { state: apps.every((app, index) => app === state.apps[index]) && apps.length === state.apps.length ? state : { ...state, apps }, reset: [...new Set(reset)], verifySubmission };
}

export function mergeGuide(into: PlanState, from: PlanState, slug: string): PlanState {
  const start = [into.start, from.start].filter(isIsoDate).sort()[0] ?? null;
  const incoming = from.apps.find((entry) => entry.slug === slug) ?? emptyApp(slug);
  const rebase = (app: PlanApp, oldStart: string | null) => {
    const date = submittedDate(oldStart, app);
    return date && start ? { ...app, submitted: daysBetween(start, date) } : clearSubmission(app);
  };
  const app = rebase(incoming, from.start);
  delete app.inStack;
  const apps = into.apps.map((entry) => entry.slug === slug ? app : rebase(entry, into.start));
  if (!into.apps.some((entry) => entry.slug === slug)) apps.push(app);
  return { start, kit: into.kit | from.kit, apps };
}

export function updateApp(state: PlanState, slug: string, change: (app: PlanApp) => PlanApp): PlanState {
  const index = state.apps.findIndex((entry) => entry.slug === slug);
  const app = change(state.apps[index] ?? emptyApp(slug));
  if (index >= 0 && app === state.apps[index]) return state;
  return { ...state, apps: index < 0 ? [...state.apps, app] : state.apps.map((entry, position) => position === index ? app : entry) };
}

function placeSubmission(state: PlanState, slug: string, iso: string, change: (app: PlanApp, offset: number) => PlanApp): PlanState {
  const start = isIsoDate(state.start) ? state.start : iso;
  const nextStart = start < iso ? start : iso;
  const shift = daysBetween(nextStart, start);
  const apps = shift ? state.apps.map((app) => app.submitted === null ? app : { ...app, submitted: app.submitted + shift }) : state.apps;
  return updateApp({ ...state, start: nextStart, apps }, slug, (app) => change(app, daysBetween(nextStart, iso)));
}

/** Date editor used by the existing UI. */
export function setSubmitDate(state: PlanState, slug: string, date: string): PlanState {
  if (!isIsoDate(date)) return state;
  const app = state.apps.find((entry) => entry.slug === slug);
  const decision = terminal(app?.review);
  if (decision?.date && decision.date < date) return state;
  const previous = app && submittedDate(state.start, app);
  const original = app?.firstSubmitted;
  return placeSubmission(state, slug, date, (entry, offset) => withReview({
    ...entry, submitted: offset,
    ...(original && { firstSubmitted: original === previous || original > date ? date : original }),
  }, decision ?? { status: "waiting", date }));
}

export function setApproved(state: PlanState, slug: string, approved: boolean): PlanState {
  const app = state.apps.find((entry) => entry.slug === slug);
  const date = app && submittedDate(state.start, app);
  if (!date) return state;
  return updateApp(state, slug, (entry) => withReview(entry, approved ?
    (entry.review.status === "approved" ? entry.review : { status: "approved", date: null }) : { status: "waiting", date }));
}

export function removeApp(state: PlanState, slug: string): PlanState {
  return { ...state, apps: state.apps.filter((entry) => entry.slug !== slug) };
}

function clearSubmission(app: PlanApp): PlanApp {
  const next = withReview({ ...app, submitted: null }, { status: "none" });
  delete next.acceptedRequirements;
  delete next.firstSubmitted;
  return next;
}

export type PlanAction =
  | { type: "selectRoute"; route: string }
  | { type: "selectAuth"; auth: AuthMode }
  | { type: "toggleStep"; index: number; checked: boolean }
  | { type: "toggleCutover"; id: CutoverId; checked: boolean }
  | { type: "recordSubmission" | "editSubmissionDate" | "resubmit"; date: string }
  | { type: "recordChangesRequested" | "markApproved"; date: string; note?: string; rejectionReasonId?: string; requirementIndex?: number; reopenStepIndex?: number; reopenRequirementIndex?: number }
  | { type: "undoSubmission" | "clearDecision" }
  | { type: "toggleReadyRequirement" | "toggleAcceptedRequirement"; index: number; checked: boolean };

export function reducePlan(state: PlanState, active: ActiveGuide, action: PlanAction, today: string): PlanState {
  const slug = active.base.slug;
  const app: PlanApp = state.apps.find((entry) => entry.slug === slug) ?? { ...emptyApp(slug), inStack: false };
  const date = submittedDate(state.start, app);
  const submit = submitStepIndex(active);
  const put = (next: PlanApp, route = active.routeId, start = state.start) => {
    const entry = { ...next, route };
    if (entry.done || entry.submitted !== null || entry.readyRequirements?.length) delete entry.inStack;
    return updateApp({ ...state, start }, slug, () => entry);
  };
  const validDay = (value: string) => isIsoDate(today) && isIsoDate(value) && value <= today;
  const isStep = (index: number) => index >= 0 && index < 32 && active.steps.some((item) => item.index === index);
  const listToggle = (values: number[] | undefined, index: number, checked: boolean) =>
    indices(checked ? [...(values ?? []), index] : values?.filter((item) => item !== index));

  switch (action.type) {
    case "selectRoute": {
      if (action.route !== "default" && !active.base.routes?.some((route) => route.id === action.route)) return state;
      const target = resolveRoute(active.base, action.route);
      if (target.routeId === active.routeId && (!app.route || app.route === target.routeId)) return state;
      const targetSubmit = submitStepIndex(target);
      const done = target.steps.reduce((mask, { index }) =>
        index !== submit && index !== targetSubmit && isStep(index) && stepChecked(app.done, index) ? setBit(mask, index, true) : mask, 0);
      const readyRequirements = indices(app.readyRequirements?.filter((index) =>
        active.requirements.some((item) => item.index === index) && target.requirements.some((item) => item.index === index)));
      return put({ ...clearSubmission(app), auth: "custom", done, readyRequirements }, target.routeId);
    }
    case "selectAuth": {
      if (action.auth === planAuth(active, app).mode || (action.auth === "managed" && !managedAvailable(active))) return state;
      return put({ ...app, auth: action.auth });
    }
    case "toggleStep":
      if (!isStep(action.index) || action.index === submit || stepChecked(app.done, action.index) === action.checked) return state;
      return put({ ...app, done: setBit(app.done, action.index, action.checked) }, active.routeId,
        state.start ?? (action.checked && isIsoDate(today) ? today : null));
    case "toggleCutover": {
      if (app.review.status !== "approved" || !cutoverChecks(active).some(({ id }) => id === action.id)) return state;
      const cutoverDone = CUTOVER_IDS.filter((id) => id === action.id ? action.checked : app.cutoverDone?.includes(id));
      return put({ ...app, cutoverDone: cutoverDone.length ? cutoverDone : undefined });
    }
    case "recordSubmission":
    case "resubmit":
    case "editSubmissionDate": {
      if (submit === null || !validDay(action.date)) return state;
      const decision = terminal(app.review);
      if (action.type === "recordSubmission" && date) return state;
      if (action.type === "resubmit" && (!date || app.review.status !== "changes_requested" || action.date < app.review.date)) return state;
      if (action.type === "editSubmissionDate" && (!date || (decision?.date && action.date > decision.date))) return state;
      const keep = action.type === "editSubmissionDate";
      const original = app.firstSubmitted ?? date;
      const firstSubmitted = keep && (!original || original === date || action.date < original)
        ? action.date : original ?? action.date;
      return placeSubmission(state, slug, action.date, (entry, offset) =>
        withReview({
          ...(keep ? entry : clearSubmission(entry)),
          route: active.routeId,
          inStack: undefined,
          done: setBit(entry.done, submit, true),
          submitted: offset,
          firstSubmitted,
        }, (keep && decision) || { status: "waiting", date: action.date }));
    }
    case "undoSubmission":
      if (!date) return state;
      return put({ ...clearSubmission(app), done: submit === null ? app.done : setBit(app.done, submit, false) });
    case "recordChangesRequested":
    case "markApproved": {
      const note = Note.optional().safeParse(action.note);
      if (!date || !validDay(action.date) || action.date < date || !note.success) return state;
      if (action.type === "recordChangesRequested" && app.review.status === "approved") return state;
      if (action.type === "markApproved" && app.review.status === "changes_requested") return state;
      const status = action.type === "markApproved" ? "approved" : "changes_requested";
      const next = withReview(app, { status, date: action.date, ...(note.data ? { note: note.data } : {}) });
      if (status === "changes_requested") {
        const reason = Id.safeParse(action.rejectionReasonId).data;
        if (reason) next.rejectionReasonId = reason;
        else delete next.rejectionReasonId;
        if (action.requirementIndex !== undefined) {
          next.acceptedRequirements = listToggle(app.acceptedRequirements, action.requirementIndex, false);
        }
        const reopenRequirement = action.reopenRequirementIndex;
        if (reopenRequirement !== undefined && active.requirements.some(({ index }) => index === reopenRequirement)) {
          next.readyRequirements = listToggle(app.readyRequirements, reopenRequirement, false);
          next.acceptedRequirements = listToggle(next.acceptedRequirements, reopenRequirement, false);
        }
        const reopen = action.reopenStepIndex;
        if (reopen !== undefined && reopen !== submit && isStep(reopen)) next.done = setBit(app.done, reopen, false);
      }
      return put(next);
    }
    case "clearDecision":
      if (!date || !terminal(app.review)) return state;
      return put(withReview({ ...app, acceptedRequirements: undefined }, { status: "waiting", date }));
    case "toggleReadyRequirement":
    case "toggleAcceptedRequirement": {
      const target = active.requirements.find((item) => item.index === action.index);
      if (!target || !actionableRequirement(target.requirement)) return state;
      if (action.type === "toggleReadyRequirement") return put({
        ...app,
        readyRequirements: listToggle(app.readyRequirements, action.index, action.checked),
        acceptedRequirements: action.checked ? app.acceptedRequirements : listToggle(app.acceptedRequirements, action.index, false),
      });
      if (!date || app.review.status === "none") return state;
      return put({
        ...app,
        readyRequirements: action.checked ? listToggle(app.readyRequirements, action.index, true) : app.readyRequirements,
        acceptedRequirements: listToggle(app.acceptedRequirements, action.index, action.checked),
      });
    }
  }
}

export function requirementReadiness(active: ActiveGuide, app: PlanApp) {
  const requirements = active.requirements.filter(({ requirement }) => actionableRequirement(requirement));
  const missing = requirements.filter(({ index }) => !app.readyRequirements?.includes(index));
  return {
    total: requirements.length,
    ready: requirements.length - missing.length,
    accepted: requirements.filter(({ index }) => app.acceptedRequirements?.includes(index)).length,
    unresolvedHighRisk: missing.filter(({ index }) => rejectionTrap(active, index)),
  };
}

export function parseStored(raw: string | null, legacyValue?: (key: string) => string | null): PlanState | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as { start?: string; kit?: number; apps?: unknown[] } | null;
    if (!value || !Array.isArray(value.apps)) return null;
    const start = typeof value.start === "string" ? decodeStart(value.start) : null;
    const apps = new Map<string, PlanApp>();
    for (const entry of value.apps) {
      const extension = extras(entry);
      if (!extension || apps.has(extension.slug)) continue;
      const app = entry as Partial<PlanApp>;
      if (!Number.isSafeInteger(app.done) || app.done! < 0) continue;
      const offset = Number.isSafeInteger(app.submitted) ? app.submitted! : null;
      const date = submittedDate(start, { submitted: offset });
      if (legacyValue && date) {
        const key = `${extension.slug}.${extension.route ?? "default"}`;
        if (extension.review?.status === "changes_requested" && !extension.rejectionReasonId) {
          extension.rejectionReasonId = Id.safeParse(legacyValue(`runway.feedback.${key}.${date}`)).data;
        }
        if ((extension.review?.status === "approved" || app.approved) && !extension.cutoverDone) {
          extension.cutoverDone = cutoverIds(legacyValue(`runway.cutover.${key}.${extension.review?.date ?? date}`)?.split(","));
        }
      }
      const normalized = normalize({
        slug: extension.slug, done: app.done!, submitted: offset, approved: app.approved === true,
      }, start, extension);
      if (app.inStack === false && !normalized.done && normalized.submitted === null && !normalized.readyRequirements?.length) normalized.inStack = false;
      apps.set(extension.slug, normalized);
    }
    return { start, kit: Number.isInteger(value.kit) ? value.kit! & 0xff : 0, apps: [...apps.values()] };
  } catch {
    return null;
  }
}

export function todayFrom(params: URLSearchParams, now: Date = new Date()): string {
  const demo = params.get("demoDate");
  if (isIsoDate(demo)) return demo;
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 10);
}

export function withStateParams(current: URLSearchParams, next: URLSearchParams, mode: "plan" | "guide"): string {
  const merged = new URLSearchParams(current);
  for (const key of [mode === "plan" ? "a" : "p", "k", "s", "v"]) merged.delete(key);
  for (const [key, value] of next) merged.set(key, value);
  return merged.toString().split("&").map((field) => field.startsWith("a=") ? field.replace(/%2C/gi, ",") : field).join("&");
}
