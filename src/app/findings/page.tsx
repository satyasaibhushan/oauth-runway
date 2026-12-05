import type { Metadata } from "next";
import Link from "next/link";
import type { CSSProperties } from "react";
import { EvidenceGlyph } from "@/components/icons";
import type { Tally } from "@/lib/findings";
import { DIFFICULTIES, DIFFICULTY_META, EVIDENCE_META } from "@/lib/format";
import { composioCatalog, getFindings } from "@/lib/guides";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Findings",
  description: "What the guides say in aggregate: how many providers need a review, how long it takes, and what blocks a launch most often.",
};

const percent = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : 0);
const days = (value: number | null) => (value === null ? "n/a" : `${Math.round(value)} ${Math.round(value) === 1 ? "day" : "days"}`);

function TallyList({ rows, total, empty }: { rows: Tally[]; total: number; empty: string }) {
  if (!rows.length) return <p className="small muted m-0">{empty}</p>;
  const top = rows[0].count;
  return (
    <ol className="m-0 list-none space-y-3.5 p-0">
      {rows.slice(0, 8).map((row) => (
        <li key={row.label} className="tally">
          <span>{row.label}</span>
          <span className="small muted tabular-nums">
            {row.count} of {total}
          </span>
          <span className="bar">
            <span style={{ width: `${((row.count / top) * 100).toFixed(1)}%` }} />
          </span>
        </li>
      ))}
    </ol>
  );
}

const EVIDENCE_COLOR = { tested: "var(--d-instant)", sourced: "var(--d-self)", inferred: "var(--line-strong)", uncertain: "var(--d-reviewed)" } as const;

export default function FindingsPage() {
  const f = getFindings();
  const catalogTotal = composioCatalog.managed + composioCatalog.byo;
  const steps = f.actors.agent + f.actors.human + f.actors.both;
  const gated = f.difficulty.reviewed + f.difficulty.audited + f.difficulty["partner-gated"];

  if (f.total === 0) {
    return (
      <div className="wrap py-16">
        <h1 className="h-page m-0">Findings</h1>
        <p className="lead muted mt-4">There are no guides to count yet. The numbers on this page are computed from the library, so they appear once guides do.</p>
      </div>
    );
  }

  return (
    <div className="wrap pb-6 pt-9">
      <h1 className="h-page m-0">What {f.total} providers taught us</h1>
      <p className="lead m-0 mt-4">
        Composio&apos;s docs list {composioCatalog.byo} toolkits where developers must bring their own OAuth app, against {composioCatalog.managed}{" "}
        where Composio supplies one. The toolkit pages explain how to create an app. They do not say how long approval takes or what blocks it.
      </p>
      <p className="small muted m-0 mt-3 max-w-[68ch]">
        Every number below is computed from the guides in the library when this page loads. {f.reviewedByHand} of {f.total} guides were reviewed by a
        person; the rest are agent-generated and say so.
      </p>

      <div className="mt-9 grid gap-x-10 gap-y-8 border-y border-line py-8 sm:grid-cols-2 lg:grid-cols-4">
        <div className="stat">
          <div className="figure">{percent(f.difficulty.instant + f.difficulty["self-serve"], f.total)}%</div>
          <p className="m-0 mt-2 font-semibold">reach any user with no review</p>
          <p className="small muted m-0 mt-1">Instant or self-serve: forms at most, no one has to approve the app.</p>
        </div>
        <div className="stat">
          <div className="figure">{days(f.wait.median)}</div>
          <p className="m-0 mt-2 font-semibold">median wait when a review applies</p>
          <p className="small muted m-0 mt-1">
            Midpoint of each stated range, across {f.wait.sample} reviewed, audited and partner-gated guides.
          </p>
        </div>
        <div className="stat">
          <div className="figure">{days(f.wait.p75)}</div>
          <p className="m-0 mt-2 font-semibold">75th percentile of that wait</p>
          <p className="small muted m-0 mt-1">
            {f.wait.longest ? (
              <>
                The longest is{" "}
                <Link className="link" href={`/g/${f.wait.longest.slug}`}>
                  {f.wait.longest.name}
                </Link>{" "}
                at about {days(f.wait.longest.days)}.
              </>
            ) : (
              "No guide states a bounded wait yet."
            )}
          </p>
        </div>
        <div className="stat">
          <div className="figure">
            {f.wait.unbounded} of {gated}
          </div>
          <p className="m-0 mt-2 font-semibold">gated providers state no timeline</p>
          <p className="small muted m-0 mt-1">No published review time or partner SLA. These are left out of the median instead of guessed.</p>
        </div>
      </div>

      <section className="mt-10" aria-labelledby="distribution">
        <h2 id="distribution" className="h-section m-0">
          Difficulty across {f.total} providers
        </h2>
        <div className="stack-bar mt-4" role="img" aria-label={DIFFICULTIES.map((level) => `${DIFFICULTY_META[level].label} ${f.difficulty[level]}`).join(", ")}>
          {DIFFICULTIES.filter((level) => f.difficulty[level] > 0).map((level) => (
            <span key={level} style={{ "--seg": DIFFICULTY_META[level].color, flex: f.difficulty[level] } as CSSProperties} />
          ))}
        </div>
        <ul className="m-0 mt-4 grid list-none gap-x-8 gap-y-4 p-0 sm:grid-cols-2 lg:grid-cols-5">
          {DIFFICULTIES.map((level) => (
            <li key={level}>
              <div className="dtag">
                <span className="dot" style={{ background: DIFFICULTY_META[level].color }} />
                {DIFFICULTY_META[level].label}
              </div>
              <div className="figure mt-1.5 text-[1.75rem]">
                {f.difficulty[level]} <span className="muted text-[1rem] font-medium [font-stretch:100%]">{percent(f.difficulty[level], f.total)}%</span>
              </div>
              <p className="small muted m-0 mt-1">{DIFFICULTY_META[level].meaning}</p>
            </li>
          ))}
        </ul>
      </section>

      <div className="mt-12 grid gap-5 lg:grid-cols-2">
        <section className="panel box" aria-labelledby="requirements">
          <h2 id="requirements" className="h-section m-0">
            Most common requirements
          </h2>
          <p className="small muted m-0 mb-5 mt-1">Guides that list each one. Labels are grouped by theme, so one guide counts once per theme.</p>
          <TallyList rows={f.requirements} total={f.total} empty="No requirements recorded yet." />
        </section>
        <section className="panel box" aria-labelledby="blockers">
          <h2 id="blockers" className="h-section m-0">
            Most common blockers
          </h2>
          <p className="small muted m-0 mb-5 mt-1">What stops a launch after the client ID already works.</p>
          <TallyList rows={f.blockers} total={f.total} empty="No blockers recorded yet." />
        </section>
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-3">
        <section className="panel box" aria-labelledby="split">
          <h2 id="split" className="h-box m-0">
            Who supplies the OAuth app
          </h2>
          <div className="stack-bar mt-4" role="img" aria-label={`In this library: ${f.composio.managed} Composio-managed, ${f.composio.byo} bring your own`}>
            <span style={{ "--seg": "var(--ink)", flex: f.composio.managed } as CSSProperties} />
            <span style={{ "--seg": "var(--signal)", flex: f.composio.byo } as CSSProperties} />
            {f.composio.absent > 0 && <span style={{ "--seg": "var(--line-strong)", flex: f.composio.absent } as CSSProperties} />}
          </div>
          <p className="small m-0 mt-3">
            <strong>In this library:</strong> {f.composio.managed} Composio-managed, {f.composio.byo} bring your own
            {f.composio.absent > 0 ? `, ${f.composio.absent} not in the catalog` : ""}.
          </p>
          <div className="stack-bar mt-5" role="img" aria-label={`In Composio's catalog: ${composioCatalog.managed} managed, ${composioCatalog.byo} bring your own`}>
            <span style={{ "--seg": "var(--ink)", flex: composioCatalog.managed } as CSSProperties} />
            <span style={{ "--seg": "var(--signal)", flex: composioCatalog.byo } as CSSProperties} />
          </div>
          <p className="small m-0 mt-3">
            <strong>In Composio&apos;s docs:</strong> {composioCatalog.managed} managed, {composioCatalog.byo} bring your own. That is{" "}
            {percent(composioCatalog.byo, catalogTotal)}% of OAuth toolkits where the developer runs this process alone.
          </p>
        </section>

        <section className="panel box" aria-labelledby="evidence">
          <h2 id="evidence" className="h-box m-0">
            Evidence behind {f.evidenceTotal} claims
          </h2>
          <div className="stack-bar mt-4" role="img" aria-label="Share of claims by evidence status">
            {(Object.keys(EVIDENCE_META) as Array<keyof typeof EVIDENCE_META>)
              .filter((status) => f.evidence[status] > 0)
              .map((status) => (
                <span key={status} style={{ "--seg": EVIDENCE_COLOR[status], flex: f.evidence[status] } as CSSProperties} />
              ))}
          </div>
          <ul className="m-0 mt-3 list-none space-y-2 p-0">
            {(Object.keys(EVIDENCE_META) as Array<keyof typeof EVIDENCE_META>).map((status) => (
              <li key={status} className={`small ev-${status} grid grid-cols-[16px_minmax(0,1fr)_auto] items-baseline gap-x-2`}>
                <EvidenceGlyph status={status} className="ev-glyph translate-y-[2px]" />
                <span>
                  <strong>{EVIDENCE_META[status].label}.</strong> <span className="muted">{EVIDENCE_META[status].meaning}</span>
                </span>
                <span className="tabular-nums">{percent(f.evidence[status], f.evidenceTotal)}%</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="panel box" aria-labelledby="actors">
          <h2 id="actors" className="h-box m-0">
            Who does the {steps} steps
          </h2>
          <div className="stack-bar mt-4" role="img" aria-label={`${f.actors.agent} agent steps, ${f.actors.both} shared, ${f.actors.human} human`}>
            <span style={{ "--seg": "var(--ink)", flex: f.actors.agent } as CSSProperties} />
            <span style={{ "--seg": "var(--line-strong)", flex: f.actors.both } as CSSProperties} />
            <span style={{ "--seg": "var(--signal)", flex: f.actors.human } as CSSProperties} />
          </div>
          <ul className="small m-0 mt-3 list-none space-y-2 p-0">
            <li className="flex justify-between gap-3">
              <span>
                <span className="actor actor-agent mr-2">Agent</span>does it alone
              </span>
              <span className="tabular-nums">{percent(f.actors.agent, steps)}%</span>
            </li>
            <li className="flex justify-between gap-3">
              <span>
                <span className="actor actor-agent mr-1">Agent</span>
                <span className="actor actor-you mr-2">You</span>agent prepares, you submit
              </span>
              <span className="tabular-nums">{percent(f.actors.both, steps)}%</span>
            </li>
            <li className="flex justify-between gap-3">
              <span>
                <span className="actor actor-you mr-2">You</span>only a person can
              </span>
              <span className="tabular-nums">{percent(f.actors.human, steps)}%</span>
            </li>
          </ul>
          {f.attempts.performed > 0 && (
            <p className="small muted m-0 mt-4 border-t border-line pt-3">
              The agent tried the real sign-up flow for {f.attempts.performed} {f.attempts.performed === 1 ? "provider" : "providers"}. It does not sign
              in, pay or pass identity checks, so each run ends where a person has to take over.
            </p>
          )}
        </section>
      </div>

      <div className="mt-12 grid gap-x-12 gap-y-10 lg:grid-cols-2">
        <section aria-labelledby="decisions">
          <h2 id="decisions" className="h-section m-0 mb-2">
            Product decisions
          </h2>
          <ul className="prose-list">
            <li>
              <strong>Two clocks, not one difficulty score.</strong> Dev-ready time misleads on its own: nearly every provider looks easy for the first
              fifteen minutes.
            </li>
            <li>
              <strong>Sort by what blocks launch, not A to Z.</strong> The library opens ordered by time to production.
            </li>
            <li>
              <strong>Evidence on every claim.</strong> A guide that hides uncertainty loses trust after one wrong date, so uncertain claims say so.
            </li>
            <li>
              <strong>The agent stops at sign-in and payment.</strong> The handoff to the developer is part of the guide, not a failure of it.
            </li>
          </ul>
        </section>
        <section aria-labelledby="shipped">
          <h2 id="shipped" className="h-section m-0 mb-2">
            If this shipped inside Composio
          </h2>
          <ul className="prose-list">
            <li>
              <strong>Show the guide where the decision happens.</strong> Inline, when a developer picks &quot;use your own OAuth app&quot; in an auth
              config.
            </li>
            <li>
              <strong>Pre-fill what Composio already knows.</strong> The redirect URI and the scopes come straight from the auth config.
            </li>
            <li>
              <strong>Track the approval.</strong> Follow review status and remind the developer before test-mode tokens expire.
            </li>
          </ul>
        </section>
      </div>
    </div>
  );
}
