"use client";

import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { buildArtifact, type ArtifactContext, type ArtifactId } from "@/lib/artifacts";
import { useAppConfig } from "@/lib/config-state";
import { knownWait, submitStepIndex, waitStatus } from "@/lib/derive";
import type { Guide } from "@/lib/guide-schema";
import { emptyApp, encodeGuide, planAuth, planRoute, reducePlan, submittedDate, updateApp, withStateParams, type PlanAction } from "@/lib/plan-state";
import { sharePlanHref, usePlan } from "@/lib/use-plan";
import { ARTIFACT_IDS } from "./workbench-data";

type Props = { guide: Guide; origin: string; route?: string };

function useWorkbenchState({ guide, origin, route }: Props) {
  const plan = usePlan({ kind: "guide", slug: guide.slug, stepCount: guide.steps.length, guide, workbench: { route } });
  const app = plan.state.apps.find(({ slug }) => slug === guide.slug) ?? emptyApp(guide.slug);
  const active = useMemo(() => planRoute(guide, app), [guide, app]);
  const auth = planAuth(active, app);
  const submitIndex = submitStepIndex(active);
  const known = knownWait(active);
  const submitted = submittedDate(plan.state.start, app);
  const today = plan.today ?? "";
  const wait = today ? waitStatus(known, plan.state.start, app.submitted, today, app.approved, app.review) : { kind: "not-submitted" } as const;
  const settings = useAppConfig(guide);
  const artifactContext: ArtifactContext = {
    active, app, origin, today, submittedDate: submitted, reviewDetails: settings.details,
    config: auth.mode === "managed" ? { ...settings.artifactConfig, redirectUri: settings.config.redirectUri } : settings.artifactConfig,
  };
  const files = ARTIFACT_IDS.map((id) => {
    const artifact = buildArtifact(id, artifactContext);
    const applicable = artifact.available || buildArtifact(id, { ...artifactContext, config: settings.config }).available;
    return { artifact, applicable };
  });
  const [mobile, setMobile] = useState(false);
  const [artifactsOpen, setArtifactsOpen] = useState(false);
  const [outcomesOpen, setOutcomesOpen] = useState(false);
  const [tab, setTab] = useState<ArtifactId | null>(null);
  const artifactHeading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const query = window.matchMedia("(max-width: 1099px)");
    const sync = () => {
      setMobile(query.matches);
      if (!query.matches) { setArtifactsOpen(false); setOutcomesOpen(false); }
    };
    sync();
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);

  function act(action: PlanAction) {
    if (today && plan.ready) plan.update((state) => reducePlan(state, active, action, today));
  }

  function addToStack() {
    if (plan.shared) plan.adopt();
    else plan.update((state) => updateApp(state, guide.slug, (entry) => ({ ...entry, route: active.routeId, inStack: undefined })));
  }

  function share() {
    const state = updateApp(plan.state, guide.slug, (entry) => entry.route ? entry : { ...entry, route: active.routeId });
    const url = new URL(sharePlanHref(window.location.href));
    url.searchParams.set("route", active.routeId);
    url.search = withStateParams(url.searchParams, encodeGuide(state, guide.slug), "guide");
    return sharePlanHref(url.href);
  }

  function openArtifact(id?: ArtifactId) {
    if (id) setTab(id);
    if (mobile) setArtifactsOpen(true);
    else artifactHeading.current?.focus({ preventScroll: true });
  }

  return {
    guide, origin, plan, active, app, auth, submitIndex, known, submitted, today, wait, settings,
    artifactContext, files, mobile, tab, setTab,
    artifactHeading, artifactsOpen, setArtifactsOpen, outcomesOpen, setOutcomesOpen, openArtifact, act, addToStack, share,
  };
}

const Context = createContext<ReturnType<typeof useWorkbenchState> | null>(null);

export function WorkbenchProvider({ children, ...props }: Props & { children: ReactNode }) {
  const model = useWorkbenchState(props);
  return <Context.Provider value={model}>{children}</Context.Provider>;
}

export function useWorkbench() {
  const model = useContext(Context);
  if (!model) throw new Error("Workbench components require WorkbenchProvider");
  return model;
}
