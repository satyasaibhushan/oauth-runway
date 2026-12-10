"use client";

import { useState } from "react";
import { BrowserFrame } from "@/components/runway/BrowserFrame";
import type { Guide } from "@/lib/guide-schema";
import styles from "./generate.module.css";
import { captionUrl, handoff, phases, uniqueDomains, type Phase, type PhaseState, type RunState } from "./run-state";

const VISIBLE = 4;
const DOMAINS = 5;

function Glyph({ state }: { state: PhaseState }) {
  const common = { width: 18, height: 18, viewBox: "0 0 18 18", "aria-hidden": true } as const;
  switch (state) {
    case "done":
      return (
        <svg {...common}>
          <path d="M4.5 9.4 7.6 12.4 13.5 5.8" stroke="#52db9c" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case "running":
      return (
        <svg {...common} className={styles.spin}>
          <circle cx="9" cy="9" r="6.5" fill="none" stroke="#175a61" strokeWidth="2" />
          <path d="M9 2.5a6.5 6.5 0 0 1 6.5 6.5" fill="none" stroke="#65d9df" strokeWidth="2" strokeLinecap="round" />
        </svg>
      );
    case "stopped":
      return (
        <svg {...common}>
          <path d="M6 9.5V5.2a1 1 0 0 1 2 0V8m0-3.6V3.8a1 1 0 0 1 2 0V8m0-3a1 1 0 0 1 2 0v3.6m0-2a1 1 0 0 1 2 0v4.2a4.6 4.6 0 0 1-8.4 2.6L4 10.6a1 1 0 0 1 1.6-1.2L6 10" stroke="#f7bc50" strokeWidth="1.3" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case "failed":
      return (
        <svg {...common}>
          <path d="m5.5 5.5 7 7m0-7-7 7" stroke="#fb8e80" strokeWidth="2" strokeLinecap="round" />
        </svg>
      );
    default:
      return (
        <svg {...common}>
          <circle cx="9" cy="9" r="6" fill="none" stroke="#96918a" strokeWidth="1.5" />
        </svg>
      );
  }
}

function hostPath(url: string | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    return `${parsed.hostname}${parsed.pathname === "/" ? "" : parsed.pathname}`;
  } catch {
    return null;
  }
}

function composioLine(composio: Partial<Guide>["composio"]): string | null {
  if (!composio) return null;
  if (composio.authScheme === "API_KEY" && composio.slug) return "In the Composio catalog, connected with an API key. The guide covers the provider’s own OAuth 2.0 route.";
  if (composio.managedOAuth === true) return "In the Composio catalog, with a managed OAuth app.";
  if (composio.managedOAuth === false) return "In the Composio catalog, no managed app. Bring your own.";
  return composio.slug ? "Managed OAuth availability is unknown." : "Not in the Composio catalog.";
}

/** Public OAuth metadata as two Mono lines, or the plain statement that none was found. */
function Probe({ probe, ended }: { probe: Guide["oauthProbe"] | undefined; ended: boolean }) {
  if (!probe?.discoveryUrl && !probe?.portalHttpStatus) {
    return ended ? <p className="m-0 mt-1.5 text-[13px] text-[var(--log-muted)]">No discovery document found.</p> : null;
  }
  const facts = [
    probe.pkceSupported === true ? "PKCE S256" : probe.pkceSupported === false ? "No S256 advertised" : null,
    probe.scopesSupportedCount !== undefined ? `${probe.scopesSupportedCount} scopes listed` : null,
  ].filter(Boolean);
  return (
    <dl className={styles.probe} aria-label="Public metadata">
      <dt>Public metadata</dt>
      {probe.discoveryUrl && (
        <dd>
          GET {hostPath(probe.discoveryUrl)} <span className={styles.ok}>200</span>
          {facts.length > 0 && `  ${facts.join("  ")}`}
        </dd>
      )}
      {probe.portalHttpStatus !== undefined && (
        <dd>
          Portal {hostPath(probe.portalFinalUrl) ?? ""} <span className={probe.portalHttpStatus < 400 ? styles.ok : undefined}>{probe.portalHttpStatus}</span>
        </dd>
      )}
    </dl>
  );
}

function PhaseBody({ phase, run }: { phase: Phase; run: RunState }) {
  const [all, setAll] = useState(false);
  const ended = phase.state !== "running" && phase.state !== "pending";
  const lines: string[] = [];
  if (phase.id === "identify") {
    const host = hostPath(run.resolved?.website);
    if (host) lines.push(host);
    const composio = composioLine(run.guide.composio);
    if (composio) lines.push(composio);
    else if (phase.state === "running") lines.push("Matching the name to the provider.");
  } else {
    for (const step of phase.steps) {
      if (step.tag === "handoff") continue;
      const text = step.detail ?? (phase.state === "running" ? step.label : null);
      if (text && !lines.includes(text)) lines.push(text);
    }
  }
  if (phase.id === "build" && run.phase === "done" && !run.replay && run.guide.sources) {
    const sources = run.guide.sources.length;
    const seconds = run.done?.seconds;
    lines.push(!seconds
      ? `Saved guide validated against the schema, with ${sources} ${sources === 1 ? "source" : "sources"}.`
      : `Guide ready in ${seconds} seconds from ${sources} ${sources === 1 ? "source" : "sources"}.`);
  }
  const shown = all ? lines : lines.slice(-VISIBLE);
  const domains = phase.id === "read" ? uniqueDomains(run.sources.length ? run.sources : (run.guide.sources ?? [])) : [];
  const attempt = phase.steps.find((step) => step.tag === "handoff");
  const shots = phase.steps.flatMap((step) => step.shots);
  const newest = shots.at(-1);
  const stop = attempt ? handoff(attempt.detail, newest ? captionUrl(newest.caption) : null) : null;

  return (
    <>
      {shown.length > 0 && (
        <ul className={styles.sub}>
          {shown.map((line) => <li key={line}>{line}</li>)}
        </ul>
      )}
      {lines.length > VISIBLE && (
        <button type="button" className={styles.showAll} aria-expanded={all} onClick={() => setAll((value) => !value)}>
          {all ? "Show fewer" : `Show all ${lines.length}`}
        </button>
      )}
      {domains.length > 0 && (
        <ul className={styles.domains} aria-label="Source domains">
          {domains.slice(0, DOMAINS).map(({ domain }) => <li key={domain} className={`${styles.domain} ${styles.fade}`}>{domain}</li>)}
          {domains.length > DOMAINS && <li className={styles.domain}>+{domains.length - DOMAINS}</li>}
        </ul>
      )}
      {phase.id === "probe" && <Probe probe={run.guide.oauthProbe} ended={ended} />}
      {newest && (
        <div className={`${styles.shot} ${styles.fade}`}>
          <BrowserFrame src={newest.url} url={captionUrl(newest.caption)} alt={newest.caption} />
        </div>
      )}
      {stop && (
        <p className={styles.caption}>
          {stop.label}
          {stop.detail && <span className="block text-[var(--log-muted)]">{stop.detail}</span>}
        </p>
      )}
      {phase.state === "failed" && run.error && <p className={styles.failMsg} role="alert">{run.error.message}</p>}
    </>
  );
}

/** Exactly four phases. Sub lines come from the pipeline's own step events, newest last. */
export function Timeline({ run, title, footer }: { run: RunState; title: string; footer?: React.ReactNode }) {
  const list = phases(run);
  const current = list.find((phase) => phase.state === "running");
  return (
    <section className={styles.log} aria-labelledby="timeline-title">
      <div className={styles.logHead}>
        <h2 id="timeline-title" className="m-0 text-[13px] font-semibold text-[var(--log-ink)]">{title}</h2>
        <span className="sr-only" aria-live="polite">{current ? `Now: ${current.label}` : ""}</span>
      </div>
      <ol className={styles.phases}>
        {list.map((phase, index) => (
          <li key={phase.id} className={styles.phase} data-state={phase.state} aria-current={phase.state === "running" ? "step" : undefined}>
            <span className={styles.glyph}><Glyph state={phase.state} /></span>
            <div className="min-w-0">
              <div className={styles.phaseHead}>
                <p className={styles.phaseLabel}>
                  <span className="sr-only">Phase {index + 1}, {phase.state}: </span>
                  {phase.label}
                </p>
                {phase.seconds !== null && <span className={styles.secs}>{phase.seconds}s</span>}
              </div>
              <PhaseBody phase={phase} run={run} />
            </div>
          </li>
        ))}
      </ol>
      {footer && <div className={styles.logFoot}>{footer}</div>}
    </section>
  );
}
