"use client";

import { BrowserFrame } from "@/components/runway/BrowserFrame";
import type { StepStatus } from "@/lib/generate/events";
import styles from "./generate.module.css";
import { captionUrl, handoff, uniqueDomains, type RunState, type RunStep } from "./run-state";

/** The pipeline's step ids, in run order, with the names this page uses for them. */
const CANONICAL: Array<[id: string, label: string]> = [
  ["resolve", "Identify the app"],
  ["research", "Read the developer docs"],
  ["attempt", "Try the developer setup"],
  ["synthesis", "Write the guide"],
];
const EXTRA_LABEL: Record<string, string> = { queued: "Wait for the run ahead of yours", save: "Save the guide" };
const KNOWN = new Set([...CANONICAL.map(([id]) => id), ...Object.keys(EXTRA_LABEL)]);

type Row = { id: string; label: string; step: RunStep | null };

function rows(steps: RunStep[]): Row[] {
  const byId = new Map(steps.map((step) => [step.id, step]));
  const unknown = steps.filter((step) => !KNOWN.has(step.id));
  const list: Row[] = [];
  const queued = byId.get("queued");
  if (queued) list.push({ id: "queued", label: EXTRA_LABEL.queued, step: queued });
  for (const [id, label] of CANONICAL) {
    const step = byId.get(id) ?? null;
    // A run that reports its own steps (the dev mock) gets no placeholder rows.
    if (step || !unknown.length) list.push({ id, label, step });
    if (id === "synthesis" && byId.has("save")) list.push({ id: "save", label: EXTRA_LABEL.save, step: byId.get("save")! });
  }
  for (const step of unknown) list.push({ id: step.id, label: step.label, step });
  return list;
}

function Glyph({ status }: { status: StepStatus | "pending" | "handoff" | "cancelled" }) {
  const common = { width: 18, height: 18, viewBox: "0 0 18 18", "aria-hidden": true, className: "flex-none" } as const;
  if (status === "ok")
    return (
      <svg {...common}>
        <circle cx="9" cy="9" r="8" fill="var(--done)" />
        <path d="M5.4 9.2 7.8 11.5 12.6 6.6" stroke="var(--panel)" strokeWidth="1.8" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  if (status === "running")
    return (
      <svg {...common}>
        <circle cx="9" cy="9" r="7.25" fill="var(--agent-wash)" stroke="var(--agent)" strokeWidth="1.5" />
        <circle cx="9" cy="9" r="3" fill="var(--agent)" />
      </svg>
    );
  if (status === "handoff" || status === "stop")
    return (
      <svg {...common}>
        <circle cx="9" cy="9" r="8" fill="var(--ink)" />
        <path d="M5.5 9h6M9.2 6.3 11.9 9l-2.7 2.7" stroke="var(--panel)" strokeWidth="1.6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  if (status === "error")
    return (
      <svg {...common}>
        <circle cx="9" cy="9" r="8" fill="var(--stop)" />
        <path d="m6.4 6.4 5.2 5.2m0-5.2-5.2 5.2" stroke="var(--panel)" strokeWidth="1.7" strokeLinecap="round" />
      </svg>
    );
  if (status === "cancelled")
    return (
      <svg {...common}>
        <circle cx="9" cy="9" r="7.25" fill="none" stroke="var(--muted)" strokeWidth="1.5" />
        <rect x="6.5" y="6.5" width="5" height="5" rx="1" fill="var(--muted)" />
      </svg>
    );
  return (
    <svg {...common}>
      <circle cx="9" cy="9" r="7.25" fill="none" stroke="var(--line-strong)" strokeWidth="1.5" strokeDasharray="2.6 2.4" />
    </svg>
  );
}

function hostOf(url: string | undefined): string | null {
  if (!url) return null;
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
}

function plural(count: number, one: string, many = `${one}s`) {
  return `${count} ${count === 1 ? one : many}`;
}

function Shots({ shots, ended }: { shots: RunStep["shots"]; ended: boolean }) {
  if (!shots.length) return null;
  const newest = shots[shots.length - 1];
  const older = shots.slice(0, -1).reverse();
  const landed = captionUrl(newest.caption);
  const host = landed ? landed.replace(/^https:\/\//, "") : null;
  return (
    <div className="mt-3 grid gap-2">
      <div key={newest.url} className={styles.fade}>
        <BrowserFrame src={newest.url} url={captionUrl(newest.caption)} alt={newest.caption} />
        <p className="t-small muted m-0 mt-1.5 [overflow-wrap:anywhere]">
          {ended && host ? (
            <>
              <span className="mono text-[12px]" title={landed ?? undefined}>
                {host}
              </span>
              , the last page the browser opened.
            </>
          ) : (
            newest.caption.replace(/ \([^)]*\)\./, ".")
          )}
        </p>
      </div>
      {older.length > 0 && (
        <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
          {older.map((shot) => (
            <li key={shot.url} className={styles.thumb}>
              <a href={shot.url} target="_blank" rel="noreferrer" aria-label={`Open screenshot: ${shot.caption}`}>
                {/* eslint-disable-next-line @next/next/no-img-element -- served by a route handler */}
                <img src={shot.url} alt="" loading="lazy" />
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function detailFor(row: Row, run: RunState): string | undefined {
  const step = row.step;
  if (!step) return undefined;
  if (run.replay) return step.detail;
  const sourceCount = run.guide.sources?.length ?? run.sources.length;
  switch (row.id) {
    case "resolve":
      return hostOf(run.resolved?.website) ?? step.detail ?? (step.status === "running" ? "Matching the name to the provider" : undefined);
    case "research":
      if (step.status === "ok") return sourceCount ? `Read ${plural(sourceCount, "page")}` : step.detail;
      return [step.detail, run.sources.length ? `${plural(run.sources.length, "page")} found so far` : null].filter(Boolean).join(" ") || "Searching the provider's docs";
    case "attempt":
      if (step.tag === "handoff") return step.detail;
      return step.detail ?? "Opening a fresh browser session";
    case "synthesis":
      if (step.status === "ok" && run.guide.steps) return `${plural(run.guide.steps.length, "step")}, checked against the schema`;
      return step.detail ?? "Turning the notes into steps, waits and blockers";
    case "save":
      return step.status === "ok" && run.resolved ? `/g/${run.resolved.slug}` : step.detail;
    default:
      return step.detail;
  }
}

function LogRow({ row, run }: { row: Row; run: RunState }) {
  const { step } = row;
  const ended = run.phase !== "running";
  const isHandoff = step?.tag === "handoff";
  // The browser attempt reports "ok" after each page and always ends with a handoff, so "ok" means it is still going.
  const live = step?.status === "running" || (row.id === "attempt" && step?.status === "ok");
  const status = !step ? "pending" : isHandoff ? "handoff" : live && ended ? (run.phase === "error" ? "error" : "cancelled") : live ? "running" : step.status;
  const landed = step?.shots.length ? captionUrl(step.shots[step.shots.length - 1].caption) : null;
  const wall = isHandoff ? handoff(step?.detail, landed) : null;
  const label = wall ? wall.label : run.replay ? step?.label ?? row.label : row.label;
  const detail = (wall ? (wall.detail ?? step?.detail) : detailFor(row, run)) ?? (!step ? (ended ? "Not reached" : undefined) : undefined);
  const domains = row.id === "research" ? uniqueDomains(run.sources.length ? run.sources : (run.guide.sources ?? [])) : [];
  const latest = row.id === "research" && step?.status === "running" && !ended ? run.sources[run.sources.length - 1] : undefined;

  return (
    <li className="grid grid-cols-[18px_minmax(0,1fr)] gap-x-3 px-4 py-3 sm:px-5" aria-current={live && !ended ? "step" : undefined}>
      <span className="pt-0.5">
        <Glyph status={status} />
      </span>
      <div className="min-w-0">
        <p className={`m-0 text-[14px] font-semibold leading-[22px] ${step ? "" : "muted font-medium"}`}>{label}</p>
        {detail && <p className="t-small muted m-0 [overflow-wrap:anywhere]">{detail}</p>}
        {domains.length > 0 && (
          <ul className="m-0 mt-2 flex list-none flex-wrap gap-1.5 p-0" aria-label="Sites read">
            {domains.map(({ domain, count }) => (
              <li key={domain} className={`${styles.domain} ${styles.fade}`}>
                {domain}
                {!run.replay && count > 1 && <span className="muted tnum ml-1.5">{count}</span>}
              </li>
            ))}
          </ul>
        )}
        {latest && (
          <p key={latest.url} className={`t-small muted m-0 mt-1.5 truncate ${styles.fade}`}>
            Latest: {latest.title}
          </p>
        )}
        {step && <Shots shots={step.shots} ended={isHandoff} />}
      </div>
    </li>
  );
}

/** One row per pipeline step, updated in place as its status changes. */
export function RunLog({ run }: { run: RunState }) {
  return (
    <section className="panel overflow-hidden" aria-labelledby="run-log-title">
      <h2 id="run-log-title" className="t-row m-0 border-b border-line px-4 py-3 sm:px-5">
        Run log
      </h2>
      <ol className="hairlines m-0 list-none p-0">
        {rows(run.steps).map((row) => (
          <LogRow key={row.id} row={row} run={run} />
        ))}
      </ol>
    </section>
  );
}
