import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { ChartPanel, Finding } from "@/components/findings/Finding";
import { NoTimelineList } from "@/components/findings/NoTimelineList";
import { CountBars, type CountBar } from "@/components/runway/CountBars";
import { StackBar } from "@/components/runway/StackBar";
import { formatDays, formatMinutes, DIFFICULTY_META, TIER_LABEL } from "@/lib/format";
import { actorHeading, percent, type AppRef } from "@/lib/findings";
import { composioCatalog, getFindings } from "@/lib/guides";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "What we learned",
  description:
    "What the researched OAuth approval paths have in common: how long providers make you wait, how many publish no timeline, what reviewers ask for, and who does the steps.",
};

const FILL = { "same-day": "ink", "two-weeks": "wait", "six-weeks": "wait", longer: "wait", none: "open" } as const;

/** Hover text for a bar: the first few names, then a count of the rest. */
function names(apps: AppRef[], limit = 10): string {
  if (!apps.length) return "None";
  const shown = apps.slice(0, limit).map((app) => app.name);
  return apps.length > limit ? `${shown.join(", ")} and ${apps.length - limit} more` : shown.join(", ");
}

function list(items: string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

function Decision({ title, children }: { title: string; children: ReactNode }) {
  return (
    <li className="px-4 py-3.5 sm:px-5">
      <h3 className="t-row m-0">{title}</h3>
      <p className="t-body measure m-0 mt-1">{children}</p>
    </li>
  );
}

export default function FindingsPage() {
  const f = getFindings();

  if (f.total === 0) {
    return (
      <div className="wrap py-16">
        <h1 className="t-h1 m-0">What we learned</h1>
        <p className="t-verdict muted measure mt-4">There are no guides to count yet. Every number on this page is computed from the guide files when the page loads, so they appear once guides do.</p>
      </div>
    );
  }

  const bucket = (key: string) => f.waits.find((entry) => entry.bucket === key)!.apps;
  const sameDay = bucket("same-day");
  const none = bucket("none");
  const bounded = f.total - sameDay.length - none.length;
  const gatedGroups = f.noTimeline.map((group) => ({ ...group, meaning: DIFFICULTY_META[group.difficulty].meaning }));
  const topKit = f.kit.filter((entry) => entry.apps.length > 0).slice(0, 3);
  const claimsCited = f.evidence.sourced;
  const reasoning = f.evidence.inferred + f.evidence.uncertain;
  const tiers = (Object.keys(TIER_LABEL) as Array<keyof typeof TIER_LABEL>).filter((tier) => f.tiers[tier] > 0);

  const waitBars: CountBar[] = f.waits.map((entry) => ({
    label: entry.label,
    value: entry.apps.length,
    fill: FILL[entry.bucket],
    detail: names(entry.apps),
  }));
  const kitBars: CountBar[] = f.kit.map((entry) => ({ label: entry.label, value: entry.apps.length, fill: "ink", detail: names(entry.apps) }));

  return (
    <div className="wrap pb-6 pt-10">
      <h1 className="t-h1 m-0">What {f.total} approval paths have in common</h1>
      <p className="t-verdict measure m-0 mt-4">
        Composio&apos;s docs list {composioCatalog.byo} toolkits where a developer must bring their own OAuth app, and {composioCatalog.managed} where
        Composio supplies one. The toolkit pages explain how to create an app. They do not say how long approval takes or what blocks it. These are
        the patterns in the {f.total} apps we researched.
      </p>
      <p className="t-small muted measure m-0 mt-3">
        Every number here is counted from the guide files when the page loads: {tiers.map((tier) => `${f.tiers[tier]} ${TIER_LABEL[tier].toLowerCase()}`).join(", ")}.
        The batch guides were researched by agents and are not reviewed line by line.
      </p>

      <div className="mt-10 divide-y divide-line">
        <Finding n={1} title="Setup is never the slow part.">
          <p className="m-0">
            {f.setup.withinHour} of {f.total} apps put the top of the setup estimate at an hour or less: a client ID that you and your test users can
            authorize.
            {f.setup.longer.length > 0 && (
              <>
                {" "}
                The {f.setup.longer.length === 1 ? "one" : f.setup.longer.length} that {f.setup.longer.length === 1 ? "takes" : "take"} longer:{" "}
                {list(f.setup.longer.map((app) => `${app.name} (up to ${formatMinutes({ min: app.maxMinutes, max: app.maxMinutes })})`))}.
              </>
            )}
          </p>
          <p className="muted m-0">Charting setup time was a mistake in the first version of this site, because it hardly varies.</p>
        </Finding>

        <Finding
          n={2}
          title="The wait splits apps into three kinds."
          chart={
            <ChartPanel
              title="Apps by how long the provider keeps you waiting"
              note={
                <>
                  Each app counts once, by the top of its published range. The count is apps, not days.
                  {f.longestPublished && (
                    <>
                      {" "}
                      The longest published top end is{" "}
                      <Link href={`/g/${f.longestPublished.slug}`} className="link">
                        {f.longestPublished.name}
                      </Link>{" "}
                      at {formatDays({ min: f.longestPublished.maxDays, max: f.longestPublished.maxDays }).toLowerCase()}.
                    </>
                  )}
                </>
              }
            >
              <CountBars bars={waitBars} labelWidth={150} />
            </ChartPanel>
          }
        >
          <p className="m-0">
            {sameDay.length} apps put no review between you and your users. {bounded} publish a range. {none.length} publish nothing.
          </p>
          <p className="muted m-0">
            You cannot shorten a provider&apos;s queue. You choose the day you join it, and whether your submission is complete the first time.
          </p>
        </Finding>

        <Finding n={3} title={`${none.length} of ${f.total} apps publish no timeline.`} chart={<NoTimelineList groups={gatedGroups} />}>
          <p className="m-0">
            That means no source we could cite gives a number. It does not mean the review is slow. Plan for it as unknown, and ask the provider.
          </p>
          <p className="muted m-0">Each guide drafts the email that asks, with the provider&apos;s open questions already in it.</p>
        </Finding>

        <Finding
          n={4}
          title="Reviewers ask for the same things."
          chart={
            <ChartPanel
              title="Apps whose requirements include each item"
              note={
                <>
                  Counted by matching the wording of each app&apos;s requirements, so read the counts as a floor. The{" "}
                  <Link href="/plan" className="link">
                    launch plan
                  </Link>{" "}
                  turns this into a Prepare once list.
                </>
              }
            >
              <CountBars bars={kitBars} labelWidth={170} />
            </ChartPanel>
          }
        >
          <p className="m-0">
            {topKit.length > 0 &&
              `${topKit.map((entry, index) => `${index === 0 ? entry.label : entry.label.toLowerCase()} in ${entry.apps.length}`).slice(0, 3).join(", ")}.`}{" "}
            Prepare them once, before the first submission, and every later one starts further along.
          </p>
        </Finding>

        <Finding
          n={5}
          title={actorHeading(f.actors)}
          chart={
            <ChartPanel
              title={`Who does the ${f.actors.total} steps`}
              note={
                f.attempts.performed > 0 ? (
                  <>
                    {f.attempts.performed} guides record a browser attempt, and {f.attempts.atSignIn} of them stopped at a sign-in or account screen.
                    The agent does not sign in, pay or solve a CAPTCHA, so nothing past the front door has been tried.
                  </>
                ) : undefined
              }
            >
              <StackBar
                title="Who does the steps"
                segments={[
                  { label: "Agent can do this", value: f.actors.agent, fill: "agent" },
                  { label: "Agent prepares, you finish", value: f.actors.both, fill: "agent-wash" },
                  { label: "Only you", value: f.actors.human, fill: "ink" },
                ]}
              />
            </ChartPanel>
          }
        >
          <p className="m-0">
            An agent can do {percent(f.actors.agent, f.actors.total)}% of steps alone and prepare {percent(f.actors.both, f.actors.total)}% for you to
            finish. {percent(f.actors.human, f.actors.total)}% only you can do.
          </p>
          <p className="m-0">
            Of {f.evidence.total.toLocaleString("en-US")} claims, {percent(claimsCited, f.evidence.total)}% cite a page we read, {f.evidence.tested} were
            tried in a real browser, and {reasoning} are our reasoning or unconfirmed and are marked that way.
          </p>
        </Finding>
      </div>

      <section className="section" aria-labelledby="decisions">
        <h2 id="decisions" className="t-h2 m-0">
          Product decisions
        </h2>
        <ul className="panel hairlines m-0 mt-4 list-none overflow-hidden p-0">
          <Decision title="A plan, not a library.">
            The first version of this site was a reference to {f.total} providers. A developer does not need to compare providers. They need to know what
            to submit this week, so the launch plan puts the next step first and the wait on a day scale.
          </Decision>
          <Decision title="Managed app first.">
            Composio runs its own OAuth app for {f.managed.all} of the {f.total}, including {f.managed.ofWaiting} of the {f.managed.waiting} where you
            wait or cannot be told how long. A guide says so before it lists a step: your users can connect today on Composio&apos;s app, and you
            register your own when you need your brand, your scopes or higher limits.
          </Decision>
          <Decision title="Unknown is an answer.">
            When no cited source gives a review time, the guide says there is no published timeline and draws an open bar. A guessed range would look
            like data, and people schedule launches from data.
          </Decision>
          <Decision title="Effort is written, the wait is drawn.">
            Hands-on work is counted in steps and who does them. Only the provider&apos;s wait goes on a time axis, because it is the one number you
            cannot shorten.
          </Decision>
          <Decision title="Agents stop at sign-in, payment and CAPTCHA, and the stop becomes your step.">
            The sandbox browser never signs in, pays, accepts terms or solves a CAPTCHA. The page it reached is written down, and the next action is
            marked as yours.
          </Decision>
          <Decision title="Evidence on every claim, markers only where it is not a cited page.">
            {percent(claimsCited, f.evidence.total)}% of claims cite a page, so a label on each would bury the few that matter. Cited claims show a
            source number. Our reasoning, an unconfirmed claim and a browser attempt carry a marker, and the browser marker says exactly what was
            seen.
          </Decision>
        </ul>
      </section>

      <section className="section" aria-labelledby="shipped">
        <h2 id="shipped" className="t-h2 m-0">
          If this shipped inside Composio
        </h2>
        <ul className="panel hairlines m-0 mt-4 list-none overflow-hidden p-0">
          <Decision title="Show the guide where the choice is made.">
            When a developer picks their own OAuth app in an auth config, show the wait and what blocks it next to that choice, with the managed app
            offered first.
          </Decision>
          <Decision title="Fill in what Composio already knows.">
            The redirect URI and the scopes are in the auth config, so the checklist and the submission text can start with them filled in.
          </Decision>
          <Decision title="Count the wait with the developer.">
            Once a submission is marked as sent, count days against the provider&apos;s range and say when to chase.
          </Decision>
          <Decision title="Turn unknown into observed.">
            Ask developers who finish an approval how long it took. Over time that replaces &quot;no published timeline&quot; with ranges people
            actually saw.
          </Decision>
        </ul>
      </section>
    </div>
  );
}
