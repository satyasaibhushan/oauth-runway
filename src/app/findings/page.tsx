import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { AppList, Bars, Card, StatTile } from "@/components/findings/Finding";
import styles from "@/components/findings/findings.module.css";
import { GATE_LABEL } from "@/lib/derive";
import { DIFFICULTIES, formatDate, formatDays } from "@/lib/format";
import { methodSentence, percent, type AiPolicyStatus } from "@/lib/findings";
import { composioCatalog, getFindings } from "@/lib/guides";
import { GATE } from "@/lib/home";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "What we learned",
  description:
    "What the researched OAuth approval paths have in common: which setups start today, how many providers publish no review time, which restrict AI use of their data, what reviewers ask for, and who does the steps.",
};

const POLICY: Record<AiPolicyStatus, { label: string; tone: string; meaning: string }> = {
  prohibited: { label: "Prohibited", tone: "wall", meaning: "The terms bar sending this data to a model at all." },
  restricted: { label: "Restricted", tone: "wait", meaning: "Model use is allowed only under named conditions, and training is barred or limited." },
  "check-terms": { label: "Check terms", tone: "unknown", meaning: "The terms do not settle it. Read them before any model use." },
  allowed: { label: "Allowed", tone: "instant", meaning: "The provider's terms permit model use of this data." },
};

/** The word that agrees with a count: `pick(1, "app")` is "app", `pick(1, "waits", "wait")` is "waits". */
const pick = (count: number, one: string, many = `${one}s`) => (count === 1 ? one : many);
const plural = (count: number, one: string, many = `${one}s`) => `${count} ${pick(count, one, many)}`;
const directory = (gate: string) => `/?gate=${gate}#guides`;

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section className={styles.section} aria-labelledby={id}>
      <h2 id={id} className="t-h2">{title}</h2>
      {children}
    </section>
  );
}

export default function FindingsPage() {
  const f = getFindings();
  const today = formatDate(new Date().toISOString().slice(0, 10));

  if (f.total === 0) {
    return (
      <div className={`wrap ${styles.page}`}>
        <h1 className="t-h1 m-0">What we learned</h1>
        <p className={styles.lead}>There are no guides to count yet. Every number on this page is computed from the guide files when the page loads.</p>
      </div>
    );
  }

  const noReview = f.gates.instant + f.gates["self-serve"];
  const gates = DIFFICULTIES.filter((difficulty) => f.gates[difficulty] > 0);
  const kit = f.kit.filter((entry) => entry.apps.length > 0);
  const kitMax = Math.max(...kit.map((entry) => entry.apps.length), 1);
  const restricted = f.aiPolicy.filter(({ status }) => status !== "allowed").reduce((sum, group) => sum + group.apps.length, 0);
  const unpublished = f.noTimeline.flatMap((group) => group.apps);
  const actorMax = Math.max(f.actors.agent, f.actors.both, f.actors.human, 1);
  const gated = f.setup.conditional + f.setup.unbounded;
  const unsure = f.evidence.inferred + f.evidence.uncertain;

  return (
    <div className={`wrap ${styles.page}`}>
      <h1 className="t-h1 m-0">What {plural(f.total, "OAuth setup")} taught us</h1>
      <p className={styles.lead}>
        Composio&apos;s docs list {composioCatalog.byo} toolkits where a developer brings their own OAuth app and {composioCatalog.managed} where Composio
        supplies one. The toolkit pages explain how to create the app. They do not say how long approval takes, what blocks it, or what you may do with
        the data afterwards. These are the patterns across the {plural(f.total, "app")} researched here.
      </p>
      <p className={styles.method}>
        Computed from the guides on {today}. Every number is counted from the guide files when this page loads, on each app&apos;s default route.
      </p>

      <ul className={styles.tiles}>
        <StatTile value={f.setup.immediate} label={`can start setup today, ${gated} ${pick(gated, "needs", "need")} a prerequisite first`} />
        <StatTile value={noReview} label={`${pick(noReview, "needs", "need")} no provider review`} href={directory("none")} />
        <StatTile value={f.timing.unknown} label={`${pick(f.timing.unknown, "publishes", "publish")} no estimate for any review stage`} />
        <StatTile value={restricted} label={`${pick(restricted, "restricts or questions", "restrict or question")} AI use of ${pick(restricted, "its", "their")} data`} />
      </ul>

      <Section id="setup-starts" title="Setup is rarely the slow part. Starting can be.">
        <p>
          {f.setup.withinHour} of {plural(f.setup.immediate, "app")} that can start today put the top of the setup estimate at an hour or less. The
          other {plural(gated, "app")} cannot start on day one: {f.setup.conditional} {pick(f.setup.conditional, "waits", "wait")} on a condition the
          developer can meet, and {f.setup.unbounded} on access someone else grants, with no published date.
        </p>
        <div className={styles.two}>
          <Card title="Conditional start" figure={f.setup.conditional} unit={pick(f.setup.conditional, "app")}>
            <p className={styles.note}>A prerequisite the developer can meet, such as a paid plan or an admin role.</p>
            <AppList apps={f.setup.gated.filter((app) => app.start === "conditional")} />
          </Card>
          <Card title="Unbounded start" figure={f.setup.unbounded} unit={pick(f.setup.unbounded, "app")}>
            <p className={styles.note}>Credentials arrive only after a partner agreement or sales contact, so no setup clock can start.</p>
            <AppList apps={f.setup.gated.filter((app) => app.start === "unbounded")} />
          </Card>
        </div>
      </Section>

      <Section id="gates" title="Where the gates are">
        <p>Each segment links to the apps behind it in the directory.</p>
        <div className="gatebar mt-6" style={{ height: 16 }} role="group" aria-label="Apps by gate">
          {gates.map((difficulty) => (
            <Link
              key={difficulty}
              href={directory(GATE[difficulty].filter)}
              className={`gatebar-seg tone-${GATE[difficulty].tone} ${difficulty === "self-serve" || difficulty === "partner-gated" ? "soft" : ""}`}
              style={{ flex: `${f.gates[difficulty]} 1 0`, height: 16 }}
              aria-label={`${GATE[difficulty].label}, ${plural(f.gates[difficulty], "app")}`}
            />
          ))}
        </div>
        <ul className="gate-legend t-micro mt-3">
          {gates.map((difficulty) => (
            <li key={difficulty} className={`tone-${GATE[difficulty].tone}`}>
              <span className={`gate-swatch ${difficulty === "self-serve" || difficulty === "partner-gated" ? "soft" : ""}`} />
              {GATE_LABEL[difficulty]} <span className="tnum text-faint">{f.gates[difficulty]}</span>
            </li>
          ))}
        </ul>
      </Section>

      <Section id="wait" title="The wait, in three honest counts">
        <p>
          A published range, a stage estimate and nothing at all are different facts, so they are never added together. Unknown means no source we could
          cite gives a number. It does not mean the review is slow.
        </p>
        <div className={styles.three}>
          <Card title="Same day or a published end-to-end range" figure={f.timing.sameDay + f.timing.published} unit={pick(f.timing.sameDay + f.timing.published, "app")}>
            <p>
              {f.timing.sameDay} {pick(f.timing.sameDay, "has", "have")} no review wait on the default route. {f.timing.published}{" "}
              {pick(f.timing.published, "publishes", "publish")} an end-to-end estimate
              {f.longestPublished && (
                <>
                  , the longest being <Link className="link" href={`/g/${f.longestPublished.slug}`}>{f.longestPublished.name}</Link> at{" "}
                  {formatDays({ min: f.longestPublished.maxDays, max: f.longestPublished.maxDays }).toLowerCase()}
                </>
              )}
              .
            </p>
          </Card>
          <Card title="A stage estimate, no total" figure={f.timing.partial} unit={pick(f.timing.partial, "app")}>
            <p className={styles.note}>One review stage has a cited estimate from its own start event. The end-to-end wait is still unpublished.</p>
            <AppList apps={f.partialApps} />
          </Card>
          <Card title="No published timeline" figure={f.timing.unknown} unit={pick(f.timing.unknown, "app")}>
            <p className={styles.note}>Each guide drafts the email that asks the provider for a date, with its open questions in it.</p>
            <AppList apps={unpublished} limit={14} />
          </Card>
        </div>
      </Section>

      {f.aiPolicy.length > 0 && (
        <Section id="ai-policy" title="Where AI use of the data is restricted">
          <p>
            Approval is not the only gate for an AI product. These providers publish terms on sending their data to a model or training on it, and each
            guide shows the condition before you register.
          </p>
          <ul className={`panel ${styles.policies}`}>
            {f.aiPolicy.map(({ status, apps }) => (
              <li key={status} className={styles.policy}>
                <div>
                  <span className={`tag tone-${POLICY[status].tone}`}>{POLICY[status].label}</span>
                  <p className={`${styles.note} m-0 mt-2`}>{POLICY[status].meaning}</p>
                </div>
                <ul className={styles.policyApps}>
                  {apps.map((app) => (
                    <li key={app.slug}>
                      <Link className="link" href={`/g/${app.slug}`}>{app.name}</Link>: {app.summary}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <div className={styles.two}>
        <Section id="prepare-once" title="Reviewers ask for the same things">
          <p className={styles.note}>Matched on each app&apos;s requirement wording, so read these as a floor. The stack planner turns them into one Prepare once list.</p>
          <div className={`panel ${styles.card} mt-4`}>
            <Bars rows={kit.map((entry) => ({ label: entry.label, value: entry.apps.length, max: kitMax, unit: "app" }))} />
          </div>
        </Section>

        <Section id="who-works" title="Who does the work">
          <p className={styles.note}>
            An agent can do {percent(f.actors.agent, f.actors.total)}% of {plural(f.actors.total, "step")} alone and prepare {percent(f.actors.both, f.actors.total)}%
            for you to finish. {percent(f.actors.human, f.actors.total)}% only you can do.
          </p>
          <div className={`panel ${styles.card} mt-4`}>
            <Bars
              rows={[
                { label: "Agent", value: f.actors.agent, max: actorMax, unit: "step", fill: "agent" },
                { label: "Agent + You", value: f.actors.both, max: actorMax, unit: "step", fill: "both" },
                { label: "You", value: f.actors.human, max: actorMax, unit: "step", fill: "you" },
              ]}
            />
          </div>
        </Section>
      </div>

      <Section id="evidence" title="What each claim rests on">
        <p>
          Three kinds of evidence, each labeled as what it is. None of them is an authenticated OAuth connection: no run signed in as a user, and no
          connection test is claimed or faked.
        </p>
        <div className={styles.three}>
          <Card title="Cited documentation" figure={`${percent(f.evidence.sourced, f.evidence.total)}%`} unit={`of ${f.evidence.total.toLocaleString("en-US")} ${pick(f.evidence.total, "claim")}`}>
            <p className={styles.note}>
              Cite a provider page that was read. {unsure} {pick(unsure, "is", "are")} reasoning or unconfirmed and {pick(unsure, "is", "are")} marked that way.
            </p>
          </Card>
          <Card title="Live OAuth and OIDC discovery" figure={f.probes.discovery} unit={`of ${plural(f.probes.observed, "probed guide")}`}>
            <p className={styles.note}>
              {pick(f.probes.discovery, "Has", "Have")} a validated public discovery document with a matching issuer. {f.probes.portal} also{" "}
              {pick(f.probes.portal, "records", "record")} the developer portal&apos;s HTTP status.
              This is public metadata, not a client test.
            </p>
          </Card>
          <Card title="Headless browser attempts" figure={f.attempts.performed} unit={pick(f.attempts.performed, "guide")}>
            <p className={styles.note}>
              Opened the developer portal in a fresh browser. {f.attempts.atSignIn} stopped at a sign-in or account screen, where the agent hands over:
              it never signs in, pays, accepts terms or solves a CAPTCHA.
            </p>
          </Card>
        </div>
      </Section>

      <Section id="decisions" title="Product decisions">
        <div className={styles.three}>
          <Card title="Triage the route before the steps">
            <p>The same provider can be instant or a six-week audit depending on scopes and audience. Route and auth toggles rewrite the verdict, checklist and files in place.</p>
          </Card>
          <Card title="Unknown is an answer, not a bar">
            <p>{plural(f.timing.unknown, "provider")} {pick(f.timing.unknown, "publishes", "publish")} no estimate for any review stage. A guessed range would look like data, so the wait is a sentence, a date when one exists, and a follow-up email when it does not.</p>
          </Card>
          <Card title="Files, not prompts">
            <p>Manifests, auth configs, privacy clauses and review emails are generated from the developer&apos;s own app name, domain and redirect URI, ready to copy or download.</p>
          </Card>
          <Card title="The wait is a state machine">
            <p>Prepare, waiting, then a reply: changes requested, approved, or overdue. The review status stays visible whatever the checklist says.</p>
          </Card>
          <Card title="Managed auth as a bridge">
            <p>Composio runs its own OAuth app for {f.managed.ofWaiting} of the {plural(f.managed.waiting, "app")} with a wait, so users can connect today while your own app is reviewed.</p>
          </Card>
          <Card title="Agents stop at the front door">
            <p>The browser agent stops at sign-in, payment and CAPTCHA, and that stop becomes your step, with the page it reached as evidence.</p>
          </Card>
        </div>
      </Section>

      <Section id="composio" title="If this shipped inside Composio">
        <ol className={styles.flow} aria-label="Where it fits">
          {["Toolkit page", "Runway guide", "Auth config", "Review tracker", "Cutover"].map((step, index) => (
            <li key={step}>
              <span className={styles.flowBox} data-new={index === 1 || index === 3}>{step}</span>
            </li>
          ))}
        </ol>
        <div className={`${styles.two} mt-4`}>
          <Card title="Route triage on every toolkit page">
            <p>Show the gate and the route choice where the developer picks managed or bring-your-own, with the managed app offered first where the route allows it.</p>
            <p className={styles.needs}>Needs: route definitions and managed eligibility per toolkit.</p>
          </Card>
          <Card title="Generated artifacts in the auth config">
            <p>The redirect URI and scopes already live in the auth config, so the manifest, authorization URL and scope justifications can start filled in.</p>
            <p className={styles.needs}>Needs: the auth config&apos;s callback, scopes and app branding.</p>
          </Card>
          <Card title="A Waiting Room state on the auth config">
            <p>Record the submission date, count days against the provider&apos;s estimate, raise the follow-up, and switch from managed to custom on approval.</p>
            <p className={styles.needs}>Needs: review status none, waiting, changes requested or approved, with dates.</p>
          </Card>
          <Card title="Crowdsourced review times">
            <p>Developers who mark an approval report how long it took. Across customers that turns {plural(f.timing.unknown, "unpublished timeline")} into observed ranges.</p>
            <p className={styles.needs}>Needs: opt-in submission and decision dates per toolkit and route.</p>
          </Card>
        </div>
      </Section>

      <p className={`${styles.method} mt-12`}>{methodSentence(f.tiers)}</p>
    </div>
  );
}
