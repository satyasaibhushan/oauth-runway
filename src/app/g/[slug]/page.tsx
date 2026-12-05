import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { AppIcon } from "@/components/runway/AppIcon";
import { BrowserFrame } from "@/components/runway/BrowserFrame";
import { ExternalGlyph } from "@/components/runway/Button";
import { Checklist } from "@/components/runway/Checklist";
import { Citation, sourceNumbers } from "@/components/runway/Citation";
import { EvidenceMark } from "@/components/runway/EvidenceMark";
import { CopyButton } from "@/components/runway/Button";
import { GuideActions, GuideCaseChart, GuideNotices, GuideVerdict } from "@/components/runway/GuideClient";
import { GuideProvider } from "@/components/runway/GuideProvider";
import { appIconPath } from "@/components/runway/icon-path";
import { NextUpCard } from "@/components/runway/NextUpCard";
import { SomethingElseRow, StuckRow } from "@/components/runway/StuckRow";
import { actorCounts, composioShortcutIndex, effortSentence, evidenceItems, feeLine, knownWait, orderedShortcuts, titleWait, verdictSentence, waits } from "@/lib/derive";
import { TIER_LABEL, composioDocsUrl, formatDate } from "@/lib/format";
import type { Guide } from "@/lib/guide-schema";
import { getGuide, requestOrigin } from "@/lib/guides";
import { guideToMarkdown } from "@/lib/markdown";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug } = await params;
  const entry = getGuide(slug);
  if (!entry) return { title: "Guide not found" };
  const { guide } = entry;
  const title = `${guide.name} OAuth app: ${titleWait(guide)}`;
  const description = `${verdictSentence(guide)} The gate: ${gateText(guide)}`;
  return {
    title,
    description,
    alternates: { canonical: `/g/${guide.slug}`, types: { "application/json": `/api/guides/${guide.slug}`, "text/markdown": `/api/guides/${guide.slug}.md` } },
    openGraph: { title, description, type: "article", url: `/g/${guide.slug}` },
  };
}

/** Lowercase the first letter for use mid-sentence, unless the first word is a name such as the provider's. */
function gateText(guide: Guide): string {
  const text = guide.production.gate.trim();
  const first = text.split(/[\s,]/)[0] ?? "";
  const names = new Set(`${guide.provider} ${guide.name}`.split(/\s+/));
  if (!/^[A-Z][a-z]/.test(first) || names.has(first)) return text;
  return text[0].toLowerCase() + text.slice(1);
}
const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

const KIND_LABEL: Record<Guide["sources"][number]["kind"], string> = {
  "official-docs": "Official docs",
  policy: "Policy",
  "composio-docs": "Composio docs",
  forum: "Forum",
  blog: "Blog",
  other: "Other",
};

const REVIEW_TIERS = new Set(["sensitive", "restricted", "admin"]);

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

/** "gmail.send" from "https://www.googleapis.com/auth/gmail.send"; plain scopes stay as they are. */
function shortScope(name: string): string {
  if (!/^https?:\/\//.test(name)) return name;
  const tail = name.replace(/\/+$/, "").split("/").pop() ?? name;
  return tail || name;
}

/** "developers.google.com/…/scopes" for captions: host, then the end of the path. */
function middleUrl(url: string, max = 44): string {
  const bare = url.replace(/^https?:\/\//, "").replace(/\/$/, "");
  if (bare.length <= max) return bare;
  const host = bare.split("/")[0];
  const tail = bare.slice(-Math.max(8, max - host.length - 2));
  return `${host}/…${tail.slice(tail.indexOf("/") >= 0 ? tail.indexOf("/") : 0)}`;
}

/** An attempt step's action text with each URL shortened in the middle, mono, full URL on hover. */
function ActionText({ text }: { text: string }) {
  const parts = text.split(/(https?:\/\/\S+)/);
  return (
    <>
      {parts.map((part, index) =>
        /^https?:\/\//.test(part) ? (
          <span key={index} className="mono text-[12px]" title={part}>
            {middleUrl(part.replace(/[.,)]+$/, ""))}
          </span>
        ) : (
          <span key={index}>{part}</span>
        ),
      )}
    </>
  );
}

function Section({ id, title, intro, children }: { id: string; title: ReactNode; intro?: ReactNode; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="section scroll-mt-20">
      <h2 id={`${id}-title`} className="t-h2 m-0">
        {title}
      </h2>
      {intro && <p className="t-small muted measure m-0 mt-1">{intro}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

function ItemText({ item, numbers }: { item: Guide["nuances"][number]; numbers: Map<string, number> }) {
  return (
    <>
      <p className="m-0">
        <span className="font-semibold">{item.title}.</span> {item.detail}
        <Citation ids={item.evidence.sourceIds} numbers={numbers} />
      </p>
      {item.evidence.status !== "sourced" && (
        <div className="mt-1.5">
          <EvidenceMark status={item.evidence.status} note={item.evidence.note} />
        </div>
      )}
    </>
  );
}

function ShortcutCard({ item, numbers, wide = false }: { item: Guide["shortcuts"][number]; numbers: Map<string, number>; wide?: boolean }) {
  return (
    <li className={`panel p-4 ${wide ? "sm:col-span-2" : ""}`}>
      <p className="t-row m-0">{item.title}</p>
      <p className="t-small m-0 mt-1">
        {item.detail}
        <Citation ids={item.evidence.sourceIds} numbers={numbers} />
      </p>
      {item.evidence.status !== "sourced" && (
        <div className="mt-2">
          <EvidenceMark status={item.evidence.status} note={item.evidence.note} />
        </div>
      )}
    </li>
  );
}

function More({ count, label, children }: { count: number; label: string; children: ReactNode }) {
  return (
    <details className="acc mt-3">
      <summary className="btn btn-text t-small inline-flex">
        {label.replace("{n}", String(count))}
      </summary>
      <div className="mt-3">{children}</div>
    </details>
  );
}

export default async function GuidePage({ params }: Params) {
  const { slug } = await params;
  const entry = getGuide(slug);
  if (!entry) notFound();
  const { guide, origin: dataOrigin } = entry;
  const origin = requestOrigin(await headers());
  const numbers = sourceNumbers(guide.sources);
  const icon = appIconPath(guide);

  const managed = guide.composio.managedOAuth;
  const composioIndex = composioShortcutIndex(guide);
  const composioShortcut = composioIndex === null ? null : guide.shortcuts[composioIndex];
  const shortcuts = orderedShortcuts(guide).filter((entry) => !(managed === true && entry.index === composioIndex));

  const counts = actorCounts([guide]);
  const testedSteps = guide.steps.filter((step) => step.evidence.status === "tested").length;
  const items = evidenceItems(guide);
  const reasoning = items.filter((item) => item.evidence.status === "inferred");
  const uncertain = items.filter((item) => item.evidence.status === "uncertain");
  const waiting = waits(knownWait(guide));

  const attemptShots = guide.attempt.steps.filter((step) => step.screenshot);

  return (
    <GuideProvider guide={guide} origin={origin}>
      <article className="wrap pb-28 pt-8 lg:pb-12">
        <GuideNotices />

        {/* Header */}
        <header className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between lg:gap-10">
          <div className="min-w-0 max-w-[760px]">
            <div className="flex items-center gap-3">
              <AppIcon name={guide.name} path={icon} size={32} />
              <h1 className="t-h1 m-0">
                {guide.name}
                <span className="sr-only">: OAuth app setup and approval</span>
              </h1>
            </div>
            <GuideVerdict />
            <p className="muted measure m-0 mt-2">
              <span className="font-medium text-ink">The gate:</span> {gateText(guide)}
            </p>
            <p className="t-small muted m-0 mt-3 flex flex-wrap gap-x-1">
              <span>
                <a className="link-quiet" href="#sources">
                  {plural(guide.sources.length, "source")}
                </a>
                , checked {formatDate(guide.meta.lastChecked)}.
              </span>
              {testedSteps > 0 ? (
                <span>
                  <a className="link-quiet" href="#tested">
                    {plural(testedSteps, "step")} tried in a real browser
                  </a>
                  .
                </span>
              ) : guide.attempt.performed ? (
                <span>
                  <a className="link-quiet" href="#tested">
                    Tried in a real browser
                  </a>
                  .
                </span>
              ) : null}
              {guide.openQuestions.length > 0 && (
                <span>
                  <a className="link-quiet" href="#not-confirmed">
                    {plural(guide.openQuestions.length, "open question")}
                  </a>
                  .
                </span>
              )}
              <span className="text-ink/80">{TIER_LABEL[guide.meta.generatedBy]}.</span>
              {dataOrigin === "fixture" && <span>Fixture data.</span>}
            </p>
          </div>
          <div className="flex-none">
            <GuideActions markdown={guideToMarkdown(guide, `${origin}/g/${guide.slug}`)} />
          </div>
        </header>

        {/* Two columns from here down, so "Next up" sits on the first screen. */}
        <div className="mt-6 grid gap-x-6 lg:grid-cols-12">
          <div className="min-w-0 lg:col-span-8">
            {/* Override 1: the managed app comes first. */}
            {managed === true && (
              <aside className="panel mb-4 flex gap-3 p-4 sm:p-5" aria-labelledby="managed-title">
                <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true" className="mt-0.5 flex-none text-done">
                  <circle cx="10" cy="10" r="8.25" fill="none" stroke="currentColor" strokeWidth="1.5" />
                  <path d="M6.5 10.2 8.9 12.5 13.5 7.8" stroke="currentColor" strokeWidth="1.7" fill="none" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                <div className="min-w-0">
                  <h2 id="managed-title" className="t-row m-0">
                    You may not need your own app
                  </h2>
                  <p className="m-0 mt-1">
                    Composio runs its own {guide.name} OAuth app. Your users can connect today, with Composio&apos;s name on the consent screen and
                    Composio&apos;s shared limits. Register your own when you need your brand, your own scopes, or higher limits.
                    {composioShortcut && <Citation ids={composioShortcut.evidence.sourceIds} numbers={numbers} />}
                  </p>
                  {guide.composio.slug && (
                    <a className="link t-small mt-2 inline-flex items-center gap-1 font-semibold" href={composioDocsUrl(guide.composio.slug)} target="_blank" rel="noreferrer">
                      {guide.name} in the Composio docs
                      <ExternalGlyph />
                    </a>
                  )}
                </div>
              </aside>
            )}

            {/* Timeline */}
            <section className="panel p-4 sm:p-6" aria-labelledby="timeline-title">
              <h2 id="timeline-title" className="sr-only">
                How long it takes
              </h2>
              {waiting ? <GuideCaseChart /> : <p className="t-row m-0">No review. Any user can connect as soon as you finish setup.</p>}
            </section>

            {/* Facts row: two columns when the managed-app callout already covers Composio. */}
            <ul className={`t-small m-0 mt-4 grid list-none gap-y-3 p-0 md:gap-x-12 ${managed === null || managed === true ? "md:grid-cols-2" : "md:grid-cols-3"}`}>
              <li className="min-w-0">
                <span className="block font-semibold">Effort</span>
                {effortSentence(counts)}
              </li>
              <li className="min-w-0 md:border-l md:border-line md:pl-6">
                <span className="block font-semibold">Fees</span>
                {feeLine(guide.cost)}
              </li>
              {managed === false && (
                <li className="min-w-0 md:border-l md:border-line md:pl-6">
                  <span className="block font-semibold">Composio app</span>
                  No Composio app. You need your own.
                </li>
              )}
            </ul>

            {shortcuts.length > 0 && (
              <Section id="shortcuts" title="Ways to shorten this">
                <ul className="m-0 grid list-none gap-3 p-0 sm:grid-cols-2">
                  {shortcuts.slice(0, 2).map(({ shortcut, index }) => (
                    <ShortcutCard key={index} item={shortcut} numbers={numbers} wide={shortcuts.length === 1} />
                  ))}
                </ul>
                {shortcuts.length > 2 && (
                  <More count={shortcuts.length - 2} label="Show {n} more">
                    <ul className="m-0 grid list-none gap-3 p-0 sm:grid-cols-2">
                      {shortcuts.slice(2).map(({ shortcut, index }) => (
                        <ShortcutCard key={index} item={shortcut} numbers={numbers} />
                      ))}
                    </ul>
                  </More>
                )}
              </Section>
            )}

            <Section id="checklist" title="Checklist" intro="Check steps off as you go. Your progress stays in this browser and in the link.">
              <Checklist numbers={numbers} />
            </Section>

            <Section id="stuck" title="If you get stuck">
              <div className="panel hairlines overflow-hidden">
                {guide.blockers.map((blocker, index) => (
                  <StuckRow key={index} blocker={blocker} numbers={numbers} />
                ))}
                <SomethingElseRow />
              </div>
            </Section>

            {guide.nuances.length > 0 && (
              <Section id="good-to-know" title="Good to know">
                <ul className="m-0 grid list-none gap-4 p-0">
                  {guide.nuances.slice(0, 2).map((nuance, index) => (
                    <li key={index} className="measure">
                      <ItemText item={nuance} numbers={numbers} />
                    </li>
                  ))}
                </ul>
                {guide.nuances.length > 2 && (
                  <More count={guide.nuances.length - 2} label="Show all">
                    <ul className="m-0 grid list-none gap-4 p-0">
                      {guide.nuances.slice(2).map((nuance, index) => (
                        <li key={index} className="measure">
                          <ItemText item={nuance} numbers={numbers} />
                        </li>
                      ))}
                    </ul>
                  </More>
                )}
              </Section>
            )}

            {guide.scopes.length > 0 && (
              <section id="scopes" className="section scroll-mt-20" aria-label="Scopes">
                <details className="acc">
                  <summary className="flex items-center gap-2">
                    <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" className="chev muted">
                      <path d="M4.5 2.5 8 6l-3.5 3.5" stroke="currentColor" strokeWidth="1.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                    <h2 className="t-h2 m-0">Scopes ({guide.scopes.length})</h2>
                  </summary>
                  <div className="panel mt-4 overflow-x-auto">
                    <table className="w-full table-fixed border-collapse text-left">
                      <colgroup>
                        <col className="w-[240px]" />
                        <col className="w-[180px]" />
                        <col />
                      </colgroup>
                      <thead>
                        <tr className="t-small muted border-b border-line">
                          <th className="px-4 py-2 font-medium">Scope</th>
                          <th className="px-4 py-2 font-medium">Tier</th>
                          <th className="px-4 py-2 font-medium">Note</th>
                        </tr>
                      </thead>
                      <tbody>
                        {guide.scopes.map((scope) => (
                          <tr key={scope.name} className="border-b border-line align-top last:border-0">
                            <td className="px-4 py-2.5">
                              <span className="flex min-w-0 items-center gap-1.5">
                                <code className="mono truncate text-[13px]" title={scope.name}>
                                  {shortScope(scope.name)}
                                </code>
                                {shortScope(scope.name) !== scope.name && <CopyButton label="Copy" copiedLabel="Copied" text={scope.name} variant="text" className="t-small flex-none" />}
                              </span>
                            </td>
                            <td className="t-small px-4 py-2.5">
                              {REVIEW_TIERS.has(scope.tier) ? <span className="mark mark-review">{scope.tier}, triggers review</span> : scope.tier}
                            </td>
                            <td className="t-small muted px-4 py-2.5">{scope.note}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </details>
              </section>
            )}

            <Section id="how-we-know" title="How we know">
              <div className="grid gap-8">
                <div id="tested" className="scroll-mt-20">
                  <h3 className="t-row m-0">Tried in a real browser</h3>
                  {guide.attempt.performed ? (
                    <>
                      <p className="measure m-0 mt-1">{guide.attempt.summary}</p>
                      {guide.attempt.stoppedAt && (
                        <p className="t-small m-0 mt-2">
                          <span className="font-semibold">Stopped at:</span> {guide.attempt.stoppedAt}. The agent never signs in, pays, or solves a
                          CAPTCHA, so this is where you take over.
                        </p>
                      )}
                      {attemptShots.length > 0 && (
                        <ul className="m-0 mt-4 grid list-none gap-4 p-0 sm:grid-cols-2">
                          {attemptShots.map((step, index) => (
                            <li key={index} className="min-w-0">
                              <BrowserFrame
                                src={`/api/attempts/${guide.slug}/${step.screenshot}`}
                                url={step.url ?? /https?:\/\/\S+/.exec(step.action)?.[0] ?? null}
                                alt={step.result}
                              />
                              <p className="t-small m-0 mt-2 font-medium">
                                <ActionText text={step.action} />
                              </p>
                              <p className="t-small muted m-0 [overflow-wrap:anywhere]">{step.result}</p>
                            </li>
                          ))}
                        </ul>
                      )}
                      {guide.attempt.date && <p className="t-small muted m-0 mt-3">Run on {formatDate(guide.attempt.date)} in a headless browser with no account.</p>}
                    </>
                  ) : (
                    <p className="muted measure m-0 mt-1">Nothing was tried in a browser for this guide. It is built from the pages below.</p>
                  )}
                </div>

                <div id="sources" className="scroll-mt-20">
                  <h3 className="t-row m-0">Read on these pages</h3>
                  <ol className="panel hairlines m-0 mt-3 list-none overflow-hidden p-0">
                    {guide.sources.map((source, index) => (
                      <li
                        key={source.id}
                        id={`source-${index + 1}`}
                        className="grid scroll-mt-24 grid-cols-[28px_minmax(0,1fr)] px-4 py-2 target:bg-agent-wash sm:grid-cols-[28px_minmax(0,1fr)_auto] sm:gap-x-4"
                      >
                        <span className="t-small muted tnum">{index + 1}</span>
                        <span className="min-w-0">
                          <a className="link t-small font-medium [overflow-wrap:anywhere]" href={source.url} target="_blank" rel="noreferrer">
                            {source.title}
                          </a>
                          <span className="t-small muted"> {hostOf(source.url)}</span>
                        </span>
                        <span className="t-small muted col-start-2 whitespace-nowrap sm:col-start-3 sm:text-right">
                          {KIND_LABEL[source.kind]}, read {formatDate(source.retrieved)}
                        </span>
                      </li>
                    ))}
                  </ol>
                </div>

                {reasoning.length > 0 && (
                  <div id="reasoning" className="scroll-mt-20">
                    <h3 className="t-row m-0">Our reasoning</h3>
                    <p className="t-small muted m-0 mt-1">Claims no page states outright. We worked them out from the sources.</p>
                    <ul className="panel hairlines m-0 mt-3 list-none overflow-hidden p-0">
                      {reasoning.map((item) => (
                        <li key={item.pointer} className="px-4 py-3">
                          <p className="t-small m-0 font-semibold">{item.title}</p>
                          {item.evidence.note && <p className="t-small muted measure m-0">{item.evidence.note}</p>}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {(guide.openQuestions.length > 0 || uncertain.length > 0) && (
                  <div id="not-confirmed" className="scroll-mt-20">
                    <h3 className="t-row m-0">Not confirmed</h3>
                    <p className="t-small muted m-0 mt-1">What the research could not settle. Check these before you commit to a date.</p>
                    <ul className="panel hairlines m-0 mt-3 list-none overflow-hidden p-0">
                      {guide.openQuestions.map((question) => (
                        <li key={question} className="t-small px-4 py-3">
                          <span className="measure block">{question}</span>
                        </li>
                      ))}
                      {uncertain.map((item) => (
                        <li key={item.pointer} className="t-small px-4 py-3">
                          <span className="font-semibold">{item.title}.</span> <span className="muted">{item.evidence.note ?? item.detail}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </Section>
          </div>

          <aside className="min-w-0 lg:col-span-4" aria-label="Next up">
            <NextUpCard />
          </aside>
        </div>
      </article>
    </GuideProvider>
  );
}
