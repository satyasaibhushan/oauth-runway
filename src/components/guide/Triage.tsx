"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { AppIcon } from "@/components/runway/AppIcon";
import { actorCounts, appDates, firstSentence, managedAvailable, providerShort, resolveRoute, shortDate, type KnownWait } from "@/lib/derive";
import { DIFFICULTIES, DIFFICULTY_META, formatDays, formatMinutes } from "@/lib/format";
import { DEFAULT_REDIRECT_URI } from "@/lib/config-state";
import type { AuthMode } from "@/lib/plan-state";
import { storedPlanHref } from "@/lib/use-plan";
import { Citations, CopyControl, SourceLinks, Tag } from "./GuideUI";
import { GATE, RENEWAL } from "./workbench-data";
import { useWorkbench } from "./WorkbenchState";
import styles from "./workbench.module.css";

const AUTH_LABEL = { managed: "Composio managed auth", custom: "Your own OAuth app" } as const;
const COST_LABEL = { free: "Free", $: "Low", $$: "Medium", $$$: "High", unknown: "Not published" } as const;

/** "15 to 30 minutes with prerequisites ready" keeps its figure in the tile and its condition here: "With prerequisites ready." */
function setupCondition(label: string): string | null {
  const rest = label.replace(/^(?:about |up to |under |around )?\d+(?:\s*(?:to|-)\s*\d+)?\s*(?:minutes?|mins?|hours?|hrs?|days?)\b[\s,]*/i, "").trim().replace(/\.$/, "");
  if (rest === label.trim().replace(/\.$/, "") || !rest || /^estimated$/i.test(rest)) return null;
  return `${rest[0].toUpperCase()}${rest.slice(1)}.`;
}

type Stage = NonNullable<Extract<KnownWait, { kind: "partly" }>["stages"]>[number];

function StageFact({ stage, compact }: { stage: Stage; compact: boolean }) {
  const { guide } = useWorkbench();
  return (
    <li>
      {compact ? stage.label?.replace(/, planned as [^)]* calendar days/, "") : stage.label}
      {!stage.label?.includes("(") && ` (${formatDays(stage.days)})`}. From {stage.timing?.startEvent}.
      <Citations sources={guide.sources} ids={stage.timing?.sourceIds} />
    </li>
  );
}

/** The cited review stages. `fold` shows that many and keeps the rest behind a "+N more" disclosure, so a tile stays short. */
export function StageFacts({ limit = 2, compact = false, fold }: { limit?: number; compact?: boolean; fold?: number }) {
  const { known } = useWorkbench();
  if (known.kind !== "partly" || !known.stages?.length) return null;
  const stages = known.stages.slice(0, limit);
  const shown = fold === undefined ? stages : stages.slice(0, fold);
  const rest = stages.slice(shown.length);
  return (
    <>
      <ul className={styles.stageFacts}>
        {shown.map((stage, index) => <StageFact key={index} stage={stage} compact={compact} />)}
      </ul>
      {rest.length > 0 && (
        <details className={styles.moreStages}>
          <summary>+{rest.length} more</summary>
          <ul className={styles.stageFacts}>
            {rest.map((stage, index) => <StageFact key={index} stage={stage} compact={compact} />)}
          </ul>
        </details>
      )}
    </>
  );
}

function VerdictTile({ label, value, children }: { label: string; value: string; children?: ReactNode }) {
  return (
    <div className={styles.tile}>
      <dt>{label}</dt>
      <dd key={value} className={styles.figure}>{value}</dd>
      {children && <dd className={styles.tileDetail}>{children}</dd>}
    </div>
  );
}

function Verdicts() {
  const { guide, active, auth, known, submitted, app, plan, today, files, openArtifact } = useWorkbench();
  const managed = auth.mode === "managed";
  const difficulty = managed ? "instant" : active.difficulty;
  const gate = GATE[difficulty];
  const level = DIFFICULTIES.indexOf(difficulty) + 1;
  const counts = actorCounts([{ steps: active.steps.map(({ step }) => step) }]);
  const starts = active.devReady.start ?? "immediate";
  // The figure is always the short form, so a long label can never wrap the tile. Its condition goes on the line below.
  const setup = managed ? "About 2 min" : formatMinutes(active.devReady.minutes);
  const condition = starts === "immediate" ? setupCondition(active.devReady.label) : null;
  const split = [[counts.agent, "agent"], [counts.both, "shared"], [counts.human, "you"]].filter(([count]) => count).map(([count, who]) => `${count} ${who}`).join(", ");
  const noReview = managed || active.production.reviewRequired === false || known.kind === "same-day";
  const dates = today ? appDates(known, plan.state.start, app.submitted, today, app.approved, app.review) : null;
  const waitValue = noReview ? "None" : known.kind === "bounded" ? formatDays(known.days) : "No published timeline";
  const cost = managed ? "No provider fee" : COST_LABEL[active.cost.level];
  const canAsk = files.some(({ artifact }) => artifact.id === "provider-eta-email" && artifact.available);
  const renewal = active.route?.renewal;

  return (
    <>
      <dl className={styles.verdicts}>
        <VerdictTile label="Gate" value={gate.label}>
          <span className={styles.pips} data-tone={gate.tone} role="img" aria-label={`Difficulty ${level} of 5`}>
            {DIFFICULTIES.map((item, index) => <i key={item} data-filled={index < level} />)}
          </span>
          <span>{managed ? "Composio’s app is already approved. No review for you." : DIFFICULTY_META[difficulty].meaning}</span>
        </VerdictTile>
        <VerdictTile label="Your setup effort" value={setup}>
          {managed ? "Estimated time to connect a test account." : <>
            {starts !== "immediate" && <span className={styles.prerequisite}>
              {starts === "unbounded" ? "Prerequisite has no published timeline." : "Starts after a prerequisite."} {active.devReady.prerequisite}
            </span>}
            {condition && <span>{condition}</span>}
            <span>{active.devReady.basis === "measured" ? "Measured" : "Estimated"}.{split && ` ${split}.`}</span>
          </>}
        </VerdictTile>
        <VerdictTile label="Approval wait" value={waitValue}>
          {noReview ? "No provider review for this route." : known.kind === "bounded" ? (
            <>
              {dates?.latest ? <>{providerShort(guide)} estimates a reply by <time dateTime={dates.latest}>{shortDate(dates.latest, dates.from)}</time>{submitted ? "." : " if you submit today."}</>
                : active.production.label}
              <Citations sources={guide.sources} ids={active.production.timing?.sourceIds} />
            </>
          ) : (
            <>
              <Tag tone="unknown">? {known.kind === "partly" ? "Stages only" : "Ask the decision owner"}</Tag>
              {known.kind === "partly" && <StageFacts compact fold={1} />}
              {canAsk && <button type="button" className={styles.textButton} onClick={() => openArtifact("provider-eta-email")}>Open ETA email</button>}
            </>
          )}
        </VerdictTile>
        <VerdictTile label="Estimated cost" value={cost}>
          {managed ? "Check your Composio plan for usage charges." : (
            <>
              {renewal ? active.cost.note : firstSentence(active.cost.note)}
              {renewal && <span className={styles.prerequisite}>{RENEWAL[renewal]} {renewal === "both" ? "apply" : "applies"}.</span>}
            </>
          )}
        </VerdictTile>
      </dl>
      <p className="sr-only" aria-live="polite">{active.route?.label ?? guide.name}. Gate: {gate.label}. Setup: {setup}. Approval wait: {waitValue}. Cost: {cost}.</p>
    </>
  );
}

function Policy() {
  const { guide } = useWorkbench();
  const policy = guide.aiPolicy;
  if (!policy || policy.status === "allowed") return null;
  const tone = { prohibited: "wall", restricted: "wait", "check-terms": "unknown" } as const;
  const label = { prohibited: "Prohibited", restricted: "Restricted", "check-terms": "Check terms" } as const;
  return (
    <section className={styles.policy} data-tone={tone[policy.status]} role="note" aria-label="AI agent policy">
      <div className={styles.policyHead}>
        <h2><span aria-hidden="true">◇</span> {policy.summary}</h2>
        <Tag tone={tone[policy.status]}>AI agent policy · {label[policy.status]}</Tag>
      </div>
      {/* Two lines on the first screen. The disclosure swaps them for the full terms and their sources. */}
      <p className={styles.policyLead}>{policy.detail}</p>
      <details>
        <summary>What this means for your agent</summary>
        <p>{policy.detail}</p>
        <div className={styles.links}><SourceLinks sources={guide.sources} ids={policy.evidence.sourceIds} /></div>
      </details>
    </section>
  );
}

function moveToEndOption(event: KeyboardEvent<HTMLFieldSetElement>) {
  if (event.key !== "Home" && event.key !== "End") return;
  const radios = event.currentTarget.querySelectorAll<HTMLInputElement>('input[type="radio"]:enabled');
  const option = radios[event.key === "Home" ? 0 : radios.length - 1];
  if (!option) return;
  event.preventDefault();
  option.click();
  option.focus();
}

export function Triage({ icon }: { icon?: string | null }) {
  const { guide, active, plan, auth, submitted, act, addToStack, share } = useWorkbench();
  const [switching, setSwitching] = useState<{ type: "selectRoute"; route: string } | null>(null);
  const [stackHref, setStackHref] = useState("/plan");
  const menu = useRef<HTMLDetailsElement>(null);
  const keep = useRef<HTMLButtonElement>(null);
  useEffect(() => setStackHref(storedPlanHref()), [plan.state]);
  useEffect(() => { if (switching) keep.current?.focus(); }, [switching]);

  const managed = auth.mode === "managed";
  const eligible = managedAvailable(active);
  const bridge = active.route?.managedBridgeNote;
  const difficulty = managed ? "instant" : active.difficulty;
  const inStack = plan.hasStoredGuide && !plan.shared;
  const routeOptions = guide.routes ?? [];

  function choose(action: NonNullable<typeof switching> | { type: "selectAuth"; auth: AuthMode }) {
    if (submitted && action.type === "selectRoute") setSwitching(action);
    else act(action);
  }

  return (
    <>
      <Link href="/#guides" className={styles.back}>‹ All apps</Link>
      <header className={styles.header}>
        <div className={styles.identity}>
          <AppIcon name={guide.name} path={icon} size={40} />
          <div>
            <h1>{guide.name}</h1>
            <p>{guide.provider} <span aria-hidden="true">/</span> {guide.category}</p>
          </div>
        </div>
        <div className={styles.actions}>
          {inStack ? <Link href={stackHref} className={styles.secondary}><span className={styles.doneMark}>✓</span> In your stack</Link>
            : <button type="button" className={styles.primary} disabled={!plan.ready} onClick={addToStack}>Add to stack</button>}
          <CopyControl label="Share" name="Copy a link to this guide with your progress" copied="Link copied" getText={share} disabled={!plan.ready} />
          <details ref={menu} className={styles.menu} onKeyDown={(event) => {
            if (event.key === "Escape") {
              menu.current?.removeAttribute("open");
              menu.current?.querySelector("summary")?.focus();
            }
          }}>
            <summary className={styles.secondary} aria-label="More actions">⋯</summary>
            <div>
              <CopyControl label="Copy Markdown" getText={async () => {
                const response = await fetch(`/api/guides/${guide.slug}.md?route=${encodeURIComponent(active.routeId)}`);
                if (!response.ok) throw new Error("Could not load Markdown");
                return response.text();
              }} />
              <a className={styles.secondary} href={`/api/guides/${guide.slug}`} target="_blank" rel="noreferrer">Open JSON ↗</a>
              <button type="button" className={styles.secondary} onClick={() => { menu.current?.removeAttribute("open"); window.print(); }}>Print</button>
            </div>
          </details>
        </div>
      </header>

      {plan.shared && <div className={styles.notice} data-tone="unknown">
        <p>{plan.routePreview ? "This route differs from your saved submission. Use it as your plan to replace the saved route." : "This link carries someone's progress. Adopt it to keep changes in your own plan."}</p>
        <button type="button" className={styles.secondary} onClick={plan.adopt}>Use this as my plan</button>
      </div>}
      {plan.reset.includes(guide.slug) && <div className={styles.notice} data-tone="wait">
        <p>This guide changed. Check the saved route and progress for {guide.name}.</p>
        <button type="button" className={styles.secondary} onClick={plan.dismissReset}>Dismiss</button>
      </div>}
      {plan.verifySubmission.includes(guide.slug) && <div className={styles.notice} data-tone="wait">
        <p>Check that the saved submission date is when you requested provider review.</p>
      </div>}

      <section id="triage" className={styles.console} data-tone={GATE[difficulty].tone} aria-label="OAuth route and verdict">
        {guide.composio.managedOAuth === true ? (
          <fieldset disabled={!plan.ready} className={styles.choiceGroup} onKeyDown={moveToEndOption}>
            <legend>How will you ship?</legend>
            <div className={styles.segment}>
              {(["managed", "custom"] as const).map((mode) => (
                <label key={mode} className={styles.option} data-unavailable={mode === "managed" && !eligible}>
                  <input type="radio" name="guide-auth" id={`guide-auth-${mode}`} checked={auth.mode === mode}
                    disabled={mode === "managed" && !eligible} aria-describedby={mode === "managed" && !eligible ? "guide-auth-reason" : undefined}
                    onChange={() => choose({ type: "selectAuth", auth: mode })} />
                  <span><strong>{AUTH_LABEL[mode]}</strong><small>{mode === "custom" ? "Your brand, your scopes, your limits" : eligible ? "Connect in about 2 minutes" : "Not available on this route"}</small></span>
                </label>
              ))}
            </div>
            {!eligible && <p className={styles.small} id="guide-auth-reason">{auth.reason ?? bridge ?? "This route requires your own credentials. Choose a route that supports managed auth to use Composio’s app."}</p>}
          </fieldset>
        ) : <p className={styles.small}>{guide.composio.authScheme === "API_KEY" && guide.composio.slug
          ? `Composio’s ${guide.name} toolkit connects with an API key, not OAuth. This guide covers ${providerShort(guide)}’s own OAuth 2.0 route; the auth config file holds the API key setup.`
          : guide.composio.managedOAuth === false
          ? `Composio has no managed OAuth app for ${guide.name}.` : "Managed OAuth availability is unknown."}</p>}

        {!managed && routeOptions.length > 0 && (
          <fieldset disabled={!plan.ready} className={styles.choiceGroup} onKeyDown={moveToEndOption}>
            <legend>What will your app do?</legend>
            <div className={styles.segment} data-route-options data-list={routeOptions.length > 3}>
              {routeOptions.map((route) => {
                const value = resolveRoute(guide, route.id);
                const scope = route.scopes?.[0]?.replace(/^https?:\/\/.*\//, "");
                return (
                  <label key={route.id} className={styles.option} data-tone={GATE[value.difficulty].tone}>
                    <input type="radio" name="guide-route" checked={active.routeId === route.id} onChange={() => choose({ type: "selectRoute", route: route.id })} />
                    {/* The chosen route's summary is the lead under the options, so the options stay one or two lines each. */}
                    <span title={route.summary}><strong><i className={styles.dot} aria-hidden="true" />{route.label}</strong>
                      {scope && <small className={styles.scopeHint}>{scope}</small>}
                    </span>
                  </label>
                );
              })}
            </div>
            {active.routeId === "default" && <p className={styles.small}>This plan uses the original guide. Pick an authored route to switch.</p>}
          </fieldset>
        )}
        {switching && <div className={styles.notice} data-tone="wait">
          <p>Switching to {routeOptions.find(({ id }) => id === switching.route)?.label} clears the submitted date and review status.</p>
          <div className={styles.actions}>
            <button ref={keep} type="button" className={styles.secondary} onClick={() => setSwitching(null)}>Keep {active.route?.label ?? "current route"}</button>
            <button type="button" className={styles.primary} onClick={() => { act(switching); setSwitching(null); }}>Switch route</button>
          </div>
        </div>}
        <p className={styles.routeLead}>{managed ? bridge ?? "Connect through Composio’s OAuth app." : active.summary}</p>
        <Verdicts />
        {!managed && <p className={styles.gateDetail}>{active.production.gate}</p>}
        <Policy />
      </section>
    </>
  );
}

export function ReviewFields({ prefix }: { prefix: string }) {
  const { settings } = useWorkbench();
  return (
    <>
      <ConfigField prefix={prefix} field="ownerInbox" label="Owner inbox" type="email" placeholder="reviews@acme.com" />
      <ConfigField prefix={prefix} field="caseId" label="Case / submission ID" placeholder="Optional" />
      {!settings.errors.ownerInbox && !settings.errors.caseId && <p className={styles.privateNote}>Saved in this browser. Included when you copy the ETA email.</p>}
    </>
  );
}

function ConfigField({ prefix, field, label, type = "text", placeholder }: {
  prefix: string; field: keyof ReturnType<typeof useWorkbench>["settings"]["draft"]; label: string; type?: string; placeholder?: string;
}) {
  const { settings } = useWorkbench();
  const { draft, errors, setField } = settings;
  const id = `${prefix}-${field}`;
  const error = errors[field];
  return (
    <label className={styles.field} htmlFor={id}>
      <span>{label}</span>
      <input
        id={id}
        type={type}
        value={draft[field] ?? (field === "redirectUri" ? DEFAULT_REDIRECT_URI : "")}
        onChange={(event) => setField(field, event.target.value)}
        placeholder={placeholder}
        autoComplete="off"
        spellCheck={false}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${id}-error` : undefined}
      />
      {error && <span className={styles.error} id={`${id}-error`}>{error}</span>}
    </label>
  );
}

export function Configurator() {
  const { active, auth, submitIndex, settings, files } = useWorkbench();
  const { config, draft, errors, ready } = settings;
  const [editing, setEditing] = useState<boolean | null>(null);
  const managed = auth.mode === "managed";
  const savedDetails = Boolean(draft.appName && draft.appDomain);
  useEffect(() => {
    if (ready) setEditing((current) => current ?? !savedDetails);
  }, [ready, savedDetails]);
  const expanded = editing ?? true;
  const count = files.filter(({ artifact }) => artifact.available).length;
  const review = !managed && (active.production.reviewRequired ?? submitIndex !== null);
  return (
    <section className={styles.config} id="app-details" aria-labelledby="config-title">
      <div className={styles.split}>
        <h2 id="config-title">Your app</h2>
        {!expanded && <div className={styles.configSummary}>
          {[config.appName, config.appDomain, ...(!managed ? [config.redirectUri] : [])].filter(Boolean).map((value, index) =>
            <code key={index} title={value}>{value}</code>)}
        </div>}
        {expanded && <p className={styles.small}>Used in {count} {count === 1 ? "file" : "files"}. Saved in this browser.</p>}
        <button type="button" className={styles.secondary} disabled={expanded && Boolean(errors.appName || errors.appDomain || (!managed && (errors.redirectUri || errors.ownerInbox || errors.caseId)))}
          aria-expanded={expanded} aria-controls="config-fields" onClick={() => setEditing(!expanded)}>{expanded ? "Done" : "Edit"}</button>
      </div>
      <div id="config-fields" hidden={!expanded}>
        <fieldset className={styles.configFields} disabled={!ready} data-managed={managed}>
          <ConfigField prefix="app" field="appName" label="App name" placeholder="Acme Agent" />
          <ConfigField prefix="app" field="appDomain" label="App domain" placeholder="acme.com" />
          {!managed && <div>
            <ConfigField prefix="app" field="redirectUri" label="Redirect URI" />
            {draft.redirectUri && draft.redirectUri !== DEFAULT_REDIRECT_URI &&
              <button type="button" className={styles.textButton} onClick={() => settings.setField("redirectUri", "")}>Reset redirect URI</button>}
          </div>}
        </fieldset>
        {review && <details className={styles.configMore}>
          <summary>Review contact details <span>(optional)</span></summary>
          <div className={styles.contactFields}><ReviewFields prefix="config" /></div>
        </details>}
      </div>
    </section>
  );
}
