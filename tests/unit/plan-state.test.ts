import assert from "node:assert/strict";
import { test } from "node:test";
import {
  decodeApp,
  decodeGuide,
  decodePlan,
  encodeApp,
  encodeGuide,
  encodePlan,
  encodeProgress,
  emptyApp,
  guideView,
  hasPlanParams,
  mergeGuide,
  parseStored,
  reconcile,
  samePlan,
  setApproved,
  setSubmitDate,
  todayFrom,
  updateApp,
  withStateParams,
  type PlanState,
} from "../../src/lib/plan-state";

const plan: PlanState = {
  start: "2026-12-06",
  kit: 5,
  apps: [
    { ...emptyApp("gmail"), done: 0x1f, submitted: 2, review: { status: "waiting", date: "2026-12-08" } },
    { ...emptyApp("slack"), done: 3 },
    emptyApp("hubspot"),
  ],
};

test("app entries encode as slug[.doneHex[.submittedDay]]", () => {
  assert.equal(encodeApp({ slug: "gmail", done: 0x1f, submitted: 2 }), "gmail.1f.2");
  assert.equal(encodeApp({ slug: "slack", done: 3, submitted: null }), "slack.3");
  assert.equal(encodeApp({ slug: "hubspot", done: 0, submitted: null }), "hubspot");
  assert.equal(encodeApp({ slug: "brex", done: 0, submitted: 0 }), "brex.0.0");
  assert.equal(encodeProgress({ done: 0x1f, submitted: 2 }), "1f.2");
  assert.equal(encodeProgress({ done: 0, submitted: null }), "");
});

test("the plan round-trips through the URL in the documented format", () => {
  const params = encodePlan(plan);
  assert.equal(withStateParams(new URLSearchParams(), params, "plan"), "a=gmail.1f.2,slack.3,hubspot&k=5&s=2026-12-06");
  assert.deepEqual(decodePlan(new URLSearchParams("a=gmail.1f.2,slack.3,hubspot&k=5&s=2026-12-06")), plan);
});

test("bad entries are dropped, duplicates keep the first, and bad k or s fall back", () => {
  const decoded = decodePlan(new URLSearchParams("a=gmail.zz,slack.3,slack.7,Bad Slug,hub.1.2.3,,ok.A&k=abc&s=2026-02-31"));
  assert.deepEqual(decoded, { start: null, kit: 0, apps: [{ ...emptyApp("slack"), done: 3 }, { ...emptyApp("hub"), done: 1 }, { ...emptyApp("ok"), done: 10 }] });
  assert.deepEqual(decodeApp("x.1.-2"), { slug: "x", done: 1, submitted: null });
});

test("guide links carry one app's progress plus kit and start", () => {
  assert.equal(encodeGuide(plan, "gmail").toString(), "p=1f.2&k=5&s=2026-12-06");
  assert.equal(encodeGuide(plan, "hubspot").toString(), "k=5&s=2026-12-06");
  assert.deepEqual(decodeGuide(new URLSearchParams("p=1f.2&k=5&s=2026-12-06"), "gmail"), {
    start: "2026-12-06",
    kit: 5,
    apps: [plan.apps[0]],
  });
  assert.deepEqual(decodeGuide(new URLSearchParams("p=zz"), "gmail").apps, []);
  assert.equal(guideView(plan, "gmail"), "p=1f.2&k=5&s=2026-12-06");
});

test("hasPlanParams looks at the mode's own keys", () => {
  assert.ok(hasPlanParams(new URLSearchParams("a=gmail"), "plan"));
  assert.ok(!hasPlanParams(new URLSearchParams("a=gmail"), "guide"));
  assert.ok(hasPlanParams(new URLSearchParams("p=1"), "guide"));
  assert.ok(!hasPlanParams(new URLSearchParams("demoDate=2026-12-18"), "guide"));
});

test("rule 4: progress past the step count is reset and reported", () => {
  const { state, reset } = reconcile(plan, { gmail: 4, slack: 7 });
  assert.deepEqual(reset, ["gmail"]);
  assert.deepEqual(state.apps[0], emptyApp("gmail"));
  assert.deepEqual(state.apps[1], plan.apps[1]);
  // Exactly 2^steps - 1 is valid: every step checked.
  assert.deepEqual(reconcile(plan, { gmail: 5 }).reset, []);
  assert.equal(reconcile(plan, {}).state, plan);
});

test("rule 5: demoDate overrides the clock, a bad one is ignored", () => {
  assert.equal(todayFrom(new URLSearchParams("demoDate=2026-12-18")), "2026-12-18");
  const now = new Date(2026, 11, 6, 12);
  assert.equal(todayFrom(new URLSearchParams("demoDate=nope"), now), "2026-12-06");
});

test("writing state keeps unrelated params such as demoDate", () => {
  const current = new URLSearchParams("demoDate=2026-12-18&p=1&k=2");
  assert.equal(withStateParams(current, encodeGuide(plan, "slack"), "guide"), "demoDate=2026-12-18&p=3&k=5&s=2026-12-06");
  assert.equal(withStateParams(current, new URLSearchParams(), "guide"), "demoDate=2026-12-18");
});

test("merging a shared guide link replaces that app only, and adds it when missing", () => {
  const shared = decodeGuide(new URLSearchParams("p=7&k=1&s=2026-12-01"), "slack");
  const merged = mergeGuide(plan, shared, "slack");
  assert.deepEqual(merged.apps.map((app) => encodeApp(app)), ["gmail.1f.7", "slack.7", "hubspot"]);
  assert.equal(merged.kit, 5);
  assert.equal(merged.start, "2026-12-01");
  assert.deepEqual(mergeGuide({ start: null, kit: 0, apps: [] }, shared, "slack").apps, [{ ...emptyApp("slack"), done: 7 }]);
});

test("updateApp adds the app on first change", () => {
  const next = updateApp({ start: null, kit: 0, apps: [] }, "zoom", (app) => ({ ...app, done: app.done | 1 }));
  assert.deepEqual(next.apps, [{ ...emptyApp("zoom"), done: 1 }]);
  assert.ok(samePlan(plan, decodePlan(encodePlan(plan))));
});

test("stored plans are validated, junk becomes null", () => {
  assert.deepEqual(parseStored(JSON.stringify(plan)), plan);
  assert.equal(parseStored("{"), null);
  assert.equal(parseStored(null), null);
  assert.deepEqual(parseStored(JSON.stringify({ start: "x", kit: "3", apps: [{ slug: "BAD", done: 1 }, { slug: "ok", done: 2, submitted: -1 }] })), {
    start: null,
    kit: 0,
    apps: [{ ...emptyApp("ok"), done: 2 }],
  });
});

test("a submit date before the plan start moves the start and shifts other apps", () => {
  const moved = setSubmitDate(plan, "slack", "2026-12-01");
  assert.equal(moved.start, "2026-12-01");
  assert.deepEqual(moved.apps.map((app) => app.submitted), [7, 0, null]);
  const later = setSubmitDate(plan, "hubspot", "2026-12-10");
  assert.equal(later.start, "2026-12-06");
  assert.equal(later.apps[2].submitted, 4);
  assert.deepEqual(setSubmitDate({ start: null, kit: 0, apps: [] }, "zoom", "2026-12-18"), { start: "2026-12-18", kit: 0, apps: [{ ...emptyApp("zoom"), submitted: 0, review: { status: "waiting", date: "2026-12-18" } }] });
  assert.equal(setSubmitDate(plan, "gmail", "bad"), plan);
});

test("approval is a fourth segment, needs a submit day, and old links decode unchanged", () => {
  assert.equal(encodeApp({ slug: "gmail", done: 0x1f, submitted: 2, approved: true }), "gmail.1f.2.a");
  assert.equal(encodeProgress({ done: 0x1f, submitted: 2, approved: true }), "1f.2.a");
  assert.deepEqual(decodeApp("gmail.1f.2.a"), { slug: "gmail", done: 0x1f, submitted: 2, approved: true });
  // Links made before approval existed.
  assert.deepEqual(decodeApp("gmail.1f.2"), { slug: "gmail", done: 0x1f, submitted: 2 });
  assert.deepEqual(decodeApp("gmail.1f.2.x"), { slug: "gmail", done: 0x1f, submitted: 2 });
  assert.equal(decodeApp("gmail.1f.2.a.b"), null);
  // Approved without a submit day is not a state the page can reach.
  assert.deepEqual(decodeApp("gmail.1f..a"), { slug: "gmail", done: 0x1f, submitted: null });
  assert.deepEqual(decodeGuide(new URLSearchParams("p=1f.2.a&s=2026-12-06"), "gmail").apps, [{ ...plan.apps[0], approved: true, review: { status: "approved", date: null } }]);
  assert.equal(encodeGuide({ start: "2026-12-06", kit: 0, apps: [{ ...emptyApp("gmail"), done: 1, submitted: 0, review: { status: "approved", date: null } }] }, "gmail").get("p"), "1.0.a");

  const submitted = setApproved(plan, "gmail", true);
  assert.equal(submitted.apps[0].approved, true);
  assert.equal(setApproved(submitted, "gmail", false).apps[0].approved, undefined);
  // Slack has no submit day, so it cannot be marked approved.
  assert.deepEqual(setApproved(plan, "slack", true).apps[1], plan.apps[1]);
  assert.deepEqual(parseStored(JSON.stringify(submitted))!.apps[0], { ...plan.apps[0], approved: true, review: { status: "approved", date: null } });
});
