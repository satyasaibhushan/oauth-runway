"use client";

import { useEffect, useId, useRef } from "react";
import { DownloadIcon } from "@/components/icons";
import type { Artifact, ArtifactId } from "@/lib/artifacts";
import { highlight, placeholderCount } from "@/lib/highlight";
import { requirementReadiness, stepChecked } from "@/lib/plan-state";
import { daysBetween, managedSetup, remainingCutover, reviewSteps } from "@/lib/derive";
import { CopyControl, downloadFile, nextChoice, Sheet, Tag } from "./GuideUI";
import { ARTIFACT_LABELS } from "./workbench-data";
import { useWorkbench } from "./WorkbenchState";
import styles from "./workbench.module.css";

const TOKEN_STYLE = { key: styles.tokenKey, str: styles.tokenString, num: styles.tokenNumber, com: styles.tokenComment,
  punct: styles.tokenPunctuation, variable: styles.tokenVariable, empty: styles.tokenEmpty };
const FILE_KIND = { "application/yaml": "yaml", "application/json": "json", "text/markdown": "md", "text/plain": "txt" } as const;

const TABLE_ROW = /^\s*\|.*\|\s*$/;

/**
 * Pads the cells of each Markdown table so its columns line up in monospace.
 * Display only: copy and download still give the file as written.
 */
function alignTables(text: string): string {
  const lines = text.split("\n");
  for (let start = 0; start < lines.length; start++) {
    if (!TABLE_ROW.test(lines[start])) continue;
    let end = start;
    while (end + 1 < lines.length && TABLE_ROW.test(lines[end + 1])) end++;
    // Escaped pipes stay inside their cell.
    const rows = lines.slice(start, end + 1).map((line) => line.trim().replace(/^\||\|$/g, "").split(/(?<!\\)\|/).map((cell) => cell.trim()));
    const widths: number[] = [];
    for (const row of rows) row.forEach((cell, column) => { if (!/^:?-+:?$/.test(cell)) widths[column] = Math.max(widths[column] ?? 0, cell.length); });
    rows.forEach((row, index) => {
      lines[start + index] = `| ${row.map((cell, column) => (/^:?-+:?$/.test(cell) ? "-".repeat(widths[column] ?? 3) : cell.padEnd(widths[column] ?? 0))).join(" | ")} |`;
    });
    start = end;
  }
  return lines.join("\n");
}

/** Marks a scroller whose content runs past its right edge, so the fade shows only when there is more to see. */
function useRightFade(key: string) {
  const ref = useRef<HTMLPreElement>(null);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const sync = () => {
      node.parentElement?.setAttribute("data-fade", String(node.scrollWidth - node.clientWidth - node.scrollLeft > 4));
      node.parentElement?.style.setProperty("--scrollbar", `${node.offsetWidth - node.clientWidth}px`);
    };
    sync();
    node.addEventListener("scroll", sync, { passive: true });
    const observer = new ResizeObserver(sync);
    observer.observe(node);
    return () => {
      node.removeEventListener("scroll", sync);
      observer.disconnect();
    };
  }, [key]);
  return ref;
}

function CodeView({ artifact }: { artifact: Extract<Artifact, { available: true }> }) {
  const { settings, active } = useWorkbench();
  const numbered = !artifact.mime.startsWith("text/");
  const authUrl = artifact.id === "oauth-auth-url";
  const source = authUrl ? artifact.text.replace(/([?&])/g, "\n$1") : artifact.mime === "text/markdown" ? alignTables(artifact.text) : artifact.text;
  const text = source.replace(/\n$/, "");
  const lines = highlight(text, artifact.mime, [
    ...Object.values(settings.config), ...Object.values(settings.details), ...active.scopes.map(({ name }) => name),
  ]);
  const rows = text.split("\n");
  const ref = useRightFade(text);
  return (
    <div className={styles.codeWrap}>
      <pre ref={ref} className={styles.code} data-structured={numbered || authUrl} data-wrap={authUrl} tabIndex={0} aria-label={artifact.filename}>
        <code>{lines.map((line, index) => (
          <span key={index} className={styles.codeLine} data-table={!numbered && TABLE_ROW.test(rows[index] ?? "")}>
            {numbered && <span className={styles.lineNumber} aria-hidden="true">{index + 1}</span>}
            <span>{line.map(({ text, kind }, token) => <span key={token} className={kind && TOKEN_STYLE[kind]}>{text}</span>)}</span>
          </span>
        ))}</code>
      </pre>
    </div>
  );
}

function ArtifactFile({ artifact }: { artifact: Artifact }) {
  const { active, app, guide } = useWorkbench();
  if (!artifact.available) return (
    <div className={styles.emptyFile}>
      <p>{artifact.reason}</p>
    </div>
  );
  const placeholders = placeholderCount(artifact.text);
  const pending = active.steps.filter(({ index }) => !stepChecked(app.done, index)).length;
  const mail = artifact.href?.startsWith("mailto:");
  return (
    <>
      {artifact.id === "coding-agent-handoff" && <p className={styles.small}>{pending} {pending === 1 ? "step left" : "steps left"} for your agent. Updates as you check steps off.</p>}
      <div className={styles.file}>
        <div className={styles.fileBar}>
          <div className={styles.fileName}>
            <Tag tone="agent">{FILE_KIND[artifact.mime]}</Tag>
            <span title={artifact.filename}>{artifact.filename}</span>
          </div>
          <div className={styles.fileActions}>
            <CopyControl icon label="Copy" name={`Copy ${artifact.filename}`} getText={() => artifact.text}
              copied={placeholders ? `Copied with ${placeholders} ${placeholders === 1 ? "placeholder" : "placeholders"}` : "Copied"} />
            <button type="button" className={styles.iconButton} aria-label={`Download ${artifact.filename}`} title="Download"
              onClick={() => downloadFile(artifact.filename, artifact.mime, artifact.text)}><DownloadIcon /></button>
          </div>
        </div>
        {placeholders > 0 && <p className={styles.fillNote}>{placeholders} {placeholders === 1 ? "value" : "values"} to fill, marked in amber.</p>}
        <CodeView artifact={artifact} />
      </div>
      {artifact.requestBody && <CopyControl label="Copy API request body" getText={() => artifact.requestBody ?? ""} />}
      {artifact.id === "provider-eta-email" && (
        <div className={styles.emailActions}>
          {artifact.href && <a className={styles.secondary} href={artifact.href} target={mail ? undefined : "_blank"} rel="noreferrer">
            {mail ? "Open in mail app" : "Open provider contact ↗"}
          </a>}
          {guide.reviewContact && <p className={styles.small}>{guide.reviewContact.label}</p>}
          <p className={styles.small}>Copy a draft or open the provider’s contact page to follow up.</p>
        </div>
      )}
      {artifact.notes?.length ? (
        <div className={styles.fileNotes}>
          <p>{artifact.notes[0]}</p>
          {artifact.notes.length > 1 && <details><summary>Show all notes</summary>
            <ul>{artifact.notes.slice(1).map((note) => <li key={note}>{note}</li>)}</ul>
          </details>}
        </div>
      ) : null}
    </>
  );
}

function ArtifactContent() {
  const { active, files, tab, setTab, settings } = useWorkbench();
  const id = useId();
  // Before the app has a name and a domain nearly every file has a gap, so a dot on each tab says nothing. The pane header carries the count.
  const named = Boolean(settings.config.appName && settings.config.appDomain);
  const available = files.filter(({ applicable }) => applicable).map(({ artifact }) => artifact);
  const unavailable = files.filter(({ applicable }) => !applicable);
  const preferred: ArtifactId = active.base.slug === "slack" ? "slack-manifest" : "composio-auth-config";
  const selected = available.find((file) => file.id === tab) ?? available.find((file) => file.id === preferred) ?? available[0];

  return (
    <>
      {selected && (
        <div className={styles.artifactTabs} role="tablist" aria-label="Artifact files">
          {available.map((file, index) => (
            <button
              type="button"
              key={file.id}
              role="tab"
              id={`${id}-${file.id}`}
              aria-selected={selected.id === file.id}
              aria-controls={`${id}-panel`}
              tabIndex={selected.id === file.id ? 0 : -1}
              onClick={() => setTab(file.id)}
              onKeyDown={(event) => {
                const next = nextChoice(event, index, available.length);
                if (next === null) return;
                event.preventDefault();
                setTab(available[next].id);
                document.getElementById(`${id}-${available[next].id}`)?.focus();
              }}
            >
              {named && file.available && placeholderCount(file.text) > 0 && <><i className={styles.dot} data-tone="wait" aria-hidden="true" /><span className="sr-only">Needs values: </span></>}
              {ARTIFACT_LABELS[file.id]}
            </button>
          ))}
        </div>
      )}
      {selected ? (
        <div className={styles.artifactBody} id={`${id}-panel`} role="tabpanel" aria-labelledby={`${id}-${selected.id}`}>
          <ArtifactFile key={selected.id} artifact={selected} />
        </div>
      ) : <p className={styles.small}>Check your app details to generate files.</p>}
      {unavailable.length > 0 && (
        <details className={styles.fileNotes}>
          <summary>{unavailable.length} {unavailable.length === 1 ? "file doesn’t apply" : "files don’t apply"} to this route or state</summary>
          <ul>{unavailable.map(({ artifact }) => !artifact.available &&
            <li key={artifact.id}><strong>{ARTIFACT_LABELS[artifact.id]}.</strong> {artifact.reason}</li>)}</ul>
        </details>
      )}
    </>
  );
}

function ArtifactsBar() {
  const { active, auth, app, wait, openArtifact, setOutcomesOpen, submitIndex, today, known, submitted, act, plan } = useWorkbench();
  const next = reviewSteps(active).prep.find(({ index }) => !stepChecked(app.done, index));
  const room = wait.kind !== "not-submitted";
  const live = wait.kind === "approved" && remainingCutover(active, (index) => stepChecked(app.done, index), app.cutoverDone).length === 0;
  const counter = wait.kind === "approved" ? live ? "Live" : "Go-live cutover" : wait.kind === "changes_requested" ? "Changes requested"
    : wait.kind === "scheduled" ? "Submission scheduled" : room && submitted && today ? `Day ${daysBetween(submitted, today)}${known.kind === "bounded" ? ` of ${Math.ceil(known.days.max)}` : ""}` : "";
  const readiness = requirementReadiness(active, app);
  const managed = auth.mode === "managed";
  const readyToSubmit = !managed && !room && next?.index === submitIndex;
  const prepare = !managed && !room && next && !readyToSubmit ? next : null;
  const summary = room ? counter : managed ? managedSetup(active).action : readyToSubmit
    ? `${readiness.ready} of ${readiness.total} ready` : next ? next.step.title : "Setup complete";
  const target = room ? "#waiting-room" : managed ? "#managed-setup" : next ? `#step-${next.step.id}` : "#checklist";
  return (
    <div className={styles.actionBar} data-action-bar>
      <a className={styles.barSummary} href={target} title={summary} data-counter={room}>
        {prepare && <span className="sr-only">Next step: </span>}{summary}
      </a>
      <button type="button" className={styles.secondary} aria-haspopup="dialog" onClick={() => openArtifact()}>Artifacts</button>
      {room && wait.kind !== "approved" && wait.kind !== "scheduled" && <button type="button" className={styles.primary}
        aria-haspopup="dialog" onClick={() => setOutcomesOpen(true)}>Heard back?</button>}
      {readyToSubmit && <a className={styles.primary} href={target}>Submit</a>}
      {prepare && <button type="button" className={styles.primary} disabled={!plan.ready} aria-label={`Mark done: ${prepare.step.title}`}
        onClick={() => act({ type: "toggleStep", index: prepare.index, checked: true })}>Done</button>}
    </div>
  );
}

export function ArtifactsPane() {
  const { mobile, files, artifactsOpen, setArtifactsOpen, artifactHeading } = useWorkbench();
  const applicable = files.filter(({ applicable }) => applicable);
  const gaps = applicable.filter(({ artifact }) => artifact.available && placeholderCount(artifact.text) > 0).length;
  const needs = gaps > 0 && <Tag tone="wait">{gaps} {gaps === 1 ? "file needs" : "files need"} values</Tag>;
  if (mobile) return (
    <>
      <ArtifactsBar />
      <Sheet title="Artifacts" open={artifactsOpen} onClose={() => setArtifactsOpen(false)}>
        {needs && <p className={styles.small}>{needs}</p>}
        <ArtifactContent />
      </Sheet>
    </>
  );
  return (
    <aside className={styles.artifacts} aria-labelledby="artifacts-title">
      <div className={styles.split}>
        <h2 id="artifacts-title" ref={artifactHeading} tabIndex={-1}>Artifacts <span className={styles.fileCount}>{applicable.length}</span></h2>
        {needs}
      </div>
      <ArtifactContent />
    </aside>
  );
}
