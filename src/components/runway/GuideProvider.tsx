"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { daysBetween, knownWait, submitStepIndex, waitStatus, type ActiveGuide, type KnownWait, type WaitStatus } from "@/lib/derive";
import type { Guide } from "@/lib/guide-schema";
import { emptyApp, planRoute, reducePlan, setApproved, stepChecked, updateApp, type PlanApp } from "@/lib/plan-state";
import { usePlan, type UsePlan } from "@/lib/use-plan";

type GuideContext = {
  guide: Guide;
  active: ActiveGuide;
  origin: string;
  plan: UsePlan;
  app: PlanApp;
  inPlan: boolean;
  submitIndex: number | null;
  /** What is known about the provider's wait. */
  known: KnownWait;
  /** First unchecked step, or null when every step is done. */
  nextIndex: number | null;
  wait: WaitStatus;
  /** Days since the plan start, once the submit step is checked. */
  todayDay: number | null;
  open: Set<number>;
  toggleOpen: (index: number) => void;
  setStep: (index: number, checked: boolean) => void;
  setSubmitted: (iso: string) => void;
  setApproval: (approved: boolean) => void;
  setKit: (bits: number, on: boolean) => void;
  addToPlan: () => void;
};

const Context = createContext<GuideContext | null>(null);

export function useGuide(): GuideContext {
  const value = useContext(Context);
  if (!value) throw new Error("useGuide needs a GuideProvider");
  return value;
}

function firstUnchecked(done: number, count: number, after = -1): number | null {
  for (let index = after + 1; index < count; index++) if (!stepChecked(done, index)) return index;
  if (after >= 0) return firstUnchecked(done, count);
  return null;
}

/** Progress for one guide page: checkmarks, the submit date and kit, kept in the URL and localStorage. */
export function GuideProvider({ guide, origin, children }: { guide: Guide; origin: string; children: ReactNode }) {
  const plan = usePlan({ kind: "guide", slug: guide.slug, stepCount: guide.steps.length, guide });
  return (
    <AppProgressProvider guide={guide} origin={origin} plan={plan}>
      {children}
    </AppProgressProvider>
  );
}

/**
 * One app's progress over any plan state. The guide page wraps its whole
 * body in one; the plan page can wrap each app's checklist in one, passing
 * its own usePlan({ kind: "plan" }) result.
 */
export function AppProgressProvider({ guide, origin, plan, children }: { guide: Guide; origin: string; plan: UsePlan; children: ReactNode }) {
  const { state, today, ready, update } = plan;
  const app = useMemo(() => state.apps.find((entry) => entry.slug === guide.slug) ?? emptyApp(guide.slug), [state.apps, guide.slug]);
  const inPlan = state.apps.some((entry) => entry.slug === guide.slug);
  const active = useMemo(() => planRoute(guide, app), [guide, app]);
  const submitIndex = submitStepIndex(active);
  const count = guide.steps.length;
  const nextIndex = firstUnchecked(app.done, count);

  const [open, setOpen] = useState<Set<number>>(() => new Set([0]));
  useEffect(() => {
    if (!ready) return;
    const next = firstUnchecked(app.done, count);
    setOpen(new Set(next === null ? [] : [next]));
    // Only when the browser state first arrives; later changes move the open row explicitly.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  const toggleOpen = useCallback((index: number) => {
    setOpen((current) => {
      const next = new Set(current);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
  }, []);

  const setStep = useCallback(
    (index: number, checked: boolean) => {
      if (!today) return;
      let done = app.done;
      update((current) => {
        const next = reducePlan(current, active, index === submitIndex
          ? (checked ? { type: "recordSubmission", date: today } : { type: "undoSubmission" })
          : { type: "toggleStep", index, checked }, today);
        done = next.apps.find(({ slug }) => slug === guide.slug)?.done ?? done;
        return next;
      });
      setOpen((current) => {
        const next = new Set(current);
        if (checked) {
          next.delete(index);
          const following = firstUnchecked(done, count, index);
          if (following !== null) next.add(following);
        }
        return next;
      });
    },
    [today, app.done, update, guide.slug, active, submitIndex, count],
  );

  const setSubmitted = useCallback((date: string) => {
    if (today) update((current) => reducePlan(current, active, { type: "editSubmissionDate", date }, today));
  }, [update, active, today]);

  const setApproval = useCallback((approved: boolean) => update((current) => setApproved(current, guide.slug, approved)), [update, guide.slug]);

  const setKit = useCallback((bits: number, on: boolean) => update((current) => ({ ...current, kit: on ? current.kit | bits : current.kit & ~bits })), [update]);

  const addToPlan = useCallback(() => update((current) => updateApp(current, guide.slug, (entry) => entry)), [update, guide.slug]);

  const known = useMemo(() => knownWait(active), [active]);
  const wait = useMemo(
    () => (today ? waitStatus(known, state.start, app.submitted, today, app.approved === true, app.review) : ({ kind: "not-submitted" } as WaitStatus)),
    [today, known, state.start, app.submitted, app.approved, app.review],
  );
  const todayDay = state.start && today && app.submitted !== null ? daysBetween(state.start, today) : null;

  const value: GuideContext = {
    guide,
    active,
    origin,
    plan,
    app,
    inPlan,
    submitIndex,
    known,
    nextIndex,
    wait,
    todayDay,
    open,
    toggleOpen,
    setStep,
    setSubmitted,
    setApproval,
    setKit,
    addToPlan,
  };
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
