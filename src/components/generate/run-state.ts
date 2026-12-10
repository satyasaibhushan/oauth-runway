import type { DiscoveredSource, GenerateEvent, StepStatus } from "@/lib/generate/events";
import type { Guide } from "@/lib/guide-schema";

export type Shot = { url: string; caption: string };
/** `startedAt` and `updatedAt` are wall clock ms from the browser, used for live phase timings only. */
export type RunStep = { id: string; label: string; status: StepStatus; detail?: string; tag?: string; shots: Shot[]; startedAt: number; updatedAt: number };
export type Resolved = Extract<GenerateEvent, { type: "resolved" }>;
export type Done = Extract<GenerateEvent, { type: "done" }>;

export type RunState = {
  phase: "idle" | "running" | "done" | "error" | "stopped";
  query: string;
  force: boolean;
  /** Wall clock ms when the run started. */
  startedAt: number;
  endedAt: number | null;
  /** Run seconds per wall second: 1 for a live run, the replay speed otherwise. */
  scale: number;
  /** A replay of a saved run: no live clock, and no duration unless the run recorded one. */
  replay: boolean;
  resolved: Resolved | null;
  steps: RunStep[];
  sources: DiscoveredSource[];
  guide: Partial<Guide>;
  done: Done | null;
  error: { message: string; retryable: boolean; candidates?: string[] } | null;
  /** Slug known when the visitor stopped waiting. */
  stoppedSlug: string | null;
  /** Wall clock ms when the validated guide arrived, so its fill-in can finish before the page moves on. */
  guideAt: number | null;
};

export type RunAction =
  | { kind: "start"; query: string; force: boolean; scale: number; replay?: boolean; at: number }
  | { kind: "event"; event: GenerateEvent; at: number }
  | { kind: "stop"; slug: string | null; at: number }
  | { kind: "reset" };

export const IDLE: RunState = {
  phase: "idle",
  query: "",
  force: false,
  startedAt: 0,
  endedAt: null,
  scale: 1,
  replay: false,
  resolved: null,
  steps: [],
  sources: [],
  guide: {},
  done: null,
  error: null,
  stoppedSlug: null,
  guideAt: null,
};

export function reduceRun(run: RunState, action: RunAction): RunState {
  if (action.kind === "reset") return IDLE;
  if (action.kind === "start") return { ...IDLE, phase: "running", query: action.query, force: action.force, scale: action.scale, replay: action.replay ?? false, startedAt: action.at };
  if (action.kind === "stop") return run.phase === "running" ? { ...run, phase: "stopped", endedAt: action.at, stoppedSlug: action.slug } : run;
  if (run.phase !== "running") return run;

  const { event } = action;
  switch (event.type) {
    case "resolved":
      return { ...run, resolved: event };
    case "step": {
      const existing = run.steps.find((step) => step.id === event.id);
      const next: RunStep = {
        id: event.id, label: event.label, status: event.status, detail: event.detail, tag: event.tag, shots: existing?.shots ?? [],
        startedAt: existing?.startedAt ?? action.at, updatedAt: action.at,
      };
      return { ...run, steps: existing ? run.steps.map((step) => (step.id === event.id ? next : step)) : [...run.steps, next] };
    }
    case "screenshot": {
      const shot = { url: event.url, caption: event.caption };
      if (run.steps.some((step) => step.id === event.stepId)) {
        return { ...run, steps: run.steps.map((step) => (step.id === event.stepId ? { ...step, shots: [...step.shots, shot] } : step)) };
      }
      return { ...run, steps: [...run.steps, { id: event.stepId, label: event.caption, status: "running", shots: [shot], startedAt: action.at, updatedAt: action.at }] };
    }
    case "partial": {
      const guide = { ...run.guide, ...event.guide };
      const guideAt = run.guideAt ?? (isWholeGuide(guide) ? action.at : null);
      return { ...run, guide, guideAt, sources: event.discoveredSources ?? run.sources };
    }
    case "done":
      return { ...run, phase: "done", done: event, endedAt: action.at };
    case "error":
      return { ...run, phase: "error", error: { message: event.message, retryable: event.retryable, candidates: event.candidates }, endedAt: action.at };
  }
}

/** The pipeline sends the whole validated guide in one partial just before it saves. */
export function isWholeGuide(guide: Partial<Guide>): guide is Guide {
  return Boolean(guide.slug && guide.name && guide.devReady && guide.production && guide.steps?.length && guide.sources && guide.attempt && guide.meta && guide.phases);
}

const SIGN_IN_WORDS = /sign|log ?in|regist|account|captcha|verif/i;
const SIGN_IN_URL = /login|signin|sign-in|auth|accounts\./i;

/**
 * The handoff row. A run is called stopped at sign-in only when the last page
 * it saved is a sign-in page; a docs page stays a docs page. Anything else is
 * named as it was observed.
 */
export function handoff(stoppedAt: string | undefined, landedUrl: string | null = null): { label: string; detail: string | null } {
  if (landedUrl && !SIGN_IN_URL.test(landedUrl)) {
    const account = !stoppedAt || SIGN_IN_WORDS.test(stoppedAt);
    return {
      label: "Opened the developer portal and stopped there.",
      detail: account ? "Creating an app needs an account, so that step is yours." : `${stoppedAt!.replace(/\.$/, "")}. That step is yours.`,
    };
  }
  if (!stoppedAt || SIGN_IN_WORDS.test(stoppedAt)) return { label: "Stopped at sign-in. That step is yours.", detail: null };
  return { label: `Stopped: ${stoppedAt.replace(/\.$/, "")}. The rest is yours.`, detail: null };
}

export function handoffLabel(stoppedAt: string | undefined, landedUrl: string | null = null): string {
  return handoff(stoppedAt, landedUrl).label;
}

/** "developers.pandadoc.com/dashboard" from a screenshot caption such as "Open the portal (developers.pandadoc.com/dashboard). Opened ...". */
export function captionUrl(caption: string): string | null {
  const match = /\(([a-z0-9.-]+\.[a-z]{2,}(?:\/[^)\s]*)?)\)/i.exec(caption);
  return match ? `https://${match[1]}` : null;
}

/** Domains in the order they were first read, with how many pages came from each. */
export function uniqueDomains(sources: Array<{ url: string; domain?: string }>): Array<{ domain: string; count: number }> {
  const counts = new Map<string, number>();
  for (const source of sources) {
    let domain = source.domain;
    if (!domain) {
      try {
        domain = new URL(source.url).hostname;
      } catch {
        continue;
      }
    }
    domain = domain.replace(/^www\./, "");
    counts.set(domain, (counts.get(domain) ?? 0) + 1);
  }
  return [...counts].map(([domain, count]) => ({ domain, count }));
}

/* ---------- The four phases the timeline shows ---------- */

export const PHASES = [
  { id: "identify", label: "Identify the app and check Composio" },
  { id: "read", label: "Read docs and policies" },
  { id: "probe", label: "Probe OAuth endpoints and open the developer portal" },
  { id: "build", label: "Validate and build the guide" },
] as const;

export type PhaseId = (typeof PHASES)[number]["id"];
export type PhaseState = "pending" | "running" | "done" | "stopped" | "failed";
export type Phase = { id: PhaseId; label: string; state: PhaseState; steps: RunStep[]; seconds: number | null };

const PHASE_OF: Record<string, PhaseId> = {
  queued: "identify", resolve: "identify",
  attempt: "probe", probe: "probe", sandbox: "probe", wall: "probe",
  synthesis: "build", save: "build", write: "build", validate: "build",
};

/** Every pipeline step id maps to one phase here, and only here. Unknown ids are research. */
export function phaseOf(stepId: string): PhaseId {
  return PHASE_OF[stepId] ?? "read";
}

/**
 * The four phases with their state. A phase is done once a later phase has
 * started or the run finished; the browser attempt reports "ok" after each
 * page, so only a later phase or the end of the run closes it. Seconds are
 * measured in this browser for live runs only, since a replay recorded none.
 */
export function phases(run: RunState): Phase[] {
  const grouped = PHASES.map((phase) => ({ ...phase, steps: run.steps.filter((step) => phaseOf(step.id) === phase.id) }));
  const lastStarted = grouped.reduce((last, phase, index) => (phase.steps.length ? index : last), -1);
  return grouped.map((phase, index) => {
    const { steps } = phase;
    let state: PhaseState = "pending";
    if (steps.some((step) => step.status === "error")) state = "failed";
    else if (steps.length && index < lastStarted) state = "done";
    else if (steps.length) {
      state = run.phase === "done" ? "done" : run.phase === "error" ? "failed" : run.phase === "stopped" ? "stopped" : "running";
    }
    const start = steps.length ? Math.min(...steps.map((step) => step.startedAt)) : null;
    const nextStart = grouped.slice(index + 1).find((later) => later.steps.length)?.steps.map((step) => step.startedAt);
    const end = nextStart ? Math.min(...nextStart) : run.endedAt;
    const seconds = !run.replay && state === "done" && start !== null && end !== null ? Math.max(0, Math.round((end - start) / 1000)) : null;
    return { ...phase, state, seconds };
  });
}
