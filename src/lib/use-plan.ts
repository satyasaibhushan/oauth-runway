"use client";

import type { Guide } from "@/lib/guide-schema";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  EMPTY_PLAN,
  STORAGE_KEY,
  decodeGuide,
  decodePlan,
  encodeGuide,
  encodePlan,
  guideView,
  hasPlanParams,
  mergeGuide,
  parseStored,
  previewGuideRoute,
  reconcile,
  requestedGuideRoute,
  samePlan,
  stackApps,
  todayFrom,
  withStateParams,
  SHARE_EXTENSION_ERROR,
  shareExtensionFits,
  type PlanState,
} from "@/lib/plan-state";

/** Fired on window after this tab writes the plan, so the header count updates without a reload. */
export const PLAN_EVENT = "runway:plan";

export type PlanMode = { kind: "plan"; stepCounts: Record<string, number> } | {
  kind: "guide"; slug: string; stepCount: number; guide?: Guide;
  workbench?: { route?: string };
};

let memoryPlan: PlanState | undefined;

export function readStoredPlan(): PlanState {
  if (memoryPlan) return memoryPlan;
  try {
    const storage = window.localStorage;
    const legacyKeys: string[] = [];
    const plan = parseStored(storage.getItem(STORAGE_KEY), (key) => {
      const value = storage.getItem(key);
      if (value !== null) legacyKeys.push(key);
      return value;
    }) ?? EMPTY_PLAN;
    if (legacyKeys.length) {
      try {
        storage.setItem(STORAGE_KEY, JSON.stringify(plan));
        for (const key of legacyKeys) storage.removeItem(key);
      } catch { /* Use the migrated progress for this visit. */ }
    }
    return plan;
  } catch {
    return EMPTY_PLAN;
  }
}

function writeStoredPlan(state: PlanState) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    memoryPlan = undefined;
  } catch {
    memoryPlan = state;
  }
  window.dispatchEvent(new Event(PLAN_EVENT));
}

/** Share controls call this before copying the current progress URL. */
export function sharePlanHref(href: string): string {
  if (!shareExtensionFits(new URL(href).searchParams)) throw new RangeError(SHARE_EXTENSION_ERROR);
  return href;
}

function writeUrl(state: PlanState, mode: PlanMode) {
  const current = new URLSearchParams(window.location.search);
  const next = mode.kind === "plan" ? encodePlan(state) : encodeGuide(state, mode.slug);
  if (mode.kind === "guide" && mode.workbench && next.has("v")) {
    const route = state.apps.find(({ slug }) => slug === mode.slug)?.route;
    if (route) current.set("route", route);
  }
  const query = withStateParams(current, next, mode.kind);
  const url = `${window.location.pathname}${query ? `?${query}` : ""}${window.location.hash}`;
  window.history.replaceState(window.history.state, "", url);
}

export type UsePlan = {
  /** False until the browser state has been read. Render the empty plan until then. */
  ready: boolean;
  /** The state the page shows: a shared link's state, or the visitor's own plan. */
  state: PlanState;
  /** True while the page shows progress from a link that differs from the visitor's own plan. */
  shared: boolean;
  routePreview: boolean;
  hasStoredGuide: boolean;
  /** Slugs whose progress was dropped because the guide changed after the link was made. */
  reset: string[];
  verifySubmission: string[];
  /** ISO date for "today", from the clock or ?demoDate. Null before `ready`. */
  today: string | null;
  update: (change: (state: PlanState) => PlanState) => void;
  /** Make the shared link's state the visitor's own plan. */
  adopt: () => void;
  dismissReset: () => void;
  reconcileGuides: (guides: Guide[]) => void;
};

/**
 * Reads the plan from the URL, else localStorage, and writes every change to
 * both with history.replaceState. A link whose state differs from the
 * visitor's own plan is shown as shared and changes stay in the URL until
 * the visitor adopts it.
 */
export function usePlan(mode: PlanMode): UsePlan {
  const [own, setOwn] = useState<PlanState>(EMPTY_PLAN);
  const [sharedState, setSharedState] = useState<PlanState | null>(null);
  const [landingRoute, setLandingRoute] = useState(mode.kind === "guide" ? mode.workbench?.route : undefined);
  const [routePreview, setRoutePreview] = useState(false);
  const [ready, setReady] = useState(false);
  const [today, setToday] = useState<string | null>(null);
  const guidesRef = useRef(new Map<string, Guide>());
  const [reset, setReset] = useState<string[]>([]);
  const [verifySubmission, setVerifySubmission] = useState<string[]>([]);
  const showingShared = useRef(false);
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const stepCounts = useMemo(
    () => (mode.kind === "plan" ? mode.stepCounts : { [mode.slug]: mode.stepCount }),
    // A stable key keeps this from re-running when callers pass a fresh object each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [JSON.stringify(mode)],
  );

  useEffect(() => {
    const current = modeRef.current;
    if (current.kind === "guide" && current.guide) guidesRef.current.set(current.slug, current.guide);
    const params = new URLSearchParams(window.location.search);
    const syncToday = () => setToday(todayFrom(params));
    syncToday();
    const clock = current.kind === "guide" && current.workbench ? window.setInterval(syncToday, 30_000) : undefined;

    const cached = readStoredPlan();
    const stored = reconcile(cached, stepCounts, guidesRef.current);
    let dropped = stored.reset;
    let verify = stored.verifySubmission;
    const ownPlan = stored.state;
    if (ownPlan !== cached && dropped.length && !hasPlanParams(params, current.kind)) writeStoredPlan(ownPlan);

    const route = current.kind === "guide" && current.workbench && current.guide ? requestedGuideRoute(current.guide, params) : undefined;
    setLandingRoute(route);
    setRoutePreview(false);
    setSharedState(null);
    showingShared.current = false;
    if (hasPlanParams(params, current.kind)) {
      const fromUrl = reconcile(current.kind === "plan" ? decodePlan(params) : decodeGuide(params, current.slug), stepCounts, guidesRef.current);
      dropped = [...new Set([...dropped, ...fromUrl.reset])];
      const differs = current.kind === "plan" ? !samePlan(fromUrl.state, ownPlan) : guideView(fromUrl.state, current.slug) !== guideView(ownPlan, current.slug);
      if (differs) {
        showingShared.current = true;
        setSharedState(fromUrl.state);
        verify = fromUrl.verifySubmission;
        if (fromUrl.reset.length) writeUrl(fromUrl.state, current);
      } else {
        writeUrl(ownPlan, current);
      }
    } else if (route && current.kind === "guide" && current.guide) {
      const preview = previewGuideRoute(ownPlan, current.guide, route);
      const saved = ownPlan.apps.find(({ slug }) => slug === current.slug);
      if (preview !== ownPlan && saved?.submitted != null) {
        showingShared.current = true;
        setSharedState(preview);
        setRoutePreview(true);
      }
    } else {
      writeUrl(ownPlan, current);
    }

    setOwn(ownPlan);
    setReset(dropped);
    setVerifySubmission(verify);
    setReady(true);

    // Another tab, or another component in this tab, changed the stored plan.
    const sync = () => setOwn(reconcile(readStoredPlan(), stepCounts, guidesRef.current).state);
    const onStorage = (event: StorageEvent) => {
      if (event.key !== STORAGE_KEY) return;
      memoryPlan = undefined;
      const result = reconcile(parseStored(event.newValue) ?? EMPTY_PLAN, stepCounts, guidesRef.current);
      setOwn(result.state);
      if (!showingShared.current) {
        setReset(result.reset);
        setVerifySubmission(result.verifySubmission);
        if (!route || hasPlanParams(new URLSearchParams(window.location.search), current.kind)) writeUrl(result.state, modeRef.current);
      }
    };
    window.addEventListener("storage", onStorage);
    window.addEventListener(PLAN_EVENT, sync);
    return () => {
      window.clearInterval(clock);
      window.removeEventListener("storage", onStorage);
      window.removeEventListener(PLAN_EVENT, sync);
    };
  }, [stepCounts]);

  const update = useCallback(
    (change: (state: PlanState) => PlanState) => {
      const current = modeRef.current;
      if (sharedState) {
        const next = change(sharedState);
        setSharedState(next);
        writeUrl(next, current);
        return;
      }
      const stored = reconcile(readStoredPlan(), stepCounts, guidesRef.current).state;
      const view = current.kind === "guide" && current.guide ? previewGuideRoute(stored, current.guide, landingRoute) : stored;
      const next = change(view);
      // Another tab may have recorded a submission since this route was opened.
      if (current.kind === "guide" && view !== stored && stored.apps.some((app) => app.slug === current.slug && app.submitted !== null)) {
        showingShared.current = true;
        setRoutePreview(true);
        setSharedState(next);
        writeUrl(next, current);
        return;
      }
      setLandingRoute(undefined);
      setOwn(next);
      writeStoredPlan(next);
      writeUrl(next, current);
    },
    [landingRoute, sharedState, stepCounts],
  );

  const adopt = useCallback(() => {
    if (!sharedState) return;
    const current = modeRef.current;
    const next = current.kind === "plan" ? sharedState : mergeGuide(readStoredPlan(), sharedState, current.slug);
    showingShared.current = false;
    setSharedState(null);
    setRoutePreview(false);
    setLandingRoute(undefined);
    setOwn(next);
    writeStoredPlan(next);
    writeUrl(next, current);
  }, [sharedState]);

  const reconcileGuides = useCallback((guides: Guide[]) => {
    if (!guides.some((guide) => guidesRef.current.get(guide.slug) !== guide)) return;
    for (const guide of guides) guidesRef.current.set(guide.slug, guide);
    const stored = readStoredPlan();
    const ownResult = reconcile(stored, stepCounts, guidesRef.current);
    const sharedResult = sharedState && reconcile(sharedState, stepCounts, guidesRef.current);
    setOwn(ownResult.state);
    if (sharedResult && sharedResult.state !== sharedState) {
      setSharedState(sharedResult.state);
      writeUrl(sharedResult.state, modeRef.current);
    }
    if (!sharedResult && ownResult.state !== stored) {
      writeStoredPlan(ownResult.state);
      writeUrl(ownResult.state, modeRef.current);
    }
    setVerifySubmission(sharedResult ? sharedResult.verifySubmission : ownResult.verifySubmission);
    const notices = [...ownResult.reset, ...(sharedResult?.reset ?? [])];
    if (notices.length) setReset((previous) => [...new Set([...previous, ...notices])]);
  }, [sharedState, stepCounts]);

  const dismissReset = useCallback(() => setReset([]), []);

  const view = mode.kind === "guide" && mode.guide ? previewGuideRoute(own, mode.guide, landingRoute) : own;
  const hasStoredGuide = mode.kind === "guide" && stackApps(own).some(({ slug }) => slug === mode.slug);
  return { ready, state: sharedState ?? view, shared: sharedState !== null, routePreview, hasStoredGuide, reset, verifySubmission, today, update, adopt, dismissReset, reconcileGuides };
}

/** Number of apps in the visitor's stored plan, live. For the header. */
export function useStoredPlanCount(): number {
  const [count, setCount] = useState(0);
  useEffect(() => {
    const sync = () => setCount(stackApps(readStoredPlan()).length);
    sync();
    const onStorage = (event: StorageEvent) => {
      if (event.key === STORAGE_KEY) sync();
    };
    window.addEventListener("storage", onStorage);
    window.addEventListener(PLAN_EVENT, sync);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener(PLAN_EVENT, sync);
    };
  }, []);
  return count;
}

/** The visitor's stored plan as a /plan link, for the header. */
export function storedPlanHref(): string {
  const query = encodePlan(readStoredPlan()).toString().replace(/%2C/gi, ",");
  return query ? `/plan?${query}` : "/plan";
}
