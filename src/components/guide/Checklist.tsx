"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import { buildArtifact } from "@/lib/artifacts";
import { actionableRequirement, isIsoDate, managedSetup, providerShort, rejectionTrap, remainingCutover, requirementOwner, reviewSteps } from "@/lib/derive";
import { composioDocsUrl } from "@/lib/format";
import type { RequirementOwner } from "@/lib/guide-schema";
import { requirementReadiness, stepChecked } from "@/lib/plan-state";
import { Citations, CopyControl, ExternalLink, Tag } from "./GuideUI";
import { RequirementCheck } from "./RequirementCheck";
import { StepRow } from "./StepRow";
import { WaitingRoom } from "./WaitingRoom";
import { OWNERS, artifactName, requirementFiles } from "./workbench-data";
import { useWorkbench } from "./WorkbenchState";
import styles from "./workbench.module.css";

function Readiness() {
  const { active, guide, app, artifactContext, files, openArtifact } = useWorkbench();
  const pending = requirementReadiness(active, app);
  const groups = (Object.keys(OWNERS) as RequirementOwner[]).flatMap((owner) => {
    const owned = active.requirements.filter(({ requirement }) => actionableRequirement(requirement) && requirementOwner(requirement) === owner);
    // Traps lead each owner's list, so the mark is the first thing read and not one tag among many.
    const items = [...owned].sort((a, b) => Number(Boolean(rejectionTrap(active, b.index))) - Number(Boolean(rejectionTrap(active, a.index))));
    return items.length ? [{ owner, items }] : [];
  });
  const granted = active.requirements.filter(({ requirement }) => !actionableRequirement(requirement));
  // Emerald means done. Until every item is ready the gate stays slate, and the traps carry their own mark.
  const tone = pending.total > 0 && pending.ready === pending.total ? "instant" : "unknown";

  function handoff(indices: number[]) {
    const drafts = indices.map((index) => buildArtifact("teammate-handoff", { ...artifactContext, requirementIndex: index }));
    const error = drafts.find((file) => !file.available);
    if (error && !error.available) throw new Error(error.reason);
    return drafts.flatMap((file) => file.available ? [file.text.trimEnd()] : []).join("\n\n");
  }

  return (
    <li className={styles.readiness} data-tone={tone} id="submission-readiness">
      <div className={styles.split}>
        <h3>Submission readiness</h3>
        <Tag tone={tone}>{pending.ready} of {pending.total} ready</Tag>
      </div>
      {pending.unresolvedHighRisk.length > 0 && <p className={styles.small}>
        {pending.unresolvedHighRisk.length} {pending.unresolvedHighRisk.length === 1 ? "rejection trap" : "rejection traps"} still open. Reviewers return submissions for these.
      </p>}
      <div className={styles.ownerGroups}>
        {groups.map(({ owner, items }) => {
          const unchecked = items.filter(({ index }) => !app.readyRequirements?.includes(index));
          return (
            <section key={owner} aria-label={OWNERS[owner]} className={styles.ownerGroup}>
              <div className={styles.ownerHead}>
                <h4>{OWNERS[owner]} <span>{items.length - unchecked.length}/{items.length}</span></h4>
                <CopyControl ghost disabled={!unchecked.length} label={unchecked.length ? "Copy handoff" : "All ready"}
                  name={unchecked.length ? `Copy handoff for ${OWNERS[owner]}, ${unchecked.length} open` : `Nothing left for ${OWNERS[owner]}`}
                  getText={() => handoff(unchecked.map(({ index }) => index))} />
              </div>
              {items.map(({ requirement, index }) => {
                const target = requirementFiles(requirement.label).find((id) => files.some(({ artifact }) => artifact.available && artifact.id === id));
                return (
                  <RequirementCheck key={index} index={index} requirement={requirement} prefix={guide.slug}
                    meta={target && <button type="button" className={styles.textButton} onClick={() => openArtifact(target)}>Open {artifactName(target)}</button>}
                    action={<CopyControl icon label="Copy teammate handoff" name={`Copy teammate handoff for ${requirement.label}`} getText={() => handoff([index])} />} />
                );
              })}
            </section>
          );
        })}
      </div>
      {granted.length > 0 && (
        <details className={styles.configMore}>
          <summary>What {active.production.decisionOwner ?? providerShort(guide)} must grant</summary>
          <ul>{granted.map(({ index, requirement }) => (
            <li key={index}>{requirement.label} <Citations sources={guide.sources} ids={requirement.evidence.sourceIds} /></li>
          ))}</ul>
        </details>
      )}
    </li>
  );
}

function SubmitControl() {
  const { active, app, submitted, today, act, plan } = useWorkbench();
  const [date, setDate] = useState<string | null>(null);
  const back = useRef<HTMLButtonElement>(null);
  const dateInput = useRef<HTMLInputElement>(null);
  const risks = requirementReadiness(active, app).unresolvedHighRisk;
  const showDate = date !== null;
  const hasRisks = risks.length > 0;
  useEffect(() => {
    if (!showDate) return;
    if (hasRisks) back.current?.focus();
    else dateInput.current?.focus();
  }, [showDate, hasRisks]);

  if (submitted) return <div className={styles.submitActions}><a className={styles.link} href="#waiting-room">View submission status</a></div>;
  if (date === null) return (
    <div className={styles.submitActions}>
      <button type="button" className={styles.primary} disabled={!plan.ready} onClick={() => setDate(today)}>Mark as submitted</button>
    </div>
  );
  return (
    <form className={styles.submitForm} data-tone={hasRisks ? "wall" : "unknown"} onSubmit={(event) => {
      event.preventDefault();
      if (!isIsoDate(date) || date > today) return;
      act({ type: "recordSubmission", date });
      setDate(null);
      requestAnimationFrame(() => document.getElementById("review-status-title")?.focus());
    }}>
      {hasRisks && (
        <>
          <h4>{risks.length} {risks.length === 1 ? "rejection trap is" : "rejection traps are"} still unchecked</h4>
          <ul>{risks.map(({ index, requirement }) => <li key={index}>{requirement.label}</li>)}</ul>
        </>
      )}
      <div className={styles.actions}>
        <label className={styles.field}><span>Submitted on</span>
          <input ref={dateInput} type="date" required value={date} max={today} onChange={(event) => setDate(event.target.value)} />
        </label>
        <button ref={back} type="button" className={styles.secondary} onClick={() => {
          setDate(null);
          requestAnimationFrame(() => document.querySelector<HTMLInputElement>("#submission-readiness input")?.focus());
        }}>{hasRisks ? "Go back to the list" : "Cancel"}</button>
        <button type="submit" className={hasRisks ? styles.wallButton : styles.primary}>{hasRisks ? "Mark submitted anyway" : "Confirm"}</button>
      </div>
    </form>
  );
}

function ManagedSetup() {
  const { guide, active, act, openArtifact } = useWorkbench();
  return (
    <section id="managed-setup" className={styles.card}>
      <h2>Managed setup</h2>
      <p>{managedSetup(active).action}</p>
      <ol className={styles.managedSteps}>
        <li>Create an auth config with Composio&apos;s managed app. <button type="button" className={styles.textButton}
          onClick={() => openArtifact("composio-auth-config")}>Open auth config</button></li>
        <li>Create a Connect Link for a user and complete provider consent.</li>
        <li>Run one tool call that uses the operation you need.</li>
      </ol>
      {guide.composio.slug && <ExternalLink href={composioDocsUrl(guide.composio.slug)}>Open Composio toolkit docs</ExternalLink>}
      <h3>What you trade</h3>
      {active.route?.managedBridgeNote && <p>{active.route.managedBridgeNote}</p>}
      <ul>
        <li>Composio&apos;s app name appears on the consent screen.</li>
        <li>The managed app&apos;s rate limits apply.</li>
        <li>{guide.composio.managedScopes?.length ? (
          <>Documented scopes include <code>{guide.composio.managedScopes.join(", ")}</code>.</>
        ) : "Confirm the scopes on the consent screen with a test account."}</li>
      </ul>
      <button type="button" className={styles.textButton} onClick={() => act({ type: "selectAuth", auth: "custom" })}>Set up your own OAuth app</button>
    </section>
  );
}

type IndexedStep = ReturnType<typeof useWorkbench>["active"]["steps"][number];

function StepList({ steps, submitIndex }: { steps: IndexedStep[]; submitIndex?: number | null }) {
  const { app, submitted } = useWorkbench();
  const [focusedStep, setFocusedStep] = useState<number | null>();
  const first = steps.find(({ index }) => index === submitIndex ? !submitted : !stepChecked(app.done, index))?.index ?? null;
  const next = focusedStep !== undefined && steps.some(({ index }) => index === focusedStep && !stepChecked(app.done, index)) ? focusedStep : first;
  if (!steps.length) return null;
  return (
    <ol className={styles.steps}>
      {steps.map(({ index, step }) => (
        <Fragment key={step.id}>
          {index === submitIndex && <Readiness />}
          <StepRow step={step} index={index} next={next} setNext={setFocusedStep}
            submission={index === submitIndex ? <SubmitControl /> : undefined} />
        </Fragment>
      ))}
    </ol>
  );
}

export function Checklist() {
  const { guide, active, app, auth, submitIndex, wait, submitted } = useWorkbench();
  const managed = auth.mode === "managed";
  if (managed && !submitted) return <div id="checklist"><ManagedSetup /></div>;
  const review = active.production.reviewRequired ?? submitIndex !== null;
  const approved = wait.kind === "approved";
  const live = approved && remainingCutover(active, (index) => stepChecked(app.done, index), app.cutoverDone).length === 0;
  const phase = live ? 4 : approved ? 3 : submitted ? 2 : 1;
  const title = providerShort(guide);
  const { prep, cutover, renewal } = reviewSteps(active);
  const complete = prep.filter(({ index }) => stepChecked(app.done, index)).length;
  const stepsDone = prep.length > 0 && complete === prep.length;

  return (
    <section id="checklist" className={styles.lifecycle} aria-label="Setup and approval">
      {managed && <ManagedSetup />}
      {review ? <ol className={styles.phases}>
        {["Prepare", `Waiting on ${title}`, "Go live"].map((label, index) => (
          <li key={label} aria-current={phase === index + 1 ? "step" : undefined} data-complete={phase > index + 1}>
            <span aria-hidden="true">{phase > index + 1 ? "✓" : index + 1}</span>{label}
          </li>
        ))}
      </ol> : <h2>{stepsDone ? "Live" : "Set up"}</h2>}

      {submitted ? (
        <>
          <details className={styles.prepared}>
            <summary>Prepared {complete} of {prep.length} steps <span>Show steps</span></summary>
            <StepList key={active.routeId} steps={approved ? prep : [...prep, ...cutover]} submitIndex={submitIndex} />
          </details>
          {wait.kind !== "not-submitted" && <WaitingRoom key={active.routeId}
            followOn={<StepList steps={cutover} />} recurring={renewal.length ? <StepList steps={renewal} /> : null} />}
        </>
      ) : (
        <StepList key={active.routeId} steps={prep} submitIndex={submitIndex} />
      )}
    </section>
  );
}
