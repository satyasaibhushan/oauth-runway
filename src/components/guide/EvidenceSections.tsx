"use client";

import { useEffect, useState } from "react";
import { BrowserFrame } from "@/components/runway/BrowserFrame";
import { daysBetween, evidenceItems, resolvePointer } from "@/lib/derive";
import { formatDate } from "@/lib/format";
import type { Guide } from "@/lib/guide-schema";
import { Citations, CopyControl, SourceLinks, Tag } from "./GuideUI";
import { useWorkbench } from "./WorkbenchState";
import styles from "./workbench.module.css";

const SOURCE_KINDS: Record<Guide["sources"][number]["kind"], string> = {
  "official-docs": "Official docs", policy: "Policy", "composio-docs": "Composio docs",
  forum: "Forum", blog: "Blog", other: "Other",
};

function blockerAnchor(title: string, index: number) {
  const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return `blocker-${slug || "symptom"}-${index + 1}`;
}

function Blockers() {
  const { guide, openArtifact } = useWorkbench();
  const [selected, setSelected] = useState<number | "other" | null>(null);
  const [all, setAll] = useState(false);
  const anchors = guide.blockers.map(({ title }, index) => blockerAnchor(title, index));
  useEffect(() => {
    const sync = () => {
      const index = anchors.indexOf(window.location.hash.slice(1));
      if (index === -1) return;
      setSelected(index);
      if (index >= 8) setAll(true);
      requestAnimationFrame(() => document.getElementById(anchors[index])?.scrollIntoView({ block: "center" }));
    };
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
    // The guide is fixed for this workbench.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [guide.slug]);

  function choose(index: number | "other") {
    const next = selected === index ? null : index;
    setSelected(next);
    const url = new URL(window.location.href);
    url.hash = typeof next === "number" ? anchors[next] : "";
    window.history.replaceState(window.history.state, "", url);
  }
  function close() {
    if (selected !== null) choose(selected);
  }
  const blocker = typeof selected === "number" ? guide.blockers[selected] : null;
  const cited = blocker ? [...blocker.evidence.sourceIds, ...(resolvePointer(guide, blocker.whatToDoFrom)?.evidence.sourceIds ?? [])] : [];
  const portal = guide.reviewContact?.url ?? guide.developerPortal;
  return (
    <section id="stuck" className={styles.evidenceSection} onKeyDown={(event) => { if (event.key === "Escape") close(); }}>
      <h2>Hit a blocker?</h2>
      <div className={styles.symptoms}>
        {guide.blockers.slice(0, all ? undefined : 8).map(({ title }, index) => (
          <button type="button" key={index} id={anchors[index]} title={title} aria-label={title}
            aria-expanded={selected === index} aria-controls="blocker-answer" onClick={() => choose(index)}>
            {title.length > 44 ? title.slice(0, 43).trimEnd() + "…" : title}
          </button>
        ))}
        {!all && guide.blockers.length > 8 && <button type="button" onClick={() => setAll(true)}>Show all {guide.blockers.length}</button>}
        <button type="button" aria-expanded={selected === "other"} aria-controls="blocker-answer" onClick={() => choose("other")}>Something else</button>
      </div>
      <div id="blocker-answer" className={styles.blockerAnswer} hidden={selected === null}>
        {blocker ? (
          <>
            <h3>{blocker.title}</h3>
            <dl>
              <div><dt>Cause</dt><dd>{blocker.detail}</dd></div>
              <div><dt>Fix</dt><dd>{blocker.whatToDo ?? "No workaround is documented for this constraint."}</dd></div>
              {cited.length > 0 && <div><dt>Source</dt><dd className={styles.links}><SourceLinks ids={cited} sources={guide.sources} /></dd></div>}
            </dl>
          </>
        ) : selected === "other" ? (
          <div className={styles.actions}>
            <button type="button" className={styles.secondary} onClick={() => openArtifact("coding-agent-handoff")}>Open Coding Agent Handoff</button>
            {portal && <a className={styles.secondary} href={portal} target="_blank" rel="noreferrer">Open provider portal ↗</a>}
          </div>
        ) : null}
      </div>
    </section>
  );
}

function OAuthMetadata() {
  const { guide, today } = useWorkbench();
  const probe = guide.oauthProbe;
  if (!probe) return <p>No OAuth discovery document was found for this provider.</p>;
  const urls = [
    ["Discovery URL", probe.discoveryUrl],
    ["Issuer", probe.issuer],
    ["Authorization endpoint", probe.authorizationEndpoint],
    ["Token endpoint", probe.tokenEndpoint],
    ["Portal final URL", probe.portalFinalUrl],
  ];
  const timestamp = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", dateStyle: "medium", timeStyle: "medium" }).format(new Date(probe.probedAt));
  const age = today ? daysBetween(probe.probedAt.slice(0, 10), today) : 0;
  return (
    <>
      <dl className={styles.probe}>
        {urls.map(([name, url]) => url && <div key={name}><dt>{name}</dt><dd>
          <CopyControl label={url} name={`Copy ${name}`} getText={() => url} />
        </dd></div>)}
        {probe.pkceSupported !== undefined && <div><dt>PKCE</dt><dd><Tag tone={probe.pkceSupported ? "agent" : "unknown"}>
          {probe.pkceSupported ? "S256 advertised" : "S256 not advertised"}
        </Tag></dd></div>}
        {probe.scopesSupportedCount !== undefined && <div><dt>Scopes listed</dt><dd>{probe.scopesSupportedCount}</dd></div>}
        {probe.portalHttpStatus !== undefined && <div><dt>Portal status</dt><dd><Tag tone={probe.portalHttpStatus >= 400 ? "wall" : "instant"}>
          HTTP {probe.portalHttpStatus}
        </Tag></dd></div>}
        <div><dt>Probed</dt><dd><time dateTime={probe.probedAt}>{timestamp} UTC</time></dd></div>
      </dl>
      <p className={styles.small}>Read from public metadata. A client connection was outside this probe.{age > 30 ? ` Probed ${age} days ago.` : ""}</p>
      {probe.notes && <p className={styles.small}>{probe.notes}</p>}
    </>
  );
}

function Verification({ fixture }: { fixture: boolean }) {
  const { guide } = useWorkbench();
  const items = evidenceItems(guide);
  const reasoning = items.filter(({ evidence }) => evidence.status === "inferred");
  const uncertain = items.filter(({ evidence }) => evidence.status === "uncertain");
  const { attempt, oauthProbe, sources, openQuestions } = guide;
  useEffect(() => {
    if (/^#(?:source-\d+|tested|not-confirmed|reasoning)$/.test(window.location.hash)) {
      const details = document.getElementById("sources");
      if (details instanceof HTMLDetailsElement) details.open = true;
      requestAnimationFrame(() => document.getElementById(window.location.hash.slice(1))?.scrollIntoView());
    }
  }, []);

  return (
    <details id="sources" className={styles.verification}>
      <summary>
        <h2>Verification &amp; Sources</h2>
        <p>Checked <time dateTime={guide.meta.lastChecked}>{formatDate(guide.meta.lastChecked)}</time>.
          {oauthProbe?.discoveryUrl ? " Discovery document found." : oauthProbe ? " Portal probed." : ""}
          {oauthProbe?.pkceSupported ? " PKCE S256." : ""}{attempt.performed ? " Tried in a browser." : ""}
          {sources.length ? ` ${sources.length} sources.` : ""}
          {openQuestions.length ? ` ${openQuestions.length} open ${openQuestions.length === 1 ? "question" : "questions"}.` : ""}
          {fixture ? " Fixture data." : ""}
        </p>
      </summary>
      <div className={styles.proofGrid}>
        <section className={styles.card} aria-label="Public OAuth metadata">
          <h3>Public OAuth metadata</h3>
          <OAuthMetadata />
        </section>
        <section id="tested" className={styles.card}>
          <h3>Tried in a real browser</h3>
          {attempt.performed ? (
            <>
              <p>{attempt.summary}</p>
              {attempt.stoppedAt && <p><strong>Stopped at</strong> {attempt.stoppedAt}</p>}
              <ol className={styles.attemptSteps}>
                {attempt.steps.map((step, index) => <li key={index}>
                  <p><strong>{step.action}</strong></p>
                  <p>{step.result}</p>
                  {step.screenshot && <BrowserFrame src={`/api/attempts/${guide.slug}/${encodeURIComponent(step.screenshot)}`} url={step.url} alt={step.result} />}
                </li>)}
              </ol>
            </>
          ) : <p>Nothing was tried in a browser for this guide.</p>}
        </section>
        <section className={styles.card}>
          <h3>Sources <span className={styles.fileCount}>{sources.length}</span></h3>
          <ol className={styles.sourceList}>
            {sources.map((source, index) => (
              <li key={source.id} id={`source-${index + 1}`}>
                <a className={styles.link} href={source.url} target="_blank" rel="noreferrer">{source.title} ↗</a>
                <div><Tag tone="unknown">{SOURCE_KINDS[source.kind]}</Tag> <time dateTime={source.retrieved}>{formatDate(source.retrieved)}</time></div>
              </li>
            ))}
          </ol>
        </section>
        <div className={styles.feed}>
          {reasoning.length > 0 && <section className={styles.card} id="reasoning">
            <h3>Our reasoning</h3>
            <ul>{reasoning.map(({ pointer, title, evidence }) => <li key={pointer}>
              <strong>{title}.</strong> {evidence.note} <Citations ids={evidence.sourceIds} sources={sources} />
            </li>)}</ul>
          </section>}
          <section id="not-confirmed" className={styles.card}>
            <h3>Open questions / Not confirmed</h3>
            {openQuestions.length || uncertain.length ? (
              <ul>
                {openQuestions.map((question, index) => <li key={index}>{question}</li>)}
                {uncertain.map(({ pointer, title, evidence }) => <li key={pointer}><strong>{title}.</strong> {evidence.note}
                  <Citations ids={evidence.sourceIds} sources={sources} /></li>)}
              </ul>
            ) : <p>No open questions are recorded.</p>}
            {guide.aiPolicy?.status === "allowed" && <p>{guide.aiPolicy.summary} <Citations ids={guide.aiPolicy.evidence.sourceIds} sources={sources} /></p>}
          </section>
        </div>
      </div>
    </details>
  );
}

export function EvidenceSections({ fixture }: { fixture: boolean }) {
  return <><Blockers /><Verification fixture={fixture} /></>;
}
