import type { Metadata } from "next";
import { headers } from "next/headers";
import { PromptBlock } from "@/components/runway/PromptBlock";
import { GATE_LABEL, KIT, guidePrompt, kitBit, knownWait, submitStepIndex, waitWords } from "@/lib/derive";
import { DIFFICULTIES, EVIDENCE_META, TIER_LABEL, formatMinutes } from "@/lib/format";
import { listGuides, requestOrigin } from "@/lib/guides";
import { encodeApp, encodeProgress } from "@/lib/plan-state";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "API",
  description:
    "Every guide as JSON and Markdown at stable URLs, an llms.txt index, and a documented link format for progress, so a coding agent can follow an OAuth path and tick off steps.",
};

function Code({ children }: { children: string }) {
  return (
    <div className="code-scroll max-w-full">
      <pre className="codeblock max-w-full">{children}</pre>
    </div>
  );
}

export default async function ForAgentsPage() {
  const origin = requestOrigin(await headers());
  const guides = listGuides();
  // The example is an app with a wait, so the submitted day means something.
  const waiting = guides.filter(({ guide }) => submitStepIndex(guide) !== null);
  const pick = waiting.find(({ guide }) => guide.meta.generatedBy === "hand-reviewed") ?? waiting[0] ?? guides[0];
  const example = pick?.guide;
  const second = guides.find(({ guide }) => guide.slug !== example?.slug && guide.steps.length >= 3)?.guide;
  const slug = example?.slug ?? "gmail";
  const submitIndex = example ? submitStepIndex(example) : null;

  const today = new Date().toISOString().slice(0, 10);
  const kitMask = (1 << kitBit("privacy")) | (1 << kitBit("domain"));
  // Every step up to and including the submit step is checked, and the submit step was checked on day 2.
  const checkedCount = submitIndex === null ? 3 : submitIndex + 1;
  const exampleApp = { slug, done: 2 ** checkedCount - 1, submitted: submitIndex === null ? null : 2 };
  const planApps = [exampleApp, ...(second ? [{ slug: second.slug, done: 0b1, submitted: null }] : [])];
  const planLink = `/plan?a=${planApps.map(encodeApp).join(",")}&k=${kitMask}&s=${today}`;
  const guideLink = `/g/${slug}?p=${encodeProgress(exampleApp)}&k=${kitMask}&s=${today}`;

  const sample = example
    ? JSON.stringify(
        {
          slug: example.slug,
          name: example.name,
          difficulty: example.difficulty,
          composio: example.composio,
          devReady: { minutes: example.devReady.minutes, label: example.devReady.label },
          production: { days: example.production.days, label: example.production.label, gate: example.production.gate },
          steps: [
            {
              id: example.steps[0].id,
              title: example.steps[0].title,
              actor: example.steps[0].actor,
              evidence: { status: example.steps[0].evidence.status, sourceIds: example.steps[0].evidence.sourceIds },
            },
          ],
          sources: [{ id: example.sources[0].id, title: example.sources[0].title, url: example.sources[0].url }],
        },
        null,
        2,
      )
    : "";

  const agentPrompt = example
    ? [`Before you write any OAuth code, find the app at ${origin}/api/guides, then read its .md guide. For example:`, "", guidePrompt(example, 0, origin)].join("\n")
    : "";

  return (
    <div className="wrap pb-6 pt-10">
      <h1 className="t-h1 m-0">API for agents</h1>
      <p className="t-verdict measure m-0 mt-4">
        Every guide is served as JSON and as Markdown at a stable URL. Point your coding agent at one before it starts an OAuth integration. It learns
        which steps it can do, where it has to hand over to you, and whether the provider keeps you waiting. It can also write a link that shows which
        steps are done.
      </p>

      <div className="mt-10 grid gap-x-12 gap-y-12 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-12">
          <section aria-labelledby="endpoints">
            <h2 id="endpoints" className="t-h2 m-0 mb-4">
              Endpoints
            </h2>
            <div className="panel table-scroll px-4 py-1 sm:px-5">
              <table className="kv">
                <tbody>
                  <tr>
                    <th>
                      {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- a JSON route handler, not a page */}
                      <a className="link" href="/api/guides">
                        <code>GET /api/guides</code>
                      </a>
                    </th>
                    <td>Index of all {guides.length} guides: the wait, difficulty, and links to each format.</td>
                  </tr>
                  <tr>
                    <th>
                      <a className="link" href={`/api/guides/${slug}`}>
                        <code>GET /api/guides/{"{slug}"}</code>
                      </a>
                    </th>
                    <td>One full guide as JSON. A trailing .json also works.</td>
                  </tr>
                  <tr>
                    <th>
                      <a className="link" href={`/api/guides/${slug}.md`}>
                        <code>GET /api/guides/{"{slug}"}.md</code>
                      </a>
                    </th>
                    <td>The same guide as Markdown, with numbered source citations.</td>
                  </tr>
                  <tr>
                    <th>
                      <a className="link" href="/llms.txt">
                        <code>GET /llms.txt</code>
                      </a>
                    </th>
                    <td>Plain-text index of every guide with its verdict on one line.</td>
                  </tr>
                  <tr>
                    <th>
                      <code>GET /api/attempts/{"{slug}"}/{"{file}"}</code>
                    </th>
                    <td>Screenshots from the browser attempt, named in the guide&apos;s attempt steps.</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p className="t-small muted m-0 mt-3">No key needed. Responses are not cached, so a guide generated a minute ago is already there.</p>
          </section>

          <section aria-labelledby="try">
            <h2 id="try" className="t-h2 m-0 mb-4">
              Try it
            </h2>
            <Code>{`curl ${origin}/api/guides/${slug}`}</Code>
            {sample && (
              <>
                <p className="t-small muted m-0 mb-2 mt-4">
                  A trimmed response. The full guide also carries requirements, blockers with what to do about each, scopes, the browser attempt and open
                  questions.
                </p>
                <div className="code-scroll max-w-full">
                  <pre className="codeblock max-h-[420px] max-w-full overflow-y-auto">{sample}</pre>
                </div>
              </>
            )}
          </section>

          <section aria-labelledby="schema">
            <h2 id="schema" className="t-h2 m-0 mb-4">
              How to read a guide
            </h2>
            <div className="panel table-scroll px-4 py-1 sm:px-5">
              <table className="kv">
                <tbody>
                  <tr>
                    <th>
                      <code>devReady.minutes</code>
                    </th>
                    <td>Hands-on minutes to a usable test client once prerequisite access is available. <code>devReady.start</code> identifies an immediate,
                      conditional or unbounded start. <code>firstCallMinutes</code> includes setup and the first successful test operation.</td>
                  </tr>
                  <tr>
                    <th>
                      <code>production.days</code>
                    </th>
                    <td>
                      An end-to-end estimate for the stated route. Check <code>production.timing</code> for provenance and the start event.
                      A partial stage, observation or proxy provides context for the wait. <code>submitStepId</code> names the event that starts the review clock.
                    </td>
                  </tr>
                  <tr>
                    <th><code>routes</code></th>
                    <td>Whole-field overrides and filters over the original step and requirement positions. Use <code>?route=&lt;id&gt;</code>
                      on Markdown endpoints. <code>?route=default</code> returns the base guide.</td>
                  </tr>
                  <tr>
                    <th><code>aiPolicy, reviewContact, oauthProbe</code></th>
                    <td>Cited model data-use guidance, provider contact details and public metadata observations. Portal or protocol metadata records a public observation.</td>
                  </tr>
                  <tr>
                    <th>
                      <code>composio.managedOAuth</code>
                    </th>
                    <td>
                      <code>true</code>: Composio runs its own OAuth app, so users can connect before you register yours. <code>false</code>: you bring your
                      own. <code>null</code>: not in Composio&apos;s catalog.
                    </td>
                  </tr>
                  <tr>
                    <th>
                      <code>steps[].actor</code>
                    </th>
                    <td>
                      <code>agent</code>: do it. <code>human</code>: stop and hand over. <code>both</code>: prepare what <code>agentCan</code> describes, then
                      ask for what <code>humanMust</code> describes.
                    </td>
                  </tr>
                  <tr>
                    <th>
                      <code>blockers[].whatToDo</code>
                    </th>
                    <td>
                      How to get past the blocker, from facts already in the same guide. <code>null</code> when the guide holds no way around it. Ask the
                      provider instead.
                    </td>
                  </tr>
                  <tr>
                    <th>
                      <code>evidence.status</code>
                    </th>
                    <td>
                      {(Object.keys(EVIDENCE_META) as Array<keyof typeof EVIDENCE_META>).map((status) => (
                        <span key={status} className="block">
                          <code>{status}</code>: {status === "tested" ? "The agent opened a real page in a browser and stopped before signing in." : EVIDENCE_META[status].meaning}
                        </span>
                      ))}
                    </td>
                  </tr>
                  <tr>
                    <th>
                      <code>difficulty</code>
                    </th>
                    <td>
                      {DIFFICULTIES.map((level) => (
                        <span key={level} className="block">
                          <code>{level}</code>: {GATE_LABEL[level].toLowerCase()}
                        </span>
                      ))}
                    </td>
                  </tr>
                  <tr>
                    <th>
                      <code>meta.generatedBy</code>
                    </th>
                    <td>
                      {(Object.keys(TIER_LABEL) as Array<keyof typeof TIER_LABEL>).map((tier) => (
                        <span key={tier} className="block">
                          <code>{tier}</code>: {TIER_LABEL[tier]}
                        </span>
                      ))}
                      <span className="block">
                        <code>meta.reviewed</code> is <code>true</code> for the first tier.
                      </span>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          <section aria-labelledby="progress">
            <h2 id="progress" className="t-h2 m-0">
              Progress links
            </h2>
            <p className="t-body measure m-0 mt-2">
              A launch plan has no account behind it. The link is the whole state: which apps, which steps are checked, which prep is done, and the day
              each submission went in. An agent can read a link a developer shares, and can write one to show the developer where things stand.
            </p>
            <div className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-4">
              <Code>{`${origin}/plan?a=<app>,<app>&k=<prep>&s=<start>\n${origin}/g/<slug>?p=<progress>&k=<prep>&s=<start>`}</Code>
              <div className="panel table-scroll px-4 py-1 sm:px-5">
                <table className="kv">
                  <tbody>
                    <tr>
                      <th>
                        <code>a</code>
                      </th>
                      <td>
                        Plan page only. Comma-separated apps, each <code>slug</code>, <code>slug.done</code> or <code>slug.done.submitted</code>. Repeated
                        slugs and malformed entries are ignored.
                      </td>
                    </tr>
                    <tr>
                      <th>
                        <code>p</code>
                      </th>
                      <td>
                        Guide page only. The same as one app&apos;s part of <code>a</code>: <code>done</code> or <code>done.submitted</code>.
                      </td>
                    </tr>
                    <tr>
                      <th>
                        <code>done</code>
                      </th>
                      <td>
                        Lowercase hex, at most 8 digits. Bit <code>i</code> set means <code>steps[i]</code> in that guide&apos;s JSON is checked, counting
                        from 0. Checked steps: <code>steps.filter((_, i) =&gt; (done &gt;&gt; i) &amp; 1)</code>. A value with a bit past the guide&apos;s last
                        step belongs to an older version of the guide and is dropped.
                      </td>
                    </tr>
                    <tr>
                      <th>
                        <code>submitted</code>
                      </th>
                      <td>
                        Whole days from <code>s</code> to the day the submit step was checked. The submit step is the one that starts the provider&apos;s
                        clock: the last step whose title says submit, apply, send or request. Failing that, the last step an agent cannot do alone whose
                        title mentions review, approval, verification, publishing, partner, certification or go-live. Apps with no wait have none.
                      </td>
                    </tr>
                    <tr>
                      <th>
                        <code>k</code>
                      </th>
                      <td>
                        A bitmask of prep items marked ready, shared by every app in the link. Bits:{" "}
                        {KIT.map((entry, index) => (
                          <span key={entry.kind}>
                            {index > 0 && ", "}
                            {entry.bit} {entry.label.toLowerCase()}
                          </span>
                        ))}
                        . New items are only ever added at the end.
                      </td>
                    </tr>
                    <tr>
                      <th>
                        <code>s</code>
                      </th>
                      <td>
                        <code>YYYY-MM-DD</code>, the day of the first checkmark. Wait dates are <code>s</code> plus <code>submitted</code> plus the
                        provider&apos;s range.
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
              {example && (
                <div>
                  <p className="t-small muted m-0 mb-2">
                    Example. Steps 1 to {checkedCount} of {example.name} are checked
                    {submitIndex !== null ? `, and the submit step ("${example.steps[submitIndex].title}") was checked two days after the start` : ""}
                    {second ? `. ${second.name} has its first step checked` : ""}. Privacy policy and verified domain are ready.
                  </p>
                  <Code>{`${planLink}\n${guideLink}`}</Code>
                  <p className="t-small muted m-0 mt-2">
                    In <code>p={encodeProgress(exampleApp)}</code>, <code>{exampleApp.done.toString(16)}</code> is binary{" "}
                    <code>{exampleApp.done.toString(2)}</code>, one bit for each of the first {checkedCount} steps.
                  </p>
                </div>
              )}
            </div>
            <p className="t-small muted measure m-0 mt-3">
              Opening a link shows its progress on the page and offers to keep it. It changes nothing on the server and nothing at the provider.
            </p>
          </section>
        </div>

        <aside className="min-w-0 space-y-6">
          {agentPrompt && <PromptBlock title="A prompt to give your agent" text={agentPrompt} label="Copy the prompt" />}

          {example && (
            <section className="panel p-4 sm:p-5" aria-labelledby="oneline">
              <h2 id="oneline" className="t-row m-0 mb-3">
                What llms.txt says about {example.name}
              </h2>
              <div className="code-scroll">
                <pre className="codeblock">
                  {`- [${example.name}](${origin}/api/guides/${example.slug}.md): ${example.difficulty}, dev-ready in ${formatMinutes(example.devReady.minutes).toLowerCase()}, production: ${waitWords(knownWait(example)).toLowerCase()}`}
                </pre>
              </div>
            </section>
          )}

          <section className="panel p-4 sm:p-5" aria-labelledby="limits">
            <h2 id="limits" className="t-row m-0 mb-2">
              What the guides do not do
            </h2>
            <ul className="prose-list t-small">
              <li>They do not create the OAuth app. Sign-in, payment, accepting terms and CAPTCHAs stay with the developer.</li>
              <li>Review times are ranges from provider docs and public reports, not promises. Many providers publish none.</li>
              <li>Agent-generated guides can be wrong. Follow the cited sources for anything a launch date depends on.</li>
            </ul>
          </section>
        </aside>
      </div>
    </div>
  );
}
