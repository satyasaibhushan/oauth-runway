"use client";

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
  reconcile,
  samePlan,
  todayFrom,
  withStateParams,
  type PlanState,
} from "@/lib/plan-state";

/** Fired on window after this tab writes the plan, so the header count updates without a reload. */
export const PLAN_EVENT = "runway:plan";

export type PlanMode = { kind: "plan"; stepCounts: Record<string, number> } | { kind: "guide"; slug: string; stepCount: number };

export function readStoredPlan(): PlanState {
  try {
    return parseStored(window.localStorage.getItem(STORAGE_KEY)) ?? EMPTY_PLAN;
  } catch {
    return EMPTY_PLAN;
  }
}

function writeStoredPlan(state: PlanState) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Private mode or full storage: the URL still carries the progress.
  }
  window.dispatchEvent(new Event(PLAN_EVENT));
}

function writeUrl(state: PlanState, mode: PlanMode) {
  const current = new URLSearchParams(window.location.search);
  const next = mode.kind === "plan" ? encodePlan(state) : encodeGuide(state, mode.slug);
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
  /** Slugs whose progress was dropped because the guide changed after the link was made. */
  reset: string[];
  /** ISO date for "today", from the clock or ?demoDate. Null before `ready`. */
  today: string | null;
  update: (change: (state: PlanState) => PlanState) => void;
  /** Make the shared link's state the visitor's own plan. */
  adopt: () => void;
  dismissReset: () => void;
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
  const [ready, setReady] = useState(false);
  const [today, setToday] = useState<string | null>(null);
  const [reset, setReset] = useState<string[]>([]);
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
    const params = new URLSearchParams(window.location.search);
    setToday(todayFrom(params));

    const stored = reconcile(readStoredPlan(), stepCounts);
    let dropped = stored.reset;
    const ownPlan = stored.state;
    if (dropped.length) writeStoredPlan(ownPlan);

    if (hasPlanParams(params, current.kind)) {
      const fromUrl = reconcile(current.kind === "plan" ? decodePlan(params) : decodeGuide(params, current.slug), stepCounts);
      dropped = [...new Set([...dropped, ...fromUrl.reset])];
      const differs = current.kind === "plan" ? !samePlan(fromUrl.state, ownPlan) : guideView(fromUrl.state, current.slug) !== guideView(ownPlan, current.slug);
      if (differs) {
        setSharedState(fromUrl.state);
        if (fromUrl.reset.length) writeUrl(fromUrl.state, current);
      } else {
        writeUrl(ownPlan, current);
      }
    } else {
      writeUrl(ownPlan, current);
    }

    setOwn(ownPlan);
    setReset(dropped);
    setReady(true);

    // Another tab, or another component in this tab, changed the stored plan.
    const sync = () => setOwn(readStoredPlan());
    const onStorage = (event: StorageEvent) => {
      if (event.key === STORAGE_KEY) sync();
    };
    window.addEventListener("storage", onStorage);
    window.addEventListener(PLAN_EVENT, sync);
    return () => {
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
      const next = change(readStoredPlan());
      setOwn(next);
      writeStoredPlan(next);
      writeUrl(next, current);
    },
    [sharedState],
  );

  const adopt = useCallback(() => {
    if (!sharedState) return;
    const current = modeRef.current;
    const next = current.kind === "plan" ? sharedState : mergeGuide(readStoredPlan(), sharedState, current.slug);
    setSharedState(null);
    setOwn(next);
    writeStoredPlan(next);
    writeUrl(next, current);
  }, [sharedState]);

  const dismissReset = useCallback(() => setReset([]), []);

  return { ready, state: sharedState ?? own, shared: sharedState !== null, reset, today, update, adopt, dismissReset };
}

/** Number of apps in the visitor's stored plan, live. For the header. */
export function useStoredPlanCount(): number {
  const [count, setCount] = useState(0);
  useEffect(() => {
    const sync = () => setCount(readStoredPlan().apps.length);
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
