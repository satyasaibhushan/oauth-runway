import { resolveRoute } from "@/lib/derive";
import type { GenerationRun } from "@/lib/generate-client";
import type { DiscoveredSource, GenerateEvent } from "@/lib/generate/events";
import type { Guide } from "@/lib/guide-schema";

export const REPLAY_LABEL = "Replay reconstructed from the saved guide";

export type ReplayEvent = { at: number; event: GenerateEvent };
export type ReplayScript = { query: string; events: ReplayEvent[] };

const RESEARCH_START = 1.4;
const FIRST_SOURCE = 6;
const LAST_SOURCE = 38;
const RESEARCH_DONE = 42;
const ATTEMPT_STEP = 6;
const WRITE_SECONDS = 30;

function hostOf(url: string): string | undefined {
  try {
    return new URL(url).hostname;
  } catch {
    return undefined;
  }
}

/** The host and path the browser landed on, as the pipeline writes it into a screenshot caption. */
function landedWhere(entry: Guide["attempt"]["steps"][number]): string {
  const observedHost = /^Opened ([a-z0-9.-]+\.[a-z]+)\.$/i.exec(entry.result)?.[1];
  const url = entry.url ?? (observedHost ? `https://${observedHost}` : null);
  if (!url) return "";
  try {
    const parsed = new URL(url);
    return ` (${parsed.hostname}${parsed.pathname === "/" ? "" : parsed.pathname})`;
  } catch {
    return "";
  }
}

export function buildReplay(guide: Guide): ReplayScript {
  const events: ReplayEvent[] = [];
  const push = (time: number, event: GenerateEvent) => events.push({ at: Math.round(time * 100) / 100, event });
  const step = (time: number, id: string, label: string, status: "running" | "ok" | "stop", detail?: string, tag?: "sourced" | "tested" | "handoff") =>
    push(time, { type: "step", id, label, status, detail, tag });

  const { slug, name, website, provider, developerPortal, composio, sources, attempt } = guide;

  const active = resolveRoute(guide);

  step(0, "resolve", "Identify the app", "running");
  push(1.1, { type: "resolved", slug, name, website, provider, inLibrary: false });
  step(1.2, "resolve", "Identify the app", "ok");

  push(1.3, { type: "partial", guide: { slug, name, provider, website, developerPortal, composio, difficulty: active.difficulty } });

  const research = "Sources cited in the saved guide";
  step(RESEARCH_START, "research", research, "running");
  const discovered: DiscoveredSource[] = [];
  const gap = sources.length > 1 ? (LAST_SOURCE - FIRST_SOURCE) / (sources.length - 1) : 0;
  sources.forEach((source, index) => {
    const time = FIRST_SOURCE + index * gap;
    discovered.push({ url: source.url, domain: hostOf(source.url) ?? source.url, title: source.title });
    push(time, { type: "partial", guide: {}, discoveredSources: [...discovered] });
  });
  step(RESEARCH_DONE, "research", research, "ok", research, "sourced");
  push(RESEARCH_DONE + 0.1, { type: "partial", guide: { sources, devReady: active.devReady, cost: active.cost } });

  let time = RESEARCH_DONE + 1;
  const attemptLabel = "Read the saved setup attempt";
  if (attempt.performed) {
    step(time, "attempt", attemptLabel, "running", "Showing saved browser observations.", "tested");
    attempt.steps.forEach((entry) => {
      time += ATTEMPT_STEP;
      if (entry.screenshot) {
        push(time, {
          type: "screenshot",
          stepId: "attempt",
          url: `/api/attempts/${slug}/${entry.screenshot}`,
          caption: `${entry.action}${landedWhere(entry)}. ${entry.result}`,
        });
      }
      const wall = entry.result === attempt.stoppedAt;
      if (!wall) step(time + 0.5, "attempt", attemptLabel, "ok", entry.result, "tested");
    });
  }
  time += 1;
  step(time, "attempt", attemptLabel, "stop", attempt.stoppedAt ?? attempt.summary, "handoff");
  push(time + 0.2, { type: "partial", guide: { attempt, oauthProbe: guide.oauthProbe, production: active.production, phases: active.phases } });

  const write = time + 0.5;
  step(write, "synthesis", "Load the saved guide", "running");
  const written = write + WRITE_SECONDS;
  step(written, "synthesis", "Load the saved guide", "ok", "Guide loaded from the saved run");
  push(written + 0.05, { type: "partial", guide });
  push(written + 1, { type: "done", slug, url: `/g/${slug}`, replay: true, model: guide.meta.model });

  return { query: name, events };
}

const wait = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    if (signal.aborted) return resolve();
    const timer = setTimeout(done, ms);
    function done() {
      clearTimeout(timer);
      signal.removeEventListener("abort", done);
      resolve();
    }
    signal.addEventListener("abort", done, { once: true });
  });

/** Plays a script with the same interface as a live run. `speed` above 1 compresses the timing. */
export function createReplayRun(script: ReplayScript, { speed = 1 } = {}): GenerationRun {
  const controller = new AbortController();
  let slug: string | undefined;

  async function* events(): AsyncGenerator<GenerateEvent> {
    const { signal } = controller;
    const start = Date.now();
    for (const { at, event } of script.events) {
      await wait(Math.max(0, start + (at * 1000) / speed - Date.now()), signal);
      if (signal.aborted) return;
      if (event.type === "resolved" || event.type === "done") slug = event.slug;
      yield event;
    }
  }

  return {
    events: events(),
    retry: () => createReplayRun(script, { speed }),
    stop() {
      controller.abort();
      return slug ? { slug } : {};
    },
  };
}
