import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AgentBox } from "@/components/AgentBox";
import { EvidenceChip } from "@/components/EvidenceChip";
import { GuideActions } from "@/components/GuideActions";
import { ExternalIcon, StopIcon } from "@/components/icons";
import { PhaseTimeline } from "@/components/PhaseTimeline";
import { Screenshot } from "@/components/Screenshot";
import { StepList } from "@/components/StepList";
import { VerdictTiles } from "@/components/VerdictTiles";
import type { Guide } from "@/lib/guide-schema";
import { TIER_LABEL, composioDocsUrl, formatDate, formatDays, formatMinutes } from "@/lib/format";
import { getGuide } from "@/lib/guides";
import { guideToMarkdown } from "@/lib/markdown";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug } = await params;
  const entry = getGuide(slug);
  if (!entry) return { title: "Guide not found" };
  const { guide } = entry;
  const title = `${guide.name} OAuth: ${formatMinutes(guide.devReady.minutes)} to a dev app, ${formatDays(guide.production.days).toLowerCase()} to production`;
  return {
    title,
    description: guide.summary,
    alternates: { canonical: `/g/${guide.slug}`, types: { "application/json": `/api/guides/${guide.slug}`, "text/markdown": `/api/guides/${guide.slug}.md` } },
    openGraph: { title, description: guide.summary, type: "article", url: `/g/${guide.slug}` },
  };
}

/** Where the browser actually was for a step, so a reader can tell the provider's page from a third-party one. */
function AttemptUrl({ url }: { url: string }) {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  const shown = `${parsed.hostname}${parsed.pathname === "/" ? "" : parsed.pathname}`;
  return (
    <p className="small m-0 mt-0.5 [overflow-wrap:anywhere]">
      <span className="muted">Page: </span>
      {parsed.protocol === "https:" ? (
        <a className="link" href={parsed.href} target="_blank" rel="noreferrer nofollow">
          {shown}
        </a>
      ) : (
        shown
      )}
    </p>
  );
}

const KIND_LABEL = {
  "official-docs": "Official docs",
  policy: "Policy page",
  "composio-docs": "Composio docs",
  forum: "Forum report",
  blog: "Blog post",
  other: "Other",
} as const;

function Shortcut({ shortcut, sources }: { shortcut: Guide["shortcuts"][number]; sources: Guide["sources"] }) {
  return (
    <div className="well p-3.5">
      <p className="m-0">
        <span className="actor actor-you mr-2">Shortcut</span>
        <strong>{shortcut.title}.</strong> {shortcut.detail}
      </p>
      <div className="mt-2.5">
        <EvidenceChip evidence={shortcut.evidence} sources={sources} />
      </div>
    </div>
  );
}

export default async function GuidePage({ params }: Params) {
  const { slug } = await params;
  const entry = getGuide(slug);
  if (!entry) notFound();
  const { guide, origin } = entry;

  const tested = guide.steps.filter((step) => step.evidence.status === "tested").length;
  const facts = [
    `Last checked ${formatDate(guide.meta.lastChecked)}`,
    `${guide.sources.length} ${guide.sources.length === 1 ? "source" : "sources"}`,
    tested ? `${tested} ${tested === 1 ? "step" : "steps"} tested in a sandbox` : null,
    guide.openQuestions.length ? `${guide.openQuestions.length} open ${guide.openQuestions.length === 1 ? "question" : "questions"}` : null,
  ].filter((fact): fact is string => Boolean(fact));

  const managed = guide.composio.managedOAuth;

  return (
    <article className="wrap pb-6 pt-7">
      <nav aria-label="Breadcrumb" className="small muted no-print">
        <Link className="link" href="/">
          Library
        </Link>
        <span aria-hidden className="mx-2">
          /
        </span>
        <span>{guide.name}</span>
      </nav>

      <header className="mt-5 flex flex-wrap items-end justify-between gap-x-10 gap-y-6">
        <div className="min-w-0 max-w-[760px]">
          <h1 className="h-page m-0">
            {guide.name}
            <span className="sr-only">: OAuth path to production</span>
          </h1>
          <p className="lead m-0 mt-4">{guide.summary}</p>
          <ul className="small m-0 mt-4 flex list-none flex-wrap items-center gap-x-4 gap-y-2 p-0">
            <li>
              <span className={guide.meta.generatedBy === "hand-reviewed" ? "actor actor-agent" : "note-tag"}>{TIER_LABEL[guide.meta.generatedBy]}</span>
            </li>
            {origin === "fixture" && (
              <li>
                <span className="note-tag">Fixture data</span>
              </li>
            )}
            {facts.map((fact) => (
              <li key={fact} className="muted border-l border-line pl-4">
                {fact}
              </li>
            ))}
          </ul>
        </div>
        <GuideActions slug={guide.slug} markdown={guideToMarkdown(guide)} />
      </header>

      <div className="mt-8">
        <VerdictTiles difficulty={guide.difficulty} devReady={guide.devReady} production={guide.production} cost={guide.cost} />
      </div>

      <section className="panel mt-4 p-5 sm:p-6" aria-labelledby="path">
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
          <h2 id="path" className="h-section m-0">
            The path to production
          </h2>
          <p className="small muted m-0">{guide.production.note}</p>
        </div>
        {guide.phases.length > 0 ? (
          <PhaseTimeline phases={guide.phases} production={guide.production} />
        ) : (
          <p className="muted m-0">This guide lists no phases.</p>
        )}
        {guide.shortcuts.length > 0 && (
          <div className="mt-5 border-t border-line pt-5">
            <div className="grid gap-3 lg:grid-cols-2">
              {guide.shortcuts.slice(0, 2).map((shortcut) => (
                <Shortcut key={shortcut.title} shortcut={shortcut} sources={guide.sources} />
              ))}
            </div>
            {guide.shortcuts.length > 2 && (
              <details className="more mt-3">
                <summary>
                  {guide.shortcuts.length - 2} more {guide.shortcuts.length - 2 === 1 ? "shortcut" : "shortcuts"}
                </summary>
                <div className="grid gap-3 lg:grid-cols-2">
                  {guide.shortcuts.slice(2).map((shortcut) => (
                    <Shortcut key={shortcut.title} shortcut={shortcut} sources={guide.sources} />
                  ))}
                </div>
              </details>
            )}
          </div>
        )}
      </section>

      <div className="guide-cols mt-10 grid gap-x-10 gap-y-10 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-12">
          <section aria-labelledby="steps">
            <h2 id="steps" className="h-section m-0 mb-3">
              Steps
            </h2>
            <StepList steps={guide.steps} sources={guide.sources} />
          </section>

          <section aria-labelledby="handoff">
            <h2 id="handoff" className="h-section m-0 mb-4">
              Who does what
            </h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="panel box">
                <span className="actor actor-agent">Agent</span>
                <ul className="prose-list mt-2">
                  {guide.handoff.agentCan.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              </div>
              <div className="panel box">
                <span className="actor actor-you">You</span>
                <ul className="prose-list mt-2">
                  {guide.handoff.humanMust.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              </div>
            </div>
          </section>

          {guide.nuances.length > 0 && (
            <section aria-labelledby="nuances">
              <h2 id="nuances" className="h-section m-0 mb-3">
                What surprises developers
              </h2>
              <div className="rows">
                {guide.nuances.map((nuance) => (
                  <div key={nuance.title}>
                    <p className="m-0 max-w-[70ch]">
                      <strong>{nuance.title}.</strong> {nuance.detail}
                    </p>
                    <div className="mt-2">
                      <EvidenceChip evidence={nuance.evidence} sources={guide.sources} />
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          <section aria-labelledby="attempt">
            <h2 id="attempt" className="h-section m-0 mb-3">
              Sandbox attempt
            </h2>
            {guide.attempt.performed ? (
              <>
                <p className="m-0 max-w-[70ch]">{guide.attempt.summary}</p>
                {guide.attempt.date && <p className="small muted m-0 mt-1">Run on {formatDate(guide.attempt.date)} in a headless browser with no account.</p>}
                {guide.attempt.steps.length > 0 && (
                  <ol className="m-0 mt-5 grid list-none gap-4 p-0 sm:grid-cols-2">
                    {guide.attempt.steps.map((step, index) => (
                      <li key={index} className="min-w-0">
                        {step.screenshot && <Screenshot src={`/api/attempts/${guide.slug}/${step.screenshot}`} caption={step.action} />}
                        <p className="small m-0 mt-2 [overflow-wrap:anywhere]">
                          <strong>
                            {index + 1}. {step.action}
                          </strong>
                        </p>
                        <p className="small muted m-0 mt-0.5 [overflow-wrap:anywhere]">{step.result}</p>
                        {step.url && <AttemptUrl url={step.url} />}
                      </li>
                    ))}
                  </ol>
                )}
                {guide.attempt.stoppedAt && (
                  <p className="well m-0 mt-5 flex items-start gap-2.5 p-3.5">
                    <StopIcon className="status-stop mt-0.5 flex-none" />
                    <span>
                      <strong>Where the agent stopped:</strong> {guide.attempt.stoppedAt}. It does not sign in, create accounts or solve CAPTCHAs, so
                      this is where you take over.
                    </span>
                  </p>
                )}
              </>
            ) : (
              <p className="muted m-0 max-w-[70ch]">
                No sandbox run for this guide, so nothing here is marked tested. {guide.attempt.summary}
              </p>
            )}
          </section>

          {guide.openQuestions.length > 0 && (
            <section aria-labelledby="questions">
              <h2 id="questions" className="h-section m-0 mb-2">
                Open questions
              </h2>
              <p className="small muted m-0 mb-2">What the run could not confirm. Check these before you commit to a date.</p>
              <ul className="prose-list">
                {guide.openQuestions.map((question) => (
                  <li key={question}>{question}</li>
                ))}
              </ul>
            </section>
          )}

          <section aria-labelledby="sources">
            <h2 id="sources" className="h-section m-0 mb-3">
              Sources
            </h2>
            <ol className="m-0 list-none space-y-2.5 p-0">
              {guide.sources.map((source, index) => (
                <li key={source.id} className="grid grid-cols-[1.75rem_minmax(0,1fr)]">
                  <span className="muted tabular-nums">{index + 1}.</span>
                  <span className="min-w-0">
                    <a className="link print-url font-semibold [overflow-wrap:anywhere]" href={source.url} target="_blank" rel="noreferrer">
                      {source.title}
                    </a>
                    <span className="small muted block">
                      {KIND_LABEL[source.kind]}, read {formatDate(source.retrieved)}
                    </span>
                  </span>
                </li>
              ))}
            </ol>
          </section>
        </div>

        <aside className="min-w-0 space-y-4">
          {guide.blockers.length > 0 && (
            <section className="panel box" aria-labelledby="blockers">
              <h2 id="blockers" className="h-box m-0 mb-3">
                Blockers you might hit
              </h2>
              <div className="rows">
                {guide.blockers.map((blocker) => (
                  <div key={blocker.title}>
                    <p className="m-0 font-semibold">{blocker.title}</p>
                    <p className="small m-0 mt-0.5">{blocker.detail}</p>
                    <div className="mt-2">
                      <EvidenceChip evidence={blocker.evidence} sources={guide.sources} />
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {guide.requirements.length > 0 && (
            <section className="panel box" aria-labelledby="requirements">
              <h2 id="requirements" className="h-box m-0 mb-3">
                Requirements
              </h2>
              <div className="rows">
                {guide.requirements.map((requirement) => (
                  <div key={requirement.label}>
                    <p className="m-0 font-semibold">{requirement.label}</p>
                    <p className="small muted m-0 mt-0.5">Applies: {requirement.when}</p>
                    <div className="mt-2">
                      <EvidenceChip evidence={requirement.evidence} sources={guide.sources} />
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {guide.scopes.length > 0 && (
            <section className="panel box" aria-labelledby="scopes">
              <h2 id="scopes" className="h-box m-0 mb-3">
                Scopes developers ask for
              </h2>
              <div className="rows">
                {guide.scopes.map((scope) => (
                  <div key={scope.name}>
                    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                      <code className="[overflow-wrap:anywhere]">{scope.name}</code>
                      <span className={`tier tier-${scope.tier}`}>{scope.tier}</span>
                    </div>
                    {scope.note && <p className="small muted m-0 mt-1">{scope.note}</p>}
                  </div>
                ))}
              </div>
            </section>
          )}

          <section className="panel box" aria-labelledby="composio">
            <h2 id="composio" className="h-box m-0 mb-2">
              On Composio
            </h2>
            {managed === true && (
              <p className="small m-0">
                <strong>Managed.</strong> Composio supplies a {guide.name} OAuth app, so your users can connect today without this process. Bring
                your own app when you want your name on the consent screen, your own quota, or scopes the shared app does not request.
              </p>
            )}
            {managed === false && (
              <p className="small m-0">
                <strong>Bring your own app.</strong> Composio has no shared OAuth app for {guide.name}. You need your own client ID and secret
                before any user can connect, so this guide is the critical path.
              </p>
            )}
            {managed === null && <p className="small m-0">{guide.name} is not in Composio&apos;s toolkit catalog.</p>}
            {guide.composio.slug && (
              <a className="link small print-url mt-3 inline-flex items-center gap-1.5 font-semibold" href={composioDocsUrl(guide.composio.slug)} target="_blank" rel="noreferrer">
                {guide.name} toolkit in the Composio docs
                <ExternalIcon width={13} height={13} />
              </a>
            )}
          </section>

          <section className="panel box" aria-labelledby="agent">
            <h2 id="agent" className="h-box m-0 mb-3">
              For your coding agent
            </h2>
            <AgentBox slug={guide.slug} name={guide.name} />
          </section>

          {guide.developerPortal && (
            <a className="btn btn-ghost no-print w-full" href={guide.developerPortal} target="_blank" rel="noreferrer">
              Open the {guide.provider} developer portal
              <ExternalIcon />
            </a>
          )}
        </aside>
      </div>
    </article>
  );
}
