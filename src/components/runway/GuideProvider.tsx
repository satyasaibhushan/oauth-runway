"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { daysBetween, knownWait, submitStepIndex, waitStatus, type KnownWait, type WaitStatus } from "@/lib/derive";
import type { Guide } from "@/lib/guide-schema";
import { setApproved, setSubmitDate, updateApp, type PlanApp } from "@/lib/plan-state";
import { usePlan, type UsePlan } from "@/lib/use-plan";

type GuideContext = {
  guide: Guide;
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
  for (let index = after + 1; index < count; index++) if (!(done & (1 << index))) return index;
  if (after >= 0) return firstUnchecked(done, count);
  return null;
}

/** Progress for one guide page: checkmarks, the submit date and kit, kept in the URL and localStorage. */
export function GuideProvider({ guide, origin, children }: { guide: Guide; origin: string; children: ReactNode }) {
  const plan = usePlan({ kind: "guide", slug: guide.slug, stepCount: guide.steps.length });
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
  const app = useMemo(() => state.apps.find((entry) => entry.slug === guide.slug) ?? { slug: guide.slug, done: 0, submitted: null }, [state.apps, guide.slug]);
  const inPlan = state.apps.some((entry) => entry.slug === guide.slug);
  const submitIndex = useMemo(() => submitStepIndex(guide), [guide]);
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
      const bit = 1 << index;
      let done = app.done;
      update((current) => {
        const start = current.start ?? (checked ? today : null);
        const next = updateApp({ ...current, start }, guide.slug, (entry) => {
          done = checked ? entry.done | bit : entry.done & ~bit;
          if (index !== submitIndex) return { ...entry, done };
          // Unchecking the submit step clears the date and any approval recorded after it.
          if (!checked || !start) return { slug: entry.slug, done, submitted: null };
          return { ...entry, done, submitted: daysBetween(start, today) };
        });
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
    [today, app.done, update, guide.slug, submitIndex, count],
  );

  const setSubmitted = useCallback((iso: string) => update((current) => setSubmitDate(current, guide.slug, iso)), [update, guide.slug]);

  const setApproval = useCallback((approved: boolean) => update((current) => setApproved(current, guide.slug, approved)), [update, guide.slug]);

  const setKit = useCallback((bits: number, on: boolean) => update((current) => ({ ...current, kit: on ? current.kit | bits : current.kit & ~bits })), [update]);

  const addToPlan = useCallback(() => update((current) => updateApp(current, guide.slug, (entry) => entry)), [update, guide.slug]);

  const known = useMemo(() => knownWait(guide), [guide]);
  const wait = useMemo(
    () => (today ? waitStatus(known, state.start, app.submitted, today, app.approved === true) : ({ kind: "not-submitted" } as WaitStatus)),
    [today, known, state.start, app.submitted, app.approved],
  );
  const todayDay = state.start && today && app.submitted !== null ? daysBetween(state.start, today) : null;

  const value: GuideContext = {
    guide,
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
