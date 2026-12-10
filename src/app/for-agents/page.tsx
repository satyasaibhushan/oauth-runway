import type { Metadata } from "next";
import { headers } from "next/headers";
import type { ReactNode } from "react";
import { CodeBlock } from "@/components/agents/CodeBlock";
import styles from "@/components/agents/agents.module.css";
import { GATE_LABEL, KIT, guidePrompt, kitBit, knownWait, resolveRoute, submitStepIndex, waitWords } from "@/lib/derive";
import { DIFFICULTIES, EVIDENCE_META, TIER_LABEL, formatMinutes } from "@/lib/format";
import { getGuide, listGuides, requestOrigin } from "@/lib/guides";
import { guideToMarkdown } from "@/lib/markdown";
import { encodeGuide, encodePlan, type PlanApp, type PlanState } from "@/lib/plan-state";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "API",
  description:
    "Every guide as JSON and route-aware Markdown at stable URLs, an llms.txt index, and a documented URL format for plan progress, so a coding agent can follow an OAuth path and tick off steps.",
};

const SECTIONS = [
  ["list", "List guides"],
  ["guide", "One guide as JSON"],
  ["markdown", "Markdown with a route"],
  ["llms", "llms.txt"],
  ["state", "URL state"],
  ["fields", "How to read a guide"],
  ["limits", "What guides do not do"],
] as const;

function Section({ id, title, children }: { id: (typeof SECTIONS)[number][0]; title?: ReactNode; children: ReactNode }) {
  return (
    <section id={id} className={styles.section} aria-labelledby={`${id}-title`}>
      {title && <h2 id={`${id}-title`} className="t-h2 m-0">{title}</h2>}
      {children}
    </section>
  );
}

function Endpoint({ id, path }: { id: string; path: string }) {
  return (
    <h2 id={`${id}-title`} className={styles.endpoint}>
      <span className={styles.method}>GET</span>
      <span className={styles.path}>{path}</span>
    </h2>
  );
}

function Sample({ label, lang, title, code }: { label: string; lang: string; title: string; code: string }) {
  return (
    <details className={styles.sample}>
      <summary>{label}</summary>
      <CodeBlock lang={lang} title={title} code={code} />
    </details>
  );
}

const trimLines = (text: string, count: number) => {
  const lines = text.split("\n");
  return lines.length > count ? `${lines.slice(0, count).join("\n")}\n...` : text;
};

/** A worked share link from the real encoder: Gmail on its send-only route with a review decision, and Slack with one step done. */
function exampleState() {
  const gmail = getGuide("gmail")?.guide;
  const slack = getGuide("slack")?.guide;
  if (!gmail || !slack) return null;
  const route = gmail.routes?.find(({ id }) => id === "send-only") ? "send-only" : undefined;
  const active = resolveRoute(gmail, route);
  const submit = submitStepIndex(active);
  const done = active.steps.filter(({ index }) => submit === null || index <= submit).reduce((mask, { index }) => (mask | (1 << index)) >>> 0, 0);
  const apps: PlanApp[] = [
    {
      slug: "gmail", done, submitted: submit === null ? null : 1, route, auth: "custom",
      review: submit === null ? { status: "none" } : { status: "changes_requested", date: "2026-12-05", note: "Show the send flow in the demo video" },
      readyRequirements: [0, 3],
    },
    { slug: "slack", done: 1, submitted: null, review: { status: "none" } },
  ];
  const state: PlanState = { start: "2026-12-01", kit: (1 << kitBit("privacy")) | (1 << kitBit("domain")), apps };
  const plan = encodePlan(state);
  const guide = encodeGuide(state, "gmail");
  const checked = active.steps.filter(({ index }) => (done >>> index) & 1).map(({ index }) => index);
  return { gmail, active, state, plan, guide, submit, checked };
}

export default async function ForAgentsPage() {
  const origin = requestOrigin(await headers());
  const guides = listGuides();
  const gmail = getGuide("gmail")?.guide ?? guides[0]?.guide;
  const slug = gmail?.slug ?? "gmail";
  const routeId = gmail?.routes?.find(({ id }) => id === "send-only")?.id ?? gmail?.routes?.[0]?.id ?? "default";
  const routes = ["default", ...(gmail?.routes ?? []).map(({ id }) => id)];
  const example = exampleState();

  const indexSample = JSON.stringify({
    count: guides.length,
    schema: `${origin}/for-agents#fields`,
    guides: guides.slice(0, 1).map(({ guide }) => ({ slug: guide.slug, name: guide.name, difficulty: guide.difficulty, links: { json: `${origin}/api/guides/${guide.slug}`, markdown: `${origin}/api/guides/${guide.slug}.md` } })),
  }, null, 2).replace(/\n  \]\n}$/, ",\n    ...\n  ]\n}");
  const guideSample = gmail ? JSON.stringify({
    slug: gmail.slug,
    name: gmail.name,
    difficulty: gmail.difficulty,
    routes: (gmail.routes ?? []).map(({ id, label, default: isDefault }) => ({ id, label, ...(isDefault ? { default: true } : {}) })),
    composio: { managedOAuth: gmail.composio.managedOAuth },
    aiPolicy: gmail.aiPolicy ? { status: gmail.aiPolicy.status, summary: gmail.aiPolicy.summary } : undefined,
    steps: [{ id: gmail.steps[0].id, title: gmail.steps[0].title, actor: gmail.steps[0].actor }],
  }, null, 2) : "";
  const markdownSample = gmail ? trimLines(guideToMarkdown(gmail, `${origin}/g/${slug}`, routeId === "default" ? undefined : routeId), 18) : "";
  const errorSample = JSON.stringify({ error: "Unknown route.", availableRoutes: routes }, null, 2);
  const llmsLine = gmail
    ? (() => {
        const active = resolveRoute(gmail);
        return `- [${gmail.name}](${origin}/api/guides/${gmail.slug}.md): ${GATE_LABEL[active.difficulty].toLowerCase()}, setup ${formatMinutes(active.devReady.minutes).toLowerCase()}, wait: ${waitWords(knownWait(active)).toLowerCase()}`;
      })()
    : "";
  const prompt = gmail ? [`Before you write any OAuth code, find the app at ${origin}/api/guides, then read its route-aware Markdown. For example:`, "", guidePrompt(gmail, 0, origin)].join("\n") : "";

  return (
    <div className={`wrap ${styles.page}`}>
      <nav className={styles.toc} aria-label="On this page">
        <p>On this page</p>
        <ol>
          {SECTIONS.map(([id, label]) => <li key={id}><a href={`#${id}`}>{label}</a></li>)}
        </ol>
      </nav>

      <div className={styles.main}>
        <h1 className="t-h1 m-0">For agents</h1>
        <p className={styles.lead}>
          Every guide is available as JSON and as route-aware Markdown at a stable URL. Point a coding agent at one before it starts an OAuth integration:
          it learns which steps it can do, where it hands over to you, and whether the provider keeps you waiting. No key. No rate limit beyond fair use.
        </p>
        <CodeBlock lang="txt" title="Prompt for your coding agent" code={prompt} />

        <Section id="list">
          <Endpoint id="list" path="/api/guides" />
          <p>Every guide with its slug, name, gate, wait and links to each format. Responses are not cached, so a guide researched a minute ago is listed.</p>
          <CodeBlock lang="sh" title="curl" code={`curl ${origin}/api/guides`} open="/api/guides" />
          <Sample label="Response sample" lang="json" title="GET /api/guides" code={indexSample} />
        </Section>

        <Section id="guide">
          <Endpoint id="guide" path={`/api/guides/<slug>`} />
          <p>One full guide as JSON, validated against the guide schema: routes, steps, requirements, blockers, AI policy, OAuth probe and sources. A trailing <code>.json</code> also works.</p>
          <CodeBlock lang="sh" title="curl" code={`curl ${origin}/api/guides/${slug}`} open={`/api/guides/${slug}`} />
          <Sample label="Response sample, trimmed" lang="json" title={`GET /api/guides/${slug}`} code={guideSample} />
        </Section>

        <Section id="markdown">
          <Endpoint id="markdown" path={`/api/guides/<slug>.md?route=<routeId>`} />
          <p>The guide as Markdown for one route, with numbered citations and the original step positions so progress bits line up.</p>
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead><tr><th>Param</th><th>Behavior</th></tr></thead>
              <tbody>
                <tr>
                  <th><code>route</code></th>
                  <td>Optional. Missing uses the authored default route. <code>default</code> returns the base guide. An unknown id returns 400 with the valid ids. {gmail?.name} accepts {routes.map((id, index) => <span key={id}>{index ? ", " : ""}<code>{id}</code></span>)}.</td>
                </tr>
              </tbody>
            </table>
          </div>
          <CodeBlock lang="sh" title="curl" code={`curl "${origin}/api/guides/${slug}.md?route=${routeId}"`} open={`/api/guides/${slug}.md?route=${routeId}`} />
          <Sample label="Response sample" lang="md" title={`${slug}.md?route=${routeId}`} code={markdownSample} />
          <Sample label="400 for an unknown route" lang="json" title={`${slug}.md?route=nope`} code={errorSample} />
        </Section>

        <Section id="llms">
          <Endpoint id="llms" path="/llms.txt" />
          <p>The plain-text index for crawlers and agents: how to read a guide, the API, and one line per guide with its gate, setup and wait.</p>
          <CodeBlock lang="sh" title="curl" code={`curl ${origin}/llms.txt`} open="/llms.txt" />
          {llmsLine && <Sample label={`What it says about ${gmail?.name}`} lang="txt" title="llms.txt" code={llmsLine} />}
        </Section>

        <Section id="state" title="URL state">
          <p>
            A stack has no account behind it. The link is the whole state, so an agent can read a link a developer shares and write one to show where
            things stand. Opening a link changes nothing on the server or at the provider.
          </p>
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead><tr><th>Param</th><th>Meaning</th></tr></thead>
              <tbody>
                <tr><th><code>a</code></th><td><code>/plan</code> only. Comma list of apps, each <code>slug</code>, <code>slug.doneHex</code>, <code>slug.doneHex.submittedDay</code> or with a trailing <code>.a</code> for a legacy approval.</td></tr>
                <tr><th><code>p</code></th><td>Guide page only. One app&apos;s part of <code>a</code>: <code>doneHex.submittedDay.a</code>.</td></tr>
                <tr><th><code>doneHex</code></th><td>Lowercase hex, up to 8 digits. Bit <code>i</code> set means <code>steps[i]</code> in the guide JSON is checked, counted from 0 on the original step positions whatever the route.</td></tr>
                <tr><th><code>submittedDay</code></th><td>Whole days from <code>s</code> to the submission. The submission step is the route&apos;s authored <code>production.submitStepId</code>; routes with no review have none.</td></tr>
                <tr><th><code>k</code></th><td>Decimal bitmask of shared prep marked ready. Bits: {KIT.map((entry, index) => <span key={entry.kind}>{index ? ", " : ""}{entry.bit} {entry.label.toLowerCase()}</span>)}. New items only append.</td></tr>
                <tr><th><code>s</code></th><td><code>YYYY-MM-DD</code>, the plan start. Submission dates are <code>s</code> plus <code>submittedDay</code>.</td></tr>
                <tr><th><code>v</code></th><td>Optional JSON array, one entry per app with extra state, keys in order <code>slug, route, auth, review, readyRequirements, acceptedRequirements</code>. <code>review</code> is only written for <code>changes_requested</code> or <code>approved</code>, with its date and an optional note of at most 160 characters. Omitted when no app has extras.</td></tr>
              </tbody>
            </table>
          </div>
          {example && (
            <>
              <p className="mt-6">
                A worked example: {example.gmail.name} on the <code>{example.active.routeId}</code> route, submitted on day 1 with changes requested on 5
                Dec, two requirements ready; Slack with its first step done; privacy policy and verified domain prepared.
              </p>
              <CodeBlock lang="url" title="Stack link" code={`${origin}/plan?${example.plan.toString()}`} open={`/plan?${example.plan.toString()}`} />
              <ul className={styles.segments} aria-label="Each segment">
                {example.plan.get("a")!.split(",").map((entry) => <li key={entry} className={styles.segment}><code>a={entry}</code><span>{entry.startsWith("gmail") ? `step bits ${example.checked.join(", ")} done, submitted on day ${entry.split(".")[2]}` : "step bit 0 done, not submitted"}</span></li>)}
                <li className={styles.segment}><code>k={example.plan.get("k")}</code><span>privacy policy and verified domain ready</span></li>
                <li className={styles.segment}><code>s={example.plan.get("s")}</code><span>plan start, so the submission was 2 Dec</span></li>
                <li className={styles.segment}><code>v=[...]</code><span>route, auth, review decision and readiness</span></li>
              </ul>
              <CodeBlock lang="json" title="v, decoded" code={JSON.stringify(JSON.parse(example.plan.get("v")!), null, 2)} />
              <CodeBlock lang="url" title="The same app as a guide link" code={`${origin}/g/gmail?${example.guide.toString()}`} open={`/g/gmail?${example.guide.toString()}`} />
            </>
          )}
        </Section>

        <Section id="fields" title="How to read a guide">
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <tbody>
                <tr><th><code>routes</code></th><td>Distinct OAuth paths with overrides for difficulty, setup, production, cost and scopes, and filters over the original steps and requirements. Markdown takes <code>?route=</code>.</td></tr>
                <tr><th><code>devReady</code></th><td><code>minutes</code> of hands-on setup once access exists. <code>start</code> is <code>immediate</code>, <code>conditional</code> or <code>unbounded</code>, with the <code>prerequisite</code> named.</td></tr>
                <tr><th><code>production</code></th><td><code>days</code> is an end-to-end estimate only when <code>timing.kind</code> is a cited provider estimate. Stage estimates, observations and proxies are context and never a deadline.</td></tr>
                <tr><th><code>aiPolicy</code></th><td>Cited model data-use terms: <code>allowed</code>, <code>restricted</code>, <code>prohibited</code> or <code>check-terms</code>.</td></tr>
                <tr><th><code>oauthProbe</code></th><td>Public OAuth or OIDC discovery metadata and developer portal status, observed without credentials. Not a client test.</td></tr>
                <tr><th><code>composio.managedOAuth</code></th><td><code>true</code>: Composio runs its own OAuth app. <code>false</code>: bring your own. <code>null</code>: not in the catalog. A route can narrow it with <code>managedEligible</code>.</td></tr>
                <tr><th><code>steps[].actor</code></th><td><code>agent</code>: do it. <code>human</code>: stop and hand over. <code>both</code>: prepare what <code>agentCan</code> says, then ask for what <code>humanMust</code> says.</td></tr>
                <tr><th><code>evidence.status</code></th><td>{(Object.keys(EVIDENCE_META) as Array<keyof typeof EVIDENCE_META>).map((status) => <span key={status} className="block"><code>{status}</code>: {status === "tested" ? "a page was opened in a real browser and the run stopped before signing in." : EVIDENCE_META[status].meaning}</span>)}</td></tr>
                <tr><th><code>difficulty</code></th><td>{DIFFICULTIES.map((level) => <span key={level} className="block"><code>{level}</code>: {GATE_LABEL[level].toLowerCase()}</span>)}</td></tr>
                <tr><th><code>meta.generatedBy</code></th><td>{(Object.keys(TIER_LABEL) as Array<keyof typeof TIER_LABEL>).map((tier) => <span key={tier} className="block"><code>{tier}</code>: {TIER_LABEL[tier]}</span>)}</td></tr>
              </tbody>
            </table>
          </div>
        </Section>

        <Section id="limits" title="What guides do not do">
          <ul className={styles.list}>
            <li>They do not create the OAuth app. Sign-in, payment, accepting terms and CAPTCHAs stay with the developer.</li>
            <li>Review times are cited provider estimates where they exist. Many providers publish none, and the guide says so instead of guessing.</li>
            <li>No guide records an authenticated user connection. Discovery probes and browser visits are public observations.</li>
            <li>Agent-researched guides can be wrong. Follow the cited sources for anything a launch date depends on.</li>
          </ul>
        </Section>
      </div>
    </div>
  );
}
