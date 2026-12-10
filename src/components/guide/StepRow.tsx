"use client";

import { useState, type ReactNode } from "react";
import { stepDuration } from "@/lib/derive";
import type { Guide } from "@/lib/guide-schema";
import { stepChecked } from "@/lib/plan-state";
import { Citations, ExternalLink, Tag } from "./GuideUI";
import { ARTIFACT_LABELS, stepFiles } from "./workbench-data";
import { useWorkbench } from "./WorkbenchState";
import styles from "./workbench.module.css";

const ACTORS = { agent: "Agent", both: "Agent + You", human: "You" } as const;

export function StepRow({ step, index, next, setNext, submission }: {
  step: Guide["steps"][number]; index: number; next: number | null; setNext: (index: number | null) => void; submission?: ReactNode;
}) {
  const { guide, active, app, submitted, plan, files, act, openArtifact } = useWorkbench();
  const [expanded, setExpanded] = useState<boolean | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const isSubmit = Boolean(submission);
  const checked = isSubmit ? submitted !== null : stepChecked(app.done, index);
  const open = expanded ?? next === index;
  const id = `step-${step.id}`;
  const duration = stepDuration(step.duration, isSubmit);
  const targets = stepFiles(step, guide.slug);
  const directFiles = files.flatMap(({ artifact }) => artifact.available && targets.includes(artifact.id) ? [artifact] : []);
  const handoff = files.find(({ artifact }) => artifact.id === "coding-agent-handoff" && artifact.available)?.artifact;
  const previews = directFiles.length ? directFiles : step.actor !== "human" && handoff?.available ? [handoff] : [];

  return (
    <li id={id} className={styles.step} data-next={next === index && !checked} data-checked={checked}>
      <div className={styles.stepHeading}>
        {isSubmit ? <span className={styles.submitGlyph} aria-hidden="true">{checked ? "✓" : "↗"}</span> : (
          <label className={styles.stepCheck}>
            <input type="checkbox" aria-label={`Complete ${step.title}`} checked={checked} disabled={!plan.ready} onChange={(event) => {
              const done = event.target.checked;
              act({ type: "toggleStep", index, checked: done });
              if (done) {
                setExpanded(false);
                const pending = active.steps.filter((item) => item.index !== index && !stepChecked(app.done, item.index));
                setNext(pending.find((item) => item.index > index)?.index ?? pending[0]?.index ?? null);
              } else {
                setExpanded(true);
                setNext(index);
              }
            }} />
          </label>
        )}
        <button type="button" className={styles.stepToggle} onClick={() => setExpanded(!open)} aria-expanded={open} aria-controls={`${id}-detail`}>
          <span className={styles.stepTitle}>{step.title}</span>
          <span className={styles.stepMeta}>
            <span className={styles.actor} data-actor={step.actor}>{step.actor !== "human" && <span aria-hidden="true">&gt;_</span>} {ACTORS[step.actor]}</span>
            {duration.row && <span className={styles.duration}>{duration.row}</span>}
          </span>
          <span className={styles.chevron} aria-hidden="true">{open ? "⌃" : "⌄"}</span>
        </button>
      </div>
      <div id={`${id}-detail`} className={styles.stepDetail} hidden={!open}>
        <p>{step.detail}<Citations sources={guide.sources} ids={step.evidence.sourceIds} /></p>
        {duration.detail && <p className={styles.small}>{duration.detail}</p>}
        {(step.agentCan || step.humanMust) && (
          <dl className={styles.actorDetail}>
            {step.agentCan && <div><dt>Agent does</dt><dd>{step.agentCan}</dd></div>}
            {step.humanMust && <div><dt>You do</dt><dd>{step.humanMust}</dd></div>}
          </dl>
        )}
        <div className={styles.actions}>
          {step.url && /^https?:\/\//i.test(step.url) && <ExternalLink href={step.url}>
            Open {new URL(step.url).hostname === "console.cloud.google.com" ? "Google Cloud console" : new URL(step.url).hostname}
          </ExternalLink>}
          {previews.map((file) => <button type="button" key={file.id} className={styles.secondary}
            aria-expanded={preview === file.id} aria-controls={`${id}-file-preview`}
            onClick={() => setPreview(preview === file.id ? null : file.id)}>Preview {ARTIFACT_LABELS[file.id]}</button>)}
        </div>
        {previews.map((file) => file.id === preview && (
          <div key={file.id} className={styles.inlinePreview} id={`${id}-file-preview`}>
            <pre tabIndex={0}><code>{file.text.split("\n").slice(0, 8).join("\n")}</code></pre>
            <button type="button" className={styles.textButton} onClick={() => openArtifact(file.id)}>Open full file</button>
          </div>
        ))}
        {step.evidence.status !== "sourced" && (
          <p className={styles.evidenceNote}>
            <Tag tone={step.evidence.status === "tested" ? "agent" : "unknown"}>
              {{ tested: "Tried in a real browser", inferred: "Our reasoning", uncertain: "Not confirmed" }[step.evidence.status]}
            </Tag>
            {step.evidence.note && <> {step.evidence.note}</>}
          </p>
        )}
      </div>
      {submission}
    </li>
  );
}
