"use client";

import { useCallback, useEffect, useState } from "react";
import { EMPTY_PLAN, STORAGE_KEY, type PlanState } from "@/lib/plan-state";
import { PLAN_EVENT, readStoredPlan } from "@/lib/use-plan";

function write(state: PlanState) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Private mode or full storage: the plan lasts for this page only.
  }
  window.dispatchEvent(new Event(PLAN_EVENT));
}

/**
 * The visitor's own plan from localStorage, without touching the URL. The
 * home page edits it in place: picks, chips and table rows all add to it,
 * so the header count and the plan page stay in step.
 */
export function useStoredPlan(): { ready: boolean; state: PlanState; update: (change: (state: PlanState) => PlanState) => void } {
  const [state, setState] = useState<PlanState>(EMPTY_PLAN);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const sync = () => setState(readStoredPlan());
    sync();
    setReady(true);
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

  const update = useCallback((change: (state: PlanState) => PlanState) => {
    const next = change(readStoredPlan());
    setState(next);
    write(next);
  }, []);

  return { ready, state, update };
}
