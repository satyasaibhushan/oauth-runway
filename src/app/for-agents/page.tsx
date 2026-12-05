import type { Metadata } from "next";
import { headers } from "next/headers";
import { CopyButton } from "@/components/CopyButton";
import { CopyIcon } from "@/components/icons";
import { DIFFICULTIES, DIFFICULTY_META, EVIDENCE_META, TIER_LABEL, formatDays, formatMinutes } from "@/lib/format";
import { listGuides, requestOrigin } from "@/lib/guides";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "For agents",
  description: "Every guide as JSON and Markdown at stable URLs, plus an llms.txt index, so a coding agent can follow the OAuth path itself.",
};

export default async function ForAgentsPage() {
  const origin = requestOrigin(await headers());
  const guides = listGuides();
  const example = guides.find(({ guide }) => guide.meta.generatedBy === "hand-reviewed")?.guide ?? guides[0]?.guide;
  const slug = example?.slug ?? "gmail";

  const prompt = [
    `Before you write any OAuth code for an app, fetch ${origin}/api/guides and find it by name.`,
    `Then read ${origin}/api/guides/<slug>.md.`,
    "Do every step marked Agent yourself. For steps marked You, stop and tell me exactly what to do and which page to open.",
    "Plan around the production clock, not the dev-ready clock. Treat claims marked inferred or uncertain as unverified.",
  ].join("\n");

  const sample = example
    ? JSON.stringify(
        {
          slug: example.slug,
          name: example.name,
          difficulty: example.difficulty,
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

  return (
    <div className="wrap pb-6 pt-9">
      <h1 className="h-page m-0">For agents</h1>
      <p className="lead m-0 mt-4">
        Every guide is served as JSON and as Markdown at a stable URL. Point your coding agent at one before it starts an OAuth integration, so it
        knows which steps it can do, where it has to hand over to you, and how long the approval will take.
      </p>

      <div className="mt-9 grid gap-x-12 gap-y-10 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-10">
          <section aria-labelledby="endpoints">
            <h2 id="endpoints" className="h-section m-0 mb-3">
              Endpoints
            </h2>
            <div className="table-scroll">
              <table className="kv">
                <tbody>
                  <tr>
                    <th>
                      {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- a JSON route handler, not a page */}
                      <a className="link" href="/api/guides">
                        <code>GET /api/guides</code>
                      </a>
                    </th>
                    <td>Index of all {guides.length} guides: both clocks, difficulty, and links to each format.</td>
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
                    <td>Screenshots from the sandbox attempt, named in the guide&apos;s attempt steps.</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p className="small muted m-0 mt-3">No key needed. Responses are not cached, so a guide generated a minute ago is already there.</p>
          </section>

          <section aria-labelledby="try">
            <h2 id="try" className="h-section m-0 mb-3">
              Try it
            </h2>
            <pre className="codeblock">{`curl ${origin}/api/guides/${slug}`}</pre>
            {sample && (
              <>
                <p className="small muted m-0 mb-2 mt-4">A trimmed response. The full guide also carries requirements, blockers, scopes, the sandbox attempt and open questions.</p>
                <pre className="codeblock max-h-[420px] overflow-y-auto">{sample}</pre>
              </>
            )}
          </section>

          <section aria-labelledby="schema">
            <h2 id="schema" className="h-section m-0 mb-3">
              How to read a guide
            </h2>
            <div className="table-scroll">
              <table className="kv">
                <tbody>
                  <tr>
                    <th>
                      <code>devReady.minutes</code>
                    </th>
                    <td>Minutes from nothing to a client ID that the developer and test users can authorize.</td>
                  </tr>
                  <tr>
                    <th>
                      <code>production.days</code>
                    </th>
                    <td>
                      Days until any user outside the developer&apos;s org can connect. <code>null</code> means no upper bound is known, not zero.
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
                      <code>evidence.status</code>
                    </th>
                    <td>
                      {(Object.keys(EVIDENCE_META) as Array<keyof typeof EVIDENCE_META>).map((status) => (
                        <span key={status} className="block">
                          <code>{status}</code>: {EVIDENCE_META[status].meaning}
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
                          <code>{level}</code>: {DIFFICULTY_META[level].meaning}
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
                        <code>meta.reviewed</code> is <code>true</code> for the first tier. It marks the method, not a sign-off by a person.
                      </span>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>
        </div>

        <aside className="min-w-0 space-y-4">
          <section className="panel box" aria-labelledby="prompt">
            <h2 id="prompt" className="h-box m-0 mb-3">
              A prompt to give your agent
            </h2>
            <pre className="codeblock !whitespace-pre-wrap">{prompt}</pre>
            <div className="mt-3">
              <CopyButton text={prompt} done="Prompt copied" className="btn btn-sm" icon={<CopyIcon width={14} height={14} />}>
                Copy the prompt
              </CopyButton>
            </div>
          </section>

          {example && (
            <section className="panel box" aria-labelledby="oneline">
              <h2 id="oneline" className="h-box m-0 mb-3">
                What llms.txt says about {example.name}
              </h2>
              <pre className="codeblock !whitespace-pre-wrap">
                {`- [${example.name}](${origin}/api/guides/${example.slug}.md): ${example.difficulty}, dev-ready in ${formatMinutes(example.devReady.minutes).toLowerCase()}, production: ${formatDays(example.production.days).toLowerCase()}`}
              </pre>
            </section>
          )}

          <section className="panel box" aria-labelledby="limits">
            <h2 id="limits" className="h-box m-0 mb-2">
              What the guides do not do
            </h2>
            <ul className="prose-list small">
              <li>They do not create the OAuth app. Sign-in, payment and identity checks stay with the developer.</li>
              <li>Review times are ranges from provider docs and public reports, not promises.</li>
              <li>Agent-generated guides can be wrong. Follow the cited sources for anything a launch date depends on.</li>
            </ul>
          </section>
        </aside>
      </div>
    </div>
  );
}
