"use client";

import Link from "next/link";
import { useEffect, useReducer, useRef, useState, type FormEvent } from "react";
import { CopyButton } from "@/components/CopyButton";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { EvidenceChip } from "@/components/EvidenceChip";
import { CheckIcon, CrossIcon, LinkIcon, SpinnerIcon, StopIcon } from "@/components/icons";
import { PhaseTimeline } from "@/components/PhaseTimeline";
import { Screenshot } from "@/components/Screenshot";
import { StepList } from "@/components/StepList";
import { VerdictTiles } from "@/components/VerdictTiles";
import { TIER_LABEL, formatElapsed } from "@/lib/format";
import { mockGenerate, streamGenerate } from "@/lib/generate-client";
import type { GenerateEvent, StepStatus } from "@/lib/generate/events";
import type { Guide } from "@/lib/guide-schema";

type Shot = { url: string; caption: string };
type TraceStep = { id: string; label: string; status: StepStatus; detail?: string; tag?: string; seconds: number; shots: Shot[] };
type Resolved = Extract<GenerateEvent, { type: "resolved" }>;
type Done = Extract<GenerateEvent, { type: "done" }>;

type Run = {
  phase: "idle" | "running" | "done" | "error" | "stopped";
  query: string;
  startedAt: number;
  endedAt: number | null;
  resolved: Resolved | null;
  steps: TraceStep[];
  guide: Partial<Guide>;
  done: Done | null;
  error: { message: string; retryable: boolean } | null;
};

type Action = { kind: "start"; query: string } | { kind: "event"; event: GenerateEvent } | { kind: "stop" };

const idle: Run = { phase: "idle", query: "", startedAt: 0, endedAt: null, resolved: null, steps: [], guide: {}, done: null, error: null };

function reduce(run: Run, action: Action): Run {
  if (action.kind === "start") return { ...idle, phase: "running", query: action.query, startedAt: Date.now() };
  if (action.kind === "stop") return run.phase === "running" ? { ...run, phase: "stopped", endedAt: Date.now() } : run;
  if (run.phase !== "running") return run;

  const { event } = action;
  const seconds = (Date.now() - run.startedAt) / 1000;
  switch (event.type) {
    case "resolved":
      return { ...run, resolved: event };
    case "step": {
      const existing = run.steps.find((step) => step.id === event.id);
      const next = { id: event.id, label: event.label, status: event.status, detail: event.detail, tag: event.tag, seconds, shots: existing?.shots ?? [] };
      return { ...run, steps: existing ? run.steps.map((step) => (step.id === event.id ? next : step)) : [...run.steps, next] };
    }
    case "screenshot": {
      const shot = { url: event.url, caption: event.caption };
      if (run.steps.some((step) => step.id === event.stepId)) {
        return { ...run, steps: run.steps.map((step) => (step.id === event.stepId ? { ...step, shots: [...step.shots, shot] } : step)) };
      }
      return { ...run, steps: [...run.steps, { id: event.stepId, label: event.caption, status: "ok", seconds, shots: [shot] }] };
    }
    case "partial":
      return { ...run, guide: { ...run.guide, ...event.guide } };
    case "done":
      return { ...run, phase: "done", done: event, endedAt: Date.now() };
    case "error":
      return { ...run, phase: "error", error: { message: event.message, retryable: event.retryable }, endedAt: Date.now() };
  }
}

const PLAN = [
  "Find the provider's developer portal and OAuth docs",
  "Extract scopes, redirect rules and token lifetimes",
  "Look for a review, audit or partner policy and its timing",
  "Walk the sign-up flow in a sandbox browser until a wall",
  "Write the guide and tag the evidence behind every claim",
];

const TAG_LABEL: Record<string, string> = { sourced: "Sourced", tested: "Tested", handoff: "Handoff", inferred: "Inferred" };

function StatusGlyph({ status }: { status: StepStatus }) {
  if (status === "running") return <SpinnerIcon className="status-glyph status-running" />;
  if (status === "ok") return <CheckIcon className="status-glyph status-ok" />;
  if (status === "stop") return <StopIcon className="status-glyph status-stop" />;
  return <CrossIcon className="status-glyph status-error" />;
}

function Draft({ run }: { run: Run }) {
  const { guide } = run;
  const name = guide.name ?? run.resolved?.name;
  const waiting = run.phase === "running";
  const sources = guide.sources ?? [];

  return (
    <div className="space-y-6">
      <div>
        {name ? <h2 className="h-page arrive m-0 !text-[2.25rem]">{name}</h2> : <span className="skeleton h-9 w-1/2" />}
        {guide.summary ? (
          <p className="arrive m-0 mt-3 max-w-[66ch]">{guide.summary}</p>
        ) : (
          waiting && (
            <div className="mt-4 space-y-2.5">
              <span className="skeleton w-11/12" />
              <span className="skeleton w-8/12" />
            </div>
          )
        )}
      </div>

      <VerdictTiles compact difficulty={guide.difficulty} devReady={guide.devReady} production={guide.production} cost={guide.cost} />

      {guide.phases && guide.phases.length > 0 && (
        <div className="arrive">
          <h3 className="h-box m-0 mb-3">The path to production</h3>
          <PhaseTimeline phases={guide.phases} production={guide.production} />
        </div>
      )}

      <div>
        <h3 className="h-box m-0 mb-1">Steps</h3>
        {guide.steps && guide.steps.length > 0 ? (
          <StepList steps={guide.steps} sources={sources} />
        ) : waiting ? (
          <div className="space-y-5 pt-3">
            {[10, 8, 9].map((width) => (
              <div key={width} className="grid grid-cols-[34px_1fr] gap-3">
                <span className="skeleton h-7 w-6" />
                <div className="space-y-2.5">
                  <span className="skeleton" style={{ width: `${width * 6}%` }} />
                  <span className="skeleton" style={{ width: `${width * 9}%` }} />
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="small muted m-0 mt-2">No steps arrived before the run ended.</p>
        )}
      </div>

      {((guide.blockers?.length ?? 0) > 0 || (guide.requirements?.length ?? 0) > 0) && (
        <div className="arrive grid gap-4 sm:grid-cols-2">
          {guide.blockers && guide.blockers.length > 0 && (
            <div className="well p-4">
              <h3 className="h-box m-0 mb-3">Blockers</h3>
              <div className="rows">
                {guide.blockers.map((blocker) => (
                  <div key={blocker.title}>
                    <p className="small m-0">
                      <strong>{blocker.title}.</strong> {blocker.detail}
                    </p>
                    <div className="mt-2">
                      <EvidenceChip evidence={blocker.evidence} sources={sources} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
          {guide.requirements && guide.requirements.length > 0 && (
            <div className="well p-4">
              <h3 className="h-box m-0 mb-3">Requirements</h3>
              <div className="rows">
                {guide.requirements.map((requirement) => (
                  <div key={requirement.label}>
                    <p className="small m-0">
                      <strong>{requirement.label}</strong>
                      <span className="muted"> Applies: {requirement.when}</span>
                    </p>
                    <div className="mt-2">
                      <EvidenceChip evidence={requirement.evidence} sources={sources} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

type Example = { slug: string; name: string };

export function GenerateClient({ initialQuery, suggestions, example, mock }: { initialQuery: string; suggestions: string[]; example: Example | null; mock: boolean }) {
  const [query, setQuery] = useState(initialQuery);
  const [run, dispatch] = useReducer(reduce, idle);
  const [now, setNow] = useState(0);
  const controller = useRef<AbortController | null>(null);

  useEffect(() => () => controller.current?.abort(), []);

  useEffect(() => {
    if (run.phase !== "running") return;
    const timer = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(timer);
  }, [run.phase]);

  const start = async (value: string, force = false) => {
    const text = value.trim();
    if (!text) return;
    controller.current?.abort();
    const abort = new AbortController();
    controller.current = abort;
    setNow(Date.now());
    dispatch({ kind: "start", query: text });
    window.history.replaceState(null, "", `/generate?app=${encodeURIComponent(text)}`);

    try {
      const events = mock ? mockGenerate(text, abort.signal) : streamGenerate(text, abort.signal, force);
      for await (const event of events) dispatch({ kind: "event", event });
    } catch (error) {
      if (abort.signal.aborted) return;
      dispatch({ kind: "event", event: { type: "error", message: `Could not reach the generator: ${(error as Error).message}`, retryable: true } });
    }
  };

  const stop = () => {
    controller.current?.abort();
    dispatch({ kind: "stop" });
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void start(query);
  };

  const running = run.phase === "running";
  const elapsed = run.startedAt ? ((run.endedAt ?? Math.max(now, run.startedAt)) - run.startedAt) / 1000 : 0;
  const target = run.resolved?.name ?? run.query;
  // The pipeline answers a library hit with `done` and no draft: there is nothing new to show, only the existing guide.
  const existing = run.phase === "done" && Boolean(run.resolved?.inLibrary) && !run.guide.steps;
  // Only a live-generated guide can be researched again; library guides come from deeper research than a live run.
  const refreshable = existing && Boolean(run.resolved?.refreshable);

  return (
    <div className="wrap pb-6 pt-9">
      <h1 className="h-page m-0">Generate a guide for any app</h1>
      <p className="lead muted m-0 mt-4">
        Name an app or paste its website. The agent reads the provider&apos;s developer docs, walks the sign-up flow in a sandbox browser, stops
        where a person is needed, and writes a guide with a link you can share.
      </p>

      <form className="mt-7 flex flex-col gap-2.5 sm:flex-row" onSubmit={submit}>
        <label className="flex-1">
          <span className="sr-only">App name or website</span>
          <input
            className="field !min-h-[52px]"
            name="app"
            autoComplete="off"
            spellCheck={false}
            placeholder="App name or website"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            disabled={running}
          />
        </label>
        {running ? (
          <button type="button" className="btn btn-ghost !min-h-[52px] !px-6" onClick={stop}>
            Stop the run
          </button>
        ) : (
          <button type="submit" className="btn !min-h-[52px] !px-6 !text-base" disabled={!query.trim()}>
            {run.phase === "idle" ? "Generate guide" : "Generate again"}
          </button>
        )}
      </form>

      {run.phase === "idle" && suggestions.length > 0 && (
        <p className="small muted m-0 mt-3 flex flex-wrap items-center gap-x-2 gap-y-1.5">
          Not in the library yet:
          {suggestions.map((name) => (
            <button key={name} type="button" className="chip !min-h-[28px]" onClick={() => setQuery(name)}>
              {name}
            </button>
          ))}
        </p>
      )}
      {run.phase === "idle" && example && (
        <p className="small m-0 mt-3">
          <span className="muted">Want to see a completed run first? </span>
          <Link className="link font-semibold" href={`/g/${example.slug}`}>
            See a finished example: {example.name}
          </Link>
        </p>
      )}
      {mock && <p className="small m-0 mt-3"><span className="note-tag">Scripted demo run</span> <span className="muted">The mock flag is on, so events are replayed from a script and no guide is saved.</span></p>}

      <div className="mt-8 grid items-start gap-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <section className="panel p-5" aria-labelledby="trace-title">
          <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <h2 id="trace-title" className="h-box m-0">
              {run.phase === "idle" ? "What the agent will do" : `Agent run: ${target}`}
            </h2>
            {run.phase !== "idle" && (
              <span className="small tabular-nums" aria-live="off">
                {running && <span className="muted">Running </span>}
                <strong>{formatElapsed(elapsed)}</strong>
              </span>
            )}
          </div>

          {run.phase === "idle" ? (
            <ol className="m-0 list-none p-0">
              {PLAN.map((line, index) => (
                <li key={line} className="trace-row">
                  <span className="muted font-semibold tabular-nums">{index + 1}</span>
                  <span>{line}</span>
                </li>
              ))}
            </ol>
          ) : (
            <ol className="m-0 list-none p-0" aria-live="polite">
              {run.resolved && (
                <li className="trace-row arrive">
                  <CheckIcon className="status-glyph status-ok" />
                  <div className="min-w-0">
                    <p className="m-0">
                      Resolved to <strong>{run.resolved.name}</strong>
                      {run.resolved.provider && run.resolved.provider !== run.resolved.name ? ` by ${run.resolved.provider}` : ""}
                    </p>
                    <p className="small muted m-0 [overflow-wrap:anywhere]">{run.resolved.website}</p>
                    {run.resolved.inLibrary && (
                      <p className="small m-0 mt-1">
                        Already in the library.{" "}
                        <Link className="link font-semibold" href={`/g/${run.resolved.slug}`}>
                          Open the existing guide
                        </Link>
                      </p>
                    )}
                  </div>
                </li>
              )}
              {run.steps.map((step) => (
                <li key={step.id} className="trace-row arrive">
                  <StatusGlyph status={step.status} />
                  <div className="min-w-0">
                    <div className="flex items-start justify-between gap-3">
                      <p className={`m-0 ${step.status === "stop" ? "font-semibold" : ""}`}>{step.label}</p>
                      <span className="small muted flex-none tabular-nums">{formatElapsed(step.seconds)}</span>
                    </div>
                    {(step.detail || step.tag) && (
                      <p className="small muted m-0 mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                        {step.tag && <span className={step.tag === "handoff" ? "actor actor-you" : "note-tag"}>{TAG_LABEL[step.tag] ?? step.tag}</span>}
                        {step.detail}
                      </p>
                    )}
                    {step.shots.length > 0 && (
                      <div className="mt-2.5 grid grid-cols-2 gap-2">
                        {step.shots.map((shot) => (
                          <figure key={shot.url} className="m-0 min-w-0">
                            <Screenshot src={shot.url} caption={shot.caption} />
                            <figcaption className="small muted clamp-3 mt-1">{shot.caption}</figcaption>
                          </figure>
                        ))}
                      </div>
                    )}
                  </div>
                </li>
              ))}
              {running && run.steps.length === 0 && !run.resolved && (
                <li className="trace-row">
                  <SpinnerIcon className="status-glyph status-running" />
                  <span>Working out which app this is</span>
                </li>
              )}
            </ol>
          )}

          {run.phase === "error" && run.error && (
            <div className="well mt-4 p-4" role="alert">
              <p className="m-0 font-semibold">The run failed</p>
              <p className="small m-0 mt-1 [overflow-wrap:anywhere]">{run.error.message}</p>
              <p className="small muted m-0 mt-1">
                {run.error.retryable ? "This kind of failure is usually temporary." : "Trying the same input again is unlikely to help. Try the app's website instead of its name."}
              </p>
              {run.error.retryable && (
                <button type="button" className="btn btn-sm mt-3" onClick={() => void start(run.query)}>
                  Run it again
                </button>
              )}
            </div>
          )}
          {run.phase === "stopped" && <p className="well small m-0 mt-4 p-3.5">You stopped the run. Nothing was saved.</p>}

          <p className="small muted m-0 mt-4 border-t border-line pt-4">
            The agent never signs in, creates accounts with real identities, pays, or solves CAPTCHAs. When it meets one of those, it stops and
            hands that step to you.
          </p>
        </section>

        <section className="panel p-5 sm:p-6" aria-labelledby="draft-title">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <h2 id="draft-title" className="h-box muted m-0">
              {existing ? "Already in the library" : run.phase === "done" ? "Finished guide" : "Guide draft, filling in as evidence arrives"}
            </h2>
            {run.phase !== "idle" && !existing && <span className="note-tag">{TIER_LABEL["agent-live"]}</span>}
          </div>

          {run.phase === "done" && run.done && (
            <div className="arrive mb-6 rounded-md border border-[var(--d-instant)] bg-wash p-4" role="status">
              <p className="m-0 font-semibold">
                {existing
                  ? `${target} already has a guide, so no new run was needed.`
                  : `Guide ready in ${formatElapsed(run.done.seconds)}.${mock ? " This was a scripted run, so the link below has no guide behind it." : " It has a permalink and is in the library now."}`}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Link className="btn" href={run.done.url}>
                  Open the guide
                </Link>
                <CopyButton text={() => new URL(run.done?.url ?? "/", window.location.origin).href} done="Link copied" icon={<LinkIcon />}>
                  Copy permalink
                </CopyButton>
                {refreshable && (
                  <button type="button" className="btn btn-ghost" onClick={() => void start(run.query, true)}>
                    Research it again
                  </button>
                )}
              </div>
            </div>
          )}

          {run.phase === "idle" ? (
            <div aria-hidden>
              <span className="skeleton h-9 w-2/5 !animate-none" />
              <div className="mt-4 space-y-2.5">
                <span className="skeleton w-11/12 !animate-none" />
                <span className="skeleton w-7/12 !animate-none" />
              </div>
              <div className="verdict verdict-2 mt-6 opacity-60">
                {["Difficulty", "Dev-ready", "Production", "Out-of-pocket"].map((cap) => (
                  <div key={cap}>
                    <div className="cap">{cap}</div>
                    <span className="skeleton mt-3 h-7 w-3/5 !animate-none" />
                  </div>
                ))}
              </div>
              <p className="small muted m-0 mt-5">Both clocks, the timeline, the steps and their sources appear here while the run is still going.</p>
            </div>
          ) : existing ? (
            <p className="muted m-0 max-w-[60ch]">
              {refreshable
                ? "This guide came from a live run in the last week. Research it again if the provider has changed its review process since."
                : "This app is in the researched library, which goes deeper than a live run, so it is not generated again here."}
            </p>
          ) : (
            <ErrorBoundary resetKey={run.guide} fallback={<p className="well small m-0 p-4">The draft preview could not be drawn from the latest update. The run is still going.</p>}>
              <Draft run={run} />
            </ErrorBoundary>
          )}
        </section>
      </div>
    </div>
  );
}
