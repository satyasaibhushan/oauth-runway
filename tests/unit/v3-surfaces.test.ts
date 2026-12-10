import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { appView, planGuideHref, shortWhen } from "../../src/components/plan/plan-view";
import { IDLE, phaseOf, phases, reduceRun, type RunState } from "../../src/components/generate/run-state";
import { knownWait, planKit, planMath } from "../../src/lib/derive";
import { computeFindings } from "../../src/lib/findings";
import { Guide } from "../../src/lib/guide-schema";
import { buildReplay } from "../../src/lib/generate-replay";
import { decodePlan, planRoute, type PlanState } from "../../src/lib/plan-state";
import { listGuides } from "../../src/lib/guides";

const load = (path: string) => Guide.parse(JSON.parse(readFileSync(path, "utf8")));
const library = (slug: string) => load(`data/guides/${slug}.json`);

function view(state: PlanState, guide: Guide, today: string) {
  const app = state.apps.find(({ slug }) => slug === guide.slug)!;
  const active = planRoute(guide, app);
  const math = planMath([guide], { start: state.start, today, submittedDay: () => app.submitted, review: () => app.review, active: () => active });
  return appView({ active, app, wait: math.wait.get(guide.slug)!, dates: math.dates.get(guide.slug), start: state.start, today });
}

test("review status outranks a fully ticked checklist on the plan", () => {
  const confluence = library("confluence");
  const state = decodePlan(new URLSearchParams("a=confluence.1f.0&s=2026-11-01"));
  const row = view(state, confluence, "2026-12-06");
  assert.equal(row.stepsDone, row.stepsTotal, "every active step is checked");
  assert.equal(row.status.kind, "waiting");
  assert.equal(row.status.label, "Waiting · Day 35");
  assert.match(row.action, /publishes no review time\. Ask for a date today\./);
  assert.equal(row.submitFirst, true);
});

test("terminal decisions read as such, whatever the checklist says", () => {
  const gmail = library("gmail");
  const changes = decodePlan(new URLSearchParams([
    ["a", "gmail.3f.1"], ["s", "2026-12-01"],
    ["v", JSON.stringify([{ slug: "gmail", route: "send-only", review: { status: "changes_requested", date: "2026-12-05", note: "Show the send flow" } }])],
  ]));
  const rejected = view(changes, gmail, "2026-12-06");
  assert.equal(rejected.status.label, "Changes requested");
  assert.equal(rejected.status.tone, "wall");
  assert.match(rejected.action, /asked for changes: "Show the send flow"/);

  const approved = decodePlan(new URLSearchParams([
    ["a", "gmail.3f.1"], ["s", "2026-12-01"],
    ["v", JSON.stringify([{ slug: "gmail", route: "send-only", review: { status: "approved", date: "2026-12-04" } }])],
  ]));
  const done = view(approved, gmail, "2026-12-06");
  assert.equal(done.status.label, "Approved");
  assert.equal(done.shipToday, "approved");
  assert.equal(done.submitFirst, false);
});

test("an unsubmitted app is ready to start, and a no-review app ships today", () => {
  const github = library("github");
  const fresh = decodePlan(new URLSearchParams("a=github"));
  const row = view(fresh, github, "2026-12-06");
  assert.equal(row.status.label, "Ready to start");
  assert.match(row.action, /^Next: /);
  if (knownWait(planRoute(github)).kind === "same-day") assert.equal(row.shipToday, "no-review");
});

test("managed eligibility decides the bridge, route by route", () => {
  const drive = library("google-drive");
  const state = decodePlan(new URLSearchParams("a=google-drive"));
  const row = view(state, drive, "2026-12-06");
  const active = planRoute(drive, state.apps[0]);
  const eligible = drive.composio.managedOAuth === true && (!active.route || active.route.managedEligible === true);
  assert.equal(row.shipToday === "bridge", eligible && row.submitFirst);
});

test("every guide link on the plan carries the displayed progress and the demo date", () => {
  const state = decodePlan(new URLSearchParams([
    ["a", "google-drive.8.0,gmail,hubspot"], ["k", "1"], ["s", "2026-12-02"],
    ["v", JSON.stringify([{ slug: "gmail", route: "send-only" }])],
  ]));
  const drive = new URL(planGuideHref(state, "google-drive", "2026-12-06"), "https://x.test");
  assert.equal(drive.pathname, "/g/google-drive");
  assert.equal(drive.searchParams.get("p"), "8.0");
  assert.equal(drive.searchParams.get("k"), "1");
  assert.equal(drive.searchParams.get("s"), "2026-12-02");
  assert.equal(drive.searchParams.get("demoDate"), "2026-12-06");
  const gmail = new URL(planGuideHref(state, "gmail", null), "https://x.test");
  assert.equal(gmail.searchParams.get("k"), "1");
  assert.equal(gmail.searchParams.get("s"), "2026-12-02");
  assert.deepEqual(JSON.parse(gmail.searchParams.get("v")!), [{ slug: "gmail", route: "send-only" }]);
  assert.equal(gmail.searchParams.has("demoDate"), false);
});

test("prepare once follows active routes, so optional HubSpot certification stays out", () => {
  const hubspot = library("hubspot");
  const lines = planKit([planRoute(hubspot)]);
  assert.ok(lines.every((line) => !/video|security/i.test(line.kind)), "certification's video and security asks are not default prep");
  assert.equal(shortWhen("always"), null);
  assert.equal(shortWhen("Marketplace listing."), "Marketplace listing");
  assert.ok((shortWhen("x".repeat(90)) ?? "").length <= 64);
});

test("pipeline step ids map to exactly four phases", () => {
  assert.equal(phaseOf("resolve"), "identify");
  assert.equal(phaseOf("research"), "read");
  assert.equal(phaseOf("attempt"), "probe");
  assert.equal(phaseOf("probe"), "probe");
  assert.equal(phaseOf("synthesis"), "build");
  assert.equal(phaseOf("save"), "build");
  assert.equal(phaseOf("something-new"), "read");
});

test("a replay reports phases without timings, a live run measures them", () => {
  const guide = load("data/generated/pandadoc.json");
  const script = buildReplay(guide);
  let replay: RunState = reduceRun(IDLE, { kind: "start", query: script.query, force: false, scale: 4, replay: true, at: 0 });
  for (const { at, event } of script.events) replay = reduceRun(replay, { kind: "event", event, at: at * 1000 });
  const done = phases(replay);
  assert.deepEqual(done.map((phase) => phase.state), ["done", "done", "done", "done"]);
  assert.ok(done.every((phase) => phase.seconds === null), "a replay recorded no timings");

  let live: RunState = reduceRun(IDLE, { kind: "start", query: "x", force: false, scale: 1, at: 0 });
  live = reduceRun(live, { kind: "event", event: { type: "step", id: "resolve", label: "Identify the app", status: "running" }, at: 0 });
  live = reduceRun(live, { kind: "event", event: { type: "step", id: "research", label: "Research", status: "running" }, at: 4000 });
  const running = phases(live);
  assert.equal(running[0].state, "done");
  assert.equal(running[0].seconds, 4);
  assert.equal(running[1].state, "running");
  assert.equal(running[2].state, "pending");
});

test("findings count AI policies, partial stages and gated starts from the same projection", () => {
  const guides = listGuides().map(({ guide }) => guide);
  const findings = computeFindings(guides);
  const status = (slug: string) => findings.aiPolicy.find((group) => group.apps.some((app) => app.slug === slug))?.status;
  assert.equal(status("spotify"), "prohibited");
  assert.equal(status("gmail"), "restricted");
  assert.equal(status("jira"), "check-terms");
  assert.equal(findings.aiPolicy.reduce((sum, group) => sum + group.apps.length, 0), guides.filter((guide) => guide.aiPolicy).length);
  assert.equal(findings.partialApps.length, findings.timing.partial);
  assert.equal(findings.setup.gated.length, findings.setup.conditional + findings.setup.unbounded);
  assert.equal(findings.setup.immediate + findings.setup.conditional + findings.setup.unbounded, findings.total);
});
