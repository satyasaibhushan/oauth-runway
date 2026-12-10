import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { appView, planGuideHref, shortWhen } from "../../src/components/plan/plan-view";
import { IDLE, phaseOf, phases, reduceRun, type RunState } from "../../src/components/generate/run-state";
import { GATE_LABEL, cutoverChecks, knownWait, managedSetup, planKit, planMath, remainingCutover, resolveRoute, reviewSteps } from "../../src/lib/derive";
import { computeFindings } from "../../src/lib/findings";
import { Guide } from "../../src/lib/guide-schema";
import { buildReplay } from "../../src/lib/generate-replay";
import { decodePlan, emptyApp, encodeGuide, decodeGuide, planRoute, reducePlan, stepChecked, type PlanState } from "../../src/lib/plan-state";
import { toHomeApp } from "../../src/lib/home";
import { guideToMarkdown } from "../../src/lib/markdown";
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
  assert.equal(done.status.label, "Go-live cutover");
  assert.equal(done.shipToday, null);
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

test("managed setup checks scopes before promising a bridge and keeps custom review visible", () => {
  const drive = library("google-drive");
  const today = "2026-12-06";
  const state = decodePlan(new URLSearchParams("a=google-drive"));
  const active = planRoute(drive, state.apps[0]);
  assert.equal(view(state, drive, today).shipToday, null);

  const submitted = reducePlan(state, active, { type: "recordSubmission", date: today }, today);
  const managed = reducePlan(submitted, active, { type: "selectAuth", auth: "managed" }, today);
  const row = view(managed, drive, today);
  assert.equal(row.shipToday, null);
  assert.equal(row.status.label, "Waiting · Day 0");
  assert.ok(row.action.startsWith(managedSetup(active).action));
  assert.equal(row.submitFirst, true);

  drive.composio.managedScopes = active.route!.scopes;
  assert.equal(view(managed, drive, today).shipToday, "managed");
  assert.equal(view(state, drive, today).shipToday, "bridge");
});

test("Gmail and Drive go live after initial clearance and the production checks", () => {
  const today = "2026-12-10";
  for (const slug of ["gmail", "google-drive"]) {
    const guide = library(slug);
    const active = resolveRoute(guide, "restricted-server");
    const { cutover, renewal } = reviewSteps(active);
    assert.equal(cutover.length, 1, slug);
    assert.equal(renewal.length, 1, slug);
    assert.equal(renewal[0].step.id, "recertify");
    const apply = (state: PlanState, action: Parameters<typeof reducePlan>[2]) => reducePlan(state, active, action, today);
    let state = apply({ start: null, kit: 0, apps: [] }, { type: "recordSubmission", date: "2026-12-01" });
    state = apply(state, { type: "markApproved", date: "2026-12-07" });
    assert.equal(view(state, guide, today).shipToday, null);
    assert.match(view(state, guide, today).action, new RegExp(cutover[0].step.title));
    state = apply(state, { type: "toggleStep", index: cutover[0].index, checked: true });
    for (const { id } of cutoverChecks(active).filter(({ id }) => id !== "connect")) {
      state = apply(state, { type: "toggleCutover", id, checked: true });
    }
    assert.equal(view(state, guide, today).shipToday, null);
    state = apply(state, { type: "toggleCutover", id: "connect", checked: true });
    const restored = decodeGuide(encodeGuide(state, slug), slug);
    const app = restored.apps[0];
    assert.deepEqual(remainingCutover(active, (index) => stepChecked(app.done, index), app.cutoverDone), []);
    assert.equal(view(restored, guide, today).status.label, "Live");
    assert.equal(view(restored, guide, today).shipToday, "approved");
    assert.equal(stepChecked(app.done, renewal[0].index), false);
  }
});

test("Spotify's shipping verdict keeps the allowlist and model-use conditions", () => {
  const spotify = library("spotify");
  const row = view(decodePlan(new URLSearchParams("a=spotify")), spotify, "2026-12-06");
  assert.equal(row.shipToday, "no-review");
  assert.match(row.shipCondition ?? "", /Only allowlisted test users/);
  assert.match(row.shipCondition ?? "", /Keep Spotify content out of AI models/);
});

test("default gates agree across the directory and findings, and every flagship route exports its own gate", () => {
  const today = "2026-12-06";
  for (const slug of ["gmail", "google-drive", "slack", "github", "hubspot", "neon", "spotify"]) {
    const guide = library(slug);
    const defaultGate = resolveRoute(guide).difficulty;
    assert.equal(toHomeApp(guide).difficulty, defaultGate);
    assert.equal(computeFindings([guide]).gates[defaultGate], 1);
    for (const route of guide.routes ?? []) {
      const active = resolveRoute(guide, route.id);
      const state = { start: null, kit: 0, apps: [{ ...emptyApp(slug), route: route.id }] };
      assert.equal(view(state, guide, today).difficulty, active.difficulty);
      assert.ok(guideToMarkdown(guide, undefined, route.id).includes(`**Difficulty:** ${GATE_LABEL[active.difficulty]}.`));
    }
  }
  const gmail = library("gmail");
  const send = guideToMarkdown(gmail, undefined, "send-only");
  assert.match(send, /\*\*Cost:\*\* \$0/);
  assert.doesNotMatch(send.split("## Who does what")[1].split("\n## ")[0], /CASA|lab fee|reassessment/i);
  assert.doesNotMatch(send, /Arrange reassessment before the current Letter of Validation expires/);
  assert.match(guideToMarkdown(gmail, undefined, "restricted-server"), /Coordinate the assigned assessment/);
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
