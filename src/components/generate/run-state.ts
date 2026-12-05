import type { DiscoveredSource, GenerateEvent, StepStatus } from "@/lib/generate/events";
import type { Guide } from "@/lib/guide-schema";

export type Shot = { url: string; caption: string };
export type RunStep = { id: string; label: string; status: StepStatus; detail?: string; tag?: string; shots: Shot[] };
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
  | { kind: "start"; query: string; force: boolean; scale: number; at: number }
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
  if (action.kind === "start") return { ...IDLE, phase: "running", query: action.query, force: action.force, scale: action.scale, startedAt: action.at };
  if (action.kind === "stop") return run.phase === "running" ? { ...run, phase: "stopped", endedAt: action.at, stoppedSlug: action.slug } : run;
  if (run.phase !== "running") return run;

  const { event } = action;
  switch (event.type) {
    case "resolved":
      return { ...run, resolved: event };
    case "step": {
      const existing = run.steps.find((step) => step.id === event.id);
      const next: RunStep = { id: event.id, label: event.label, status: event.status, detail: event.detail, tag: event.tag, shots: existing?.shots ?? [] };
      return { ...run, steps: existing ? run.steps.map((step) => (step.id === event.id ? next : step)) : [...run.steps, next] };
    }
    case "screenshot": {
      const shot = { url: event.url, caption: event.caption };
      if (run.steps.some((step) => step.id === event.stepId)) {
        return { ...run, steps: run.steps.map((step) => (step.id === event.stepId ? { ...step, shots: [...step.shots, shot] } : step)) };
      }
      return { ...run, steps: [...run.steps, { id: event.stepId, label: event.caption, status: "running", shots: [shot] }] };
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

/** Only sign-in style walls are called sign-in. Anything else is named as it was observed. */
export function handoffLabel(stoppedAt: string | undefined): string {
  if (!stoppedAt || /sign|log ?in|regist|account|captcha|verif/i.test(stoppedAt)) return "Stopped at sign-in. That step is yours.";
  return `Stopped: ${stoppedAt.replace(/\.$/, "")}. The rest is yours.`;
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
