"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useReducer, useRef, useState, type FormEvent } from "react";
import { AppIcon } from "@/components/runway/AppIcon";
import { BrowserFrame } from "@/components/runway/BrowserFrame";
import { ButtonLink } from "@/components/runway/Button";
import { Notice } from "@/components/runway/Notice";
import { createGenerationRun, type GenerationRun } from "@/lib/generate-client";
import { createReplayRun, type ReplayScript } from "@/lib/generate-replay";
import { formatDate, formatElapsed } from "@/lib/format";
import { resolveLookup, type LookupGuide } from "@/lib/lookup";
import styles from "./generate.module.css";
import { FinishedGuide } from "./FinishedGuide";
import { GuideDraft } from "./GuideDraft";
import { RunLog } from "./RunLog";
import { IDLE, handoffLabel, isWholeGuide, reduceRun, type RunState } from "./run-state";

export type LookupEntry = LookupGuide & { origin: "library" | "generated" | "fixture"; checked: string };

export type SampleRun = {
  slug: string;
  name: string;
  iconPath: string | null;
  verdict: string;
  checked: string;
  sources: number;
  domains: string[];
  stoppedAt: string | null;
  shot: { src: string; url: string | null; alt: string } | null;
  steps: number;
};

export type Replay = { script: ReplayScript; speed: number; iconPath: string | null };

type Props = {
  initialQuery: string;
  suggestions: string[];
  lookup: LookupEntry[];
  sample: SampleRun | null;
  replay: Replay | null;
  mock: boolean;
};

const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

function useElapsed(run: RunState): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (run.phase !== "running") return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, [run.phase, run.startedAt]);
  const end = run.endedAt ?? now;
  return Math.max(0, ((end - run.startedAt) / 1000) * run.scale);
}

/* ---------- Before a run ---------- */

function LibraryMatch({ query, lookup, onForce }: { query: string; lookup: LookupEntry[]; onForce: (query: string) => void }) {
  const text = query.trim();
  const result = useMemo(() => (text.length >= 2 ? resolveLookup(text, lookup) : null), [text, lookup]);
  if (!result || result.kind === "none") return null;
  const bySlug = new Map(lookup.map((entry) => [entry.slug, entry]));
  if (result.kind === "ambiguous") {
    const names = result.candidates.map((slug) => bySlug.get(slug)).filter((entry): entry is LookupEntry => Boolean(entry));
    return (
      <div className={`mt-4 ${styles.fade}`}>
        <Notice>
          Several guides match.{" "}
          {names.map((entry, index) => (
            <span key={entry.slug}>
              {index > 0 && ", "}
              <Link className="link font-semibold" href={`/g/${entry.slug}`}>
                {entry.name}
              </Link>
            </span>
          ))}
          . Type the exact name or the product website to research something else.
        </Notice>
      </div>
    );
  }
  const entry = bySlug.get(result.slug);
  if (!entry) return null;
  const generated = entry.origin === "generated";
  return (
    <div className={`mt-4 ${styles.fade}`} id="library-match">
      <Notice
        tone="info"
        action={
          <span className="flex flex-wrap items-center gap-3">
            {generated && (
              <button type="button" className="btn btn-text t-small" onClick={() => onForce(text)}>
                Research it again
              </button>
            )}
            <ButtonLink href={`/g/${entry.slug}`} size="sm">
              Open the {entry.name} guide
            </ButtonLink>
          </span>
        }
      >
        {generated ? `${entry.name} was researched on ${formatDate(entry.checked)}.` : `${entry.name} is already in the library.`}
      </Notice>
    </div>
  );
}

function SampleResult({ sample }: { sample: SampleRun }) {
  return (
    <section className="section" aria-labelledby="sample-title">
      <h2 id="sample-title" className="t-h2 m-0">
        Sample result: {sample.name}
      </h2>
      <p className="t-small muted measure m-0 mt-1">
        A run that finished on {formatDate(sample.checked)}. Watch a replay built from what it saved, or open the guide.
      </p>
      <div className="panel mt-4 grid overflow-hidden md:grid-cols-12">
        <div className="p-4 sm:p-6 md:col-span-7">
          <div className="flex items-center gap-3">
            <AppIcon name={sample.name} path={sample.iconPath} size={32} />
            <p className="t-row m-0">{sample.name}</p>
          </div>
          <p className="measure m-0 mt-3">{sample.verdict}</p>
          <ul className="t-small m-0 mt-4 grid list-none gap-2 p-0">
            <li>
              <span className="font-semibold">Read {plural(sample.sources, "page")}</span>
              <span className="muted"> on {sample.domains.slice(0, 3).join(", ")}{sample.domains.length > 3 ? ` and ${plural(sample.domains.length - 3, "more site")}` : ""}</span>
            </li>
            {sample.stoppedAt !== null && (
              <li>
                <span className="font-semibold">{handoffLabel(sample.stoppedAt, sample.shot?.url ?? null)}</span>
                <span className="muted"> Observed: {sample.stoppedAt}.</span>
              </li>
            )}
            <li>
              <span className="font-semibold">Wrote {plural(sample.steps, "step")}</span>
              <span className="muted"> with a source or a stated reason behind each one.</span>
            </li>
          </ul>
          <div className="mt-5 flex flex-wrap gap-2">
            <ButtonLink href={`/generate?replay=${sample.slug}`} variant="secondary">
              Replay the saved run
            </ButtonLink>
            <ButtonLink href={`/g/${sample.slug}`} variant="secondary">
              Open the {sample.name} guide
            </ButtonLink>
          </div>
        </div>
        {sample.shot && (
          <div className="border-t border-line bg-sunken p-4 sm:p-6 md:col-span-5 md:border-l md:border-t-0">
            <BrowserFrame src={sample.shot.src} url={sample.shot.url} alt={sample.shot.alt} />
            <p className="t-small muted m-0 mt-2">The last page the browser saved before it handed over.</p>
          </div>
        )}
      </div>
    </section>
  );
}

function StartPanel({
  query,
  setQuery,
  suggestions,
  lookup,
  sample,
  onResearch,
}: {
  query: string;
  setQuery: (value: string) => void;
  suggestions: string[];
  lookup: LookupEntry[];
  sample: SampleRun | null;
  onResearch: (query: string, force: boolean) => void;
}) {
  const input = useRef<HTMLInputElement>(null);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const text = query.trim();
    if (!text) return input.current?.focus();
    // A saved guide answers this: the notice under the field links to it.
    if (resolveLookup(text, lookup).kind !== "none") {
      document.querySelector<HTMLElement>("#library-match a, #library-match button")?.focus();
      return;
    }
    onResearch(text, false);
  };

  return (
    <div className="wrap pb-16 pt-10 sm:pt-14">
      <div className="max-w-[760px]">
        <h1 className="t-h1 m-0">Research an app that is not in the library</h1>
        <p className="measure m-0 mt-3">
          Type a name or a website. An agent reads the provider&apos;s developer docs, tries the sign-up flow in a real browser, stops where a person is needed, and
          writes the guide. It takes about 2 minutes.
        </p>
        <form className="mt-6 flex flex-col gap-2 sm:flex-row" onSubmit={submit} role="search" aria-label="Research an app">
          <label htmlFor="research-query" className="sr-only">
            App name or website
          </label>
          <input
            ref={input}
            id="research-query"
            className="field min-w-0 flex-1"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="App name or website, for example mixpanel.com"
            autoComplete="off"
            spellCheck={false}
            maxLength={120}
          />
          <button type="submit" className="btn h-11 px-5">
            Research this app
          </button>
        </form>
        <LibraryMatch query={query} lookup={lookup} onForce={(text) => onResearch(text, true)} />
        {suggestions.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <span className="t-small muted">Not in the library yet:</span>
            {suggestions.map((name) => (
              <button
                key={name}
                type="button"
                className="chip"
                onClick={() => {
                  setQuery(name);
                  input.current?.focus();
                }}
              >
                {name}
              </button>
            ))}
          </div>
        )}
        <p className="t-small muted m-0 mt-4">The agent never signs in, pays, or solves a CAPTCHA. It stops there and hands that step to you.</p>
      </div>
      {sample && <SampleResult sample={sample} />}
    </div>
  );
}

/* ---------- During and after a run ---------- */

function RunBar({
  run,
  elapsed,
  onCancel,
  onRetry,
  onReset,
}: {
  run: RunState;
  elapsed: number;
  onCancel: () => void;
  onRetry: () => void;
  onReset: () => void;
}) {
  const name = run.resolved?.name ?? run.query;
  const current = [...run.steps].reverse().find((step) => step.status === "running");

  if (run.phase === "error" && run.error) {
    const message = run.error.message.trim().replace(/\.$/, "");
    const saved = run.steps.some((step) => step.id === "save" && step.status === "ok") && run.resolved;
    return (
      <div className={styles.bar}>
        <div className="wrap flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
          <div className="min-w-0 flex-1 basis-[320px]" role="alert">
            <h1 className="t-row m-0 text-stop">The run stopped: {message}.</h1>
            <p className="t-small muted m-0">
              {saved ? (
                <>
                  The guide was saved first:{" "}
                  <Link className="link" href={`/g/${run.resolved!.slug}`}>
                    /g/{run.resolved!.slug}
                  </Link>
                  .
                </>
              ) : (
                "Nothing was saved."
              )}
              {run.error.candidates?.length ? ` Matching guides: ${run.error.candidates.join(", ")}.` : ""}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {run.error.retryable && (
              <button type="button" className="btn btn-sm" onClick={onRetry}>
                Try again
              </button>
            )}
            <button type="button" className="btn btn-secondary btn-sm" onClick={onReset}>
              Research another app
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (run.phase === "stopped") {
    const slug = run.stoppedSlug;
    return (
      <div className={styles.bar}>
        <div className="wrap flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
          <div className="min-w-0 flex-1 basis-[320px]" role="status">
            <h1 className="t-row m-0">Stopped waiting.</h1>
            <p className="t-small muted m-0">
              {slug ? (
                <>
                  If the run finished first, the guide is saved at{" "}
                  <Link className="link" href={`/g/${slug}`}>
                    /g/{slug}
                  </Link>
                  .
                </>
              ) : (
                `The run for ${name} had not identified the app yet. Nothing was saved.`
              )}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" className="btn btn-sm" onClick={onRetry}>
              Start again
            </button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={onReset}>
              Research another app
            </button>
          </div>
        </div>
      </div>
    );
  }

  const slow = elapsed > 150;
  return (
    <div className={styles.bar}>
      <div className="wrap flex flex-wrap items-center gap-x-4 gap-y-1 py-3">
        <h1 className="t-row m-0 min-w-0 truncate">{run.phase === "done" ? `Researched ${name}` : `Researching ${name}`}</h1>
        {run.replay ? (
          <span className="t-small muted rounded-md border border-line px-2 py-0.5">Replay of a saved run</span>
        ) : (
          <span className="t-row tnum" aria-label={`Elapsed ${formatElapsed(elapsed)}`}>
            {formatElapsed(elapsed)}
          </span>
        )}
        {run.phase === "done" ? (
          <span className="t-small muted">{run.replay ? "Opening the guide it saved." : "Saved. Opening the guide."}</span>
        ) : (
          <>
            <span className="t-small muted">
              {run.replay ? "Rebuilt from the saved guide and screenshots, not a recording." : slow ? "Taking longer than usual. A run stops after 4 minutes." : "Usually 1 to 2 minutes"}
            </span>
            <span className="flex-1" />
            <button type="button" className="btn btn-secondary btn-sm" onClick={onCancel}>
              Cancel
            </button>
          </>
        )}
        <p className="sr-only" aria-live="polite">
          {current ? current.label : ""}
        </p>
      </div>
    </div>
  );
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
      // Other sites trigger beforeunload instead.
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

export function ResearchPage({ initialQuery, suggestions, lookup, sample, replay, mock }: Props) {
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

  const research = useCallback(
    (text: string, force: boolean) => {
      window.history.replaceState(null, "", `/generate?app=${encodeURIComponent(text)}`);
      start(createGenerationRun(text, { force, mock }), text, force, 1, true);
    },
    [start, mock],
  );

  // A replay starts on load. Leaving the page ends it; nothing runs on the server.
  // Keyed by value: a server re-render hands over a new but equal replay object, which must not restart it.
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

  // Finished: the address becomes the guide's permalink once the guide has filled in.
  // A saved guide that answered without research opens its own page.
  const [finished, setFinished] = useState(false);
  useEffect(() => {
    setFinished(false);
    if (run.phase !== "done" || !run.done) return;
    const slug = run.done.slug;
    if (run.resolved?.inLibrary || !isWholeGuide(run.guide)) {
      router.replace(`/g/${slug}`);
      return;
    }
    const reveal = 500 + run.guide.steps.length * 120;
    const timer = setTimeout(() => {
      window.history.replaceState(null, "", `/g/${slug}`);
      window.scrollTo({ top: 0 });
      setFinished(true);
    }, Math.max(0, (run.guideAt ?? 0) + reveal - Date.now()));
    return () => clearTimeout(timer);
    // Only on the transition to done.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run.phase]);

  const iconPath = replay?.iconPath ?? null;

  if (run.phase === "idle") {
    return <StartPanel query={query} setQuery={setQuery} suggestions={suggestions} lookup={lookup} sample={sample} onResearch={research} />;
  }

  if (finished && run.phase === "done" && isWholeGuide(run.guide)) {
    return <FinishedGuide guide={run.guide} run={run} iconPath={iconPath} />;
  }

  return (
    <div>
      <RunBar
        run={run}
        elapsed={elapsed}
        onCancel={() => {
          const stopped = runRef.current?.stop() ?? {};
          runRef.current = null;
          dispatch({ kind: "stop", slug: stopped.slug ?? null, at: Date.now() });
        }}
        onRetry={() => {
          const previous = runRef.current;
          // retry() keeps the query and the force flag of the run it came from.
          if (previous) start(previous.retry(), run.query, run.force, run.scale, liveRef.current);
          else if (replay && !liveRef.current) start(createReplayRun(replay.script, { speed: replay.speed }), replay.script.query, false, replay.speed, false);
          else research(run.query, run.force);
        }}
        onReset={() => {
          runRef.current?.stop();
          runRef.current = null;
          dispatch({ kind: "reset" });
          window.history.replaceState(null, "", "/generate");
        }}
      />
      <div className="wrap grid gap-4 pb-16 pt-6 lg:grid-cols-12 lg:gap-6">
        <div className="min-w-0 lg:col-span-5">
          <RunLog run={run} />
        </div>
        <div className="min-w-0 lg:col-span-7">
          <GuideDraft run={run} iconPath={iconPath} />
        </div>
      </div>
    </div>
  );
}
