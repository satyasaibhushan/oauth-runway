"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useReducer, useRef, useState, type FormEvent } from "react";
import { Notice } from "@/components/runway/Notice";
import { PromptGlyph } from "@/components/ui/glyphs";
import { createGenerationRun, type GenerationRun } from "@/lib/generate-client";
import { REPLAY_LABEL, createReplayRun, type ReplayScript } from "@/lib/generate-replay";
import { formatDate, formatElapsed } from "@/lib/format";
import { resolveLookup, type LookupGuide } from "@/lib/lookup";
import styles from "./generate.module.css";
import { FinishedGuide } from "./FinishedGuide";
import { GuideDraft } from "./GuideDraft";
import { Timeline } from "./Timeline";
import { IDLE, PHASES, isWholeGuide, reduceRun, type PhaseId, type RunState } from "./run-state";

export type LookupEntry = LookupGuide & { origin: "library" | "generated" | "fixture"; checked: string };
export type Replay = { script: ReplayScript; speed: number; iconPath: string | null };
export type SampleRun = { slug: string; name: string };

type Props = {
  initialQuery: string;
  /** `?run=1`: start the query on load unless a saved guide answers it. */
  autoRun: boolean;
  examples: string[];
  lookup: LookupEntry[];
  sample: SampleRun | null;
  replay: Replay | null;
  mock: boolean;
};

function useElapsed(run: RunState): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (run.phase !== "running" || run.replay) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, [run.phase, run.startedAt, run.replay]);
  return Math.max(0, ((run.endedAt ?? now) - run.startedAt) / 1000);
}

/* ---------- Before a run ---------- */

/** What each phase of a run leaves behind, shown under the idle field. */
const PHASE_NOTE: Record<PhaseId, string> = {
  identify: "Resolves the name or URL to a provider, then looks it up in Composio\u2019s toolkit catalog.",
  read: "Reads the developer docs, review rules and AI policy, and keeps the page each fact came from.",
  probe: "Fetches the public OAuth metadata, then opens the portal in a headless browser and stops where a person is needed.",
  build: "Checks the draft against the guide schema, then writes the steps, files and sources.",
};

function LibraryMatch({ query, lookup, onForce }: { query: string; lookup: LookupEntry[]; onForce: (query: string) => void }) {
  const text = query.trim();
  const result = useMemo(() => (text.length >= 2 ? resolveLookup(text, lookup) : null), [text, lookup]);
  if (!result || result.kind === "none") return null;
  const bySlug = new Map(lookup.map((entry) => [entry.slug, entry]));
  if (result.kind === "ambiguous") {
    const names = result.candidates.map((slug) => bySlug.get(slug)).filter((entry): entry is LookupEntry => Boolean(entry));
    return (
      <div className={styles.match} id="library-match">
        <Notice>
          Did you mean{" "}
          {names.map((entry, index) => (
            <span key={entry.slug}>
              {index > 0 && ", "}
              <Link className="link font-semibold" href={`/g/${entry.slug}`}>{entry.name}</Link>
            </span>
          ))}
          ? Type the exact name or the product website to research something else.
        </Notice>
      </div>
    );
  }
  const entry = bySlug.get(result.slug);
  if (!entry) return null;
  const generated = entry.origin === "generated";
  return (
    <div className={styles.match} id="library-match">
      <Notice
        tone="info"
        action={
          <span className="flex flex-wrap items-center gap-2">
            {generated && <button type="button" className="btn btn-ghost btn-sm" onClick={() => onForce(text)}>Research it again</button>}
            <Link href={`/g/${entry.slug}`} className="btn btn-sm">Open the {entry.name} guide</Link>
          </span>
        }
      >
        {generated ? `${entry.name} was researched live on ${formatDate(entry.checked)}.` : `${entry.name} is already in the library.`}
      </Notice>
    </div>
  );
}

function StartPanel({ query, setQuery, examples, lookup, sample, onResearch }: {
  query: string;
  setQuery: (value: string) => void;
  examples: string[];
  lookup: LookupEntry[];
  sample: SampleRun | null;
  onResearch: (query: string, force: boolean) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const begin = (text: string) => {
    // A saved guide answers this: the notice under the field links to it.
    if (resolveLookup(text, lookup).kind !== "none") {
      setQuery(text);
      requestAnimationFrame(() => document.querySelector<HTMLElement>("#library-match a, #library-match button")?.focus());
      return;
    }
    onResearch(text, false);
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const text = query.trim();
    if (!text) return input.current?.focus();
    begin(text);
  };

  return (
    <div className={`wrap ${styles.start}`}>
      <div className={styles.intro}>
        <h1 className="t-h1 m-0">Research an app</h1>
        <p>
          An agent reads the provider&apos;s docs and policies, probes its public OAuth metadata, opens its developer portal in a headless browser, and
          builds the guide. About 2 minutes.
        </p>
      </div>
      <form className={styles.form} onSubmit={submit} role="search" aria-label="Research an app">
        <label htmlFor="research-query" className="sr-only">App name or website</label>
        <input
          ref={input}
          id="research-query"
          className={styles.input}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search or paste any app URL like pipedrive.com, cal.com, front.com"
          autoComplete="off"
          spellCheck={false}
          maxLength={120}
        />
        <button type="submit" className={`btn ${styles.submit}`}>Research</button>
      </form>
      <LibraryMatch query={query} lookup={lookup} onForce={(text) => onResearch(text, true)} />
      <div className={styles.tryRow}>
        {examples.length > 0 && (
          <div className={styles.chips}>
            <span>Try</span>
            {examples.map((name) => (
              <button key={name} type="button" className={styles.chip} onClick={() => begin(name)} aria-label={`Research ${name} live`}>
                {name}
              </button>
            ))}
          </div>
        )}
        {sample && (
          <Link className={styles.replayPill} href={`/generate?replay=${sample.slug}&speed=4`}>
            <PromptGlyph />
            Preview saved {sample.name} run
          </Link>
        )}
      </div>
      <p className={styles.fine}>
        The agent never signs in, pays, accepts terms or solves a CAPTCHA. It stops there and hands that step to you. A saved run plays back from the
        guide it produced and is labeled as a replay.
      </p>
      <section className={styles.overview} aria-labelledby="run-overview">
        <h2 id="run-overview">What a run does</h2>
        <ol>
          {PHASES.map((phase, index) => (
            <li key={phase.id}>
              <span className={styles.overviewIndex} aria-hidden="true">{index + 1}</span>
              <h3>{phase.label}</h3>
              <p>{PHASE_NOTE[phase.id]}</p>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}

/* ---------- During a run ---------- */

function RunBar({ run, elapsed, onStop, onRetry, onReset }: {
  run: RunState; elapsed: number; onStop: () => void; onRetry: () => void; onReset: () => void;
}) {
  const name = run.resolved?.name ?? run.query;
  return (
    <div className={styles.bar}>
      <div className={`wrap ${styles.barInner}`}>
        <h1 className={styles.barTitle}>
          {run.phase === "error" ? `The run for ${name} stopped` : run.phase === "stopped" ? `Stopped waiting for ${name}` : run.replay ? name : `Researching ${name}`}
        </h1>
        {run.replay ? (
          <span className="tag tone-unknown">{REPLAY_LABEL}</span>
        ) : (
          run.phase === "running" && <span className={styles.clock} aria-label={`Elapsed ${formatElapsed(elapsed)}`}>{formatElapsed(elapsed)}</span>
        )}
        <span className={styles.spacer} />
        {run.phase === "running" && <button type="button" className="btn btn-secondary btn-sm" onClick={onStop}>Stop</button>}
        {(run.phase === "error" || run.phase === "stopped") && (
          <>
            {(run.phase === "stopped" || run.error?.retryable) && <button type="button" className="btn btn-sm" onClick={onRetry}>Try again</button>}
            <button type="button" className="btn btn-secondary btn-sm" onClick={onReset}>Research another app</button>
          </>
        )}
      </div>
    </div>
  );
}

function RunNotice({ run, onCandidate }: { run: RunState; onCandidate: (name: string) => void }) {
  if (run.phase === "stopped") {
    const slug = run.stoppedSlug;
    return (
      <Notice>
        {slug ? (
          <>Stopped waiting. If the run finished first, the guide is saved at <Link className="link" href={`/g/${slug}`}>/g/{slug}</Link>.</>
        ) : (
          `Stopped waiting. The run for ${run.query} had not identified the app yet, so nothing was saved.`
        )}
      </Notice>
    );
  }
  if (run.phase === "error" && run.error?.candidates?.length) {
    return (
      <Notice>
        <span className="flex flex-wrap items-center gap-2">
          Did you mean
          {run.error.candidates.map((name) => (
            <button key={name} type="button" className={styles.chip} onClick={() => onCandidate(name)}>{name}</button>
          ))}
        </span>
      </Notice>
    );
  }
  return null;
}

/** Live runs keep going while the tab stays open, so an in-app link asks first and a reload or close warns. */
function useLeaveGuard(active: boolean, slug: string | null) {
  useEffect(() => {
    if (!active) return;
    const beforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    const click = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = (event.target as Element | null)?.closest?.("a[href]");
      if (!(anchor instanceof HTMLAnchorElement) || anchor.target === "_blank") return;
      const url = new URL(anchor.href, window.location.href);
      if (url.origin !== window.location.origin) return;
      const where = slug ? `the guide is saved at /g/${slug}` : "the guide is saved to the library";
      if (!window.confirm(`The research is still running. If you leave, it keeps going while this tab is open and ${where} when it finishes. Leave this page?`)) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    window.addEventListener("beforeunload", beforeUnload);
    document.addEventListener("click", click, true);
    return () => {
      window.removeEventListener("beforeunload", beforeUnload);
      document.removeEventListener("click", click, true);
    };
  }, [active, slug]);
}

export function ResearchPage({ initialQuery, autoRun, examples, lookup, sample, replay, mock }: Props) {
  const router = useRouter();
  const [query, setQuery] = useState(initialQuery);
  const [run, dispatch] = useReducer(reduceRun, IDLE);
  const runRef = useRef<GenerationRun | null>(null);
  const liveRef = useRef(false);
  const elapsed = useElapsed(run);

  const start = useCallback((next: GenerationRun, text: string, force: boolean, scale: number, live: boolean) => {
    runRef.current?.stop();
    runRef.current = next;
    liveRef.current = live;
    dispatch({ kind: "start", query: text, force, scale, replay: !live, at: Date.now() });
    window.scrollTo({ top: 0 });
    void (async () => {
      try {
        for await (const event of next.events) {
          if (runRef.current !== next) return;
          dispatch({ kind: "event", event, at: Date.now() });
        }
      } catch {
        if (runRef.current === next) {
          dispatch({ kind: "event", event: { type: "error", message: "The connection to the research service failed", retryable: true }, at: Date.now() });
        }
      }
    })();
  }, []);

  const research = useCallback((text: string, force: boolean) => {
    setQuery(text);
    window.history.replaceState(null, "", `/generate?q=${encodeURIComponent(text)}`);
    start(createGenerationRun(text, { force, mock }), text, force, 1, true);
  }, [start, mock]);

  // `?q=...&run=1` starts once on load, unless a saved guide already answers the query.
  const autoRan = useRef(false);
  useEffect(() => {
    if (autoRan.current || !autoRun || replay) return;
    autoRan.current = true;
    const text = initialQuery.trim();
    if (text && resolveLookup(text, lookup).kind === "none") research(text, false);
  }, [autoRun, replay, initialQuery, lookup, research]);

  // A replay starts on load and plays only in this tab. Keyed by value so an equal server re-render does not restart it.
  const replayRef = useRef(replay);
  replayRef.current = replay;
  const replayKey = replay ? `${replay.script.query}:${replay.speed}` : null;
  useEffect(() => {
    const current = replayRef.current;
    if (!replayKey || !current) return;
    start(createReplayRun(current.script, { speed: current.speed }), current.script.query, false, current.speed, false);
    return () => {
      runRef.current?.stop();
      runRef.current = null;
    };
  }, [replayKey, start]);

  useLeaveGuard(run.phase === "running" && liveRef.current, run.resolved?.slug ?? null);

  // Done: after a beat the timeline collapses into the handoff bar and the address becomes the guide's.
  const [finished, setFinished] = useState(false);
  useEffect(() => {
    setFinished(false);
    if (run.phase !== "done" || !run.done) return;
    const slug = run.done.slug;
    if (run.resolved?.inLibrary || !isWholeGuide(run.guide)) {
      router.replace(`/g/${slug}`);
      return;
    }
    const timer = setTimeout(() => {
      window.history.replaceState(null, "", `/g/${slug}?from=run`);
      window.scrollTo({ top: 0 });
      setFinished(true);
    }, 600);
    return () => clearTimeout(timer);
    // Only on the transition to done.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run.phase]);

  const iconPath = replay?.iconPath ?? null;

  if (run.phase === "idle") {
    return <StartPanel query={query} setQuery={setQuery} examples={examples} lookup={lookup} sample={sample} onResearch={research} />;
  }
  if (finished && run.phase === "done" && isWholeGuide(run.guide)) {
    return <FinishedGuide guide={run.guide} run={run} iconPath={iconPath} />;
  }

  const stop = () => {
    const stopped = runRef.current?.stop() ?? {};
    runRef.current = null;
    dispatch({ kind: "stop", slug: stopped.slug ?? null, at: Date.now() });
  };
  const retry = () => {
    if (replay && !liveRef.current) start(createReplayRun(replay.script, { speed: replay.speed }), replay.script.query, false, replay.speed, false);
    else research(run.query, run.force);
  };
  const reset = () => {
    runRef.current?.stop();
    runRef.current = null;
    dispatch({ kind: "reset" });
    window.history.replaceState(null, "", "/generate");
  };

  return (
    <div>
      <RunBar run={run} elapsed={elapsed} onStop={stop} onRetry={retry} onReset={reset} />
      <div className={`wrap ${styles.grid}`}>
        <div className="grid min-w-0 gap-3">
          <RunNotice run={run} onCandidate={(name) => research(name, false)} />
          <Timeline run={run} title={run.replay ? "Saved run" : "Live research"} />
        </div>
        <div className="min-w-0">
          <GuideDraft run={run} iconPath={iconPath} />
        </div>
      </div>
    </div>
  );
}
