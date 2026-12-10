import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_REDIRECT_URI, configForGuide, parseConfig, validateConfig, validRedirectUri } from "../../src/lib/config-state";
import { knownWait, planMath, planSentenceOne, rejectionTrap, resolveRoute } from "../../src/lib/derive";
import {
  decodeGuide, decodePlan, emptyApp, encodeGuide, encodePlan, mergeGuide, parseStored, planAuth, planRoute,
  reconcile, reducePlan, requirementReadiness, samePlan, shareExtensionFits, stackApps, stepChecked, submittedDate, type PlanApp, type PlanState,
} from "../../src/lib/plan-state";
import { estimate, routedGuide, savedGuide } from "./v3-guide-fixture";

const today = "2026-12-06";
const initial = { start: null, kit: 0, apps: [] };

test("v3 URL round trip keeps positions, date zero, mode and terminal decisions", () => {
  const app: PlanApp = {
    ...emptyApp("gmail"), route: "send-only", auth: "custom", done: 0x80000000, submitted: 0,
    review: { status: "approved", date: today, note: "Approved ✅" }, readyRequirements: [7, 1, 7], acceptedRequirements: [7],
  };
  const state = { start: today, kit: 0xff, apps: [app] };
  const plan = encodePlan(state);
  assert.equal(plan.get("a"), "gmail.80000000.0.a");
  assert.equal(plan.get("v"), JSON.stringify([{
    slug: "gmail", route: "send-only", auth: "custom",
    review: { status: "approved", date: today, note: "Approved ✅" }, readyRequirements: [1, 7], acceptedRequirements: [7],
  }]));
  assert.ok(samePlan(state, decodePlan(plan)));
  assert.equal(stepChecked(decodePlan(plan).apps[0].done, 31), true);
  assert.equal(stepChecked(decodePlan(plan).apps[0].done, 32), false);
  assert.ok(samePlan(state, decodeGuide(encodeGuide(state, "gmail"), "gmail")));
  const v2 = decodeGuide(new URLSearchParams("p=1f.0.a&s=2026-12-02"), "gmail");
  assert.deepEqual(v2.apps[0].review, { status: "approved", date: null });
  assert.equal(submittedDate(v2.start, v2.apps[0]), "2026-12-02");
});

test("each extension field and app recovers independently", () => {
  const params = new URLSearchParams("a=gmail.3.0.a,slack.8.10000&k=7&s=2026-12-02");
  params.set("v", JSON.stringify([
    null, { slug: "other", route: "gone" },
    { slug: "gmail", route: "BAD", auth: "managed", readyRequirements: [2, -1, 2, 1.5, 0],
      review: { status: "changes_requested", date: "2026-12-01" }, done: 999 },
    { slug: "slack", route: "internal", auth: 42,
      review: { status: "approved", date: null, note: "line\nbreak" } },
  ]));
  const result = decodePlan(params);
  assert.equal(result.apps.length, 2);
  assert.equal(result.apps[0].done, 3);
  assert.equal(result.apps[0].route, undefined);
  assert.equal(result.apps[0].auth, "managed");
  assert.deepEqual(result.apps[0].readyRequirements, [0, 2]);
  assert.deepEqual(result.apps[0].review, { status: "approved", date: null });
  assert.equal(result.apps[1].submitted, 10000);
  assert.equal(result.apps[1].route, "internal");
  assert.deepEqual(result.apps[1].review, { status: "approved", date: null });
  const invalid = decodePlan(new URLSearchParams("a=gmail.8.999999.a,slack.4.x.a&s=9999-12-30"));
  assert.deepEqual(invalid.apps.map(({ done, submitted }) => ({ done, submitted })), [{ done: 8, submitted: null }, { done: 4, submitted: null }]);
  assert.equal(decodeGuide(new URLSearchParams("p=8.0.a"), "gmail").apps[0].submitted, null);
  const routeOnly = new URLSearchParams({ v: JSON.stringify([{ slug: "gmail", route: "send-only" }]) });
  assert.equal(decodeGuide(routeOnly, "gmail").apps[0].done, 0);
  assert.equal(decodeGuide(routeOnly, "slack").apps.length, 0);
  params.set("v", "🧪".repeat(4_097));
  assert.equal(shareExtensionFits(params), false);
  assert.equal(decodePlan(params).apps[0].auth, undefined);
});

test("adoption rebases both plans and normalizes legacy storage without inventing approval dates", () => {
  const own = parseStored(JSON.stringify({ start: "2026-12-06", kit: 1, apps: [{ slug: "gmail", done: 3, submitted: 0, approved: true }] }))!;
  const shared = decodeGuide(new URLSearchParams("p=4.2&s=2026-12-01&k=3"), "slack");
  const merged = mergeGuide(own, shared, "slack");
  assert.equal(merged.start, "2026-12-01");
  assert.deepEqual(merged.apps.map((app) => submittedDate(merged.start, app)), ["2026-12-06", "2026-12-03"]);
  assert.deepEqual(merged.apps[0].review, { status: "approved", date: null });
  const adopted = mergeGuide(shared, own, "gmail");
  assert.equal(adopted.start, "2026-12-01");
  assert.equal(adopted.kit, 3);
});

test("route and auth preferences stay out of the stack until actual progress", () => {
  const guide = routedGuide();
  const defaultRoute = resolveRoute(guide);
  const preview = reducePlan(initial, defaultRoute, { type: "selectRoute", route: "restricted-server" }, today);
  const saved = parseStored(JSON.stringify(preview))!;
  assert.equal(saved.apps[0].route, "restricted-server");
  assert.deepEqual(stackApps(saved), []);
  assert.equal(encodePlan(saved).has("a"), false);
  assert.equal(decodeGuide(encodeGuide(saved, guide.slug), guide.slug).apps[0].route, "restricted-server");

  const authOnly = reducePlan(initial, defaultRoute, { type: "selectAuth", auth: "managed" }, today);
  assert.equal(authOnly.apps[0].auth, "managed");
  assert.deepEqual(stackApps(authOnly), []);

  const next = reducePlan(saved, planRoute(guide, saved.apps[0]), { type: "toggleStep", index: 0, checked: true }, today);
  assert.deepEqual(stackApps(next), next.apps);
  assert.ok(encodePlan(next).has("a"));
});

test("local and shared review history retains rejection, cutover and first submission", () => {
  const active = resolveRoute(routedGuide());
  const apply = (state: PlanState, action: Parameters<typeof reducePlan>[2]) => reducePlan(state, active, action, today);
  let state = apply(initial, { type: "recordSubmission", date: "2026-12-01" });
  state = apply(state, { type: "recordChangesRequested", date: "2026-12-02", rejectionReasonId: "missing-video" });
  for (const shared of [decodeGuide(encodeGuide(state, "gmail"), "gmail"), decodePlan(encodePlan(state)), parseStored(JSON.stringify(state))!]) {
    assert.equal(shared.apps[0].rejectionReasonId, "missing-video");
    assert.equal(shared.apps[0].firstSubmitted, "2026-12-01");
  }
  state = apply(state, { type: "selectAuth", auth: "managed" });
  state = apply(state, { type: "resubmit", date: "2026-12-03" });
  assert.equal(state.apps[0].rejectionReasonId, undefined);
  assert.equal(submittedDate(state.start, state.apps[0]), "2026-12-03");
  state = apply(state, { type: "editSubmissionDate", date: "2026-12-04" });
  state = apply(state, { type: "markApproved", date: "2026-12-05" });
  state = apply(state, { type: "toggleCutover", id: "connect", checked: true });
  const recipient = decodePlan(encodePlan(state)).apps[0];
  assert.equal(recipient.auth, "managed");
  assert.equal(recipient.firstSubmitted, "2026-12-01");
  assert.deepEqual(recipient.cutoverDone, ["connect"]);
  assert.equal(apply(state, { type: "clearDecision" }).apps[0].cutoverDone, undefined);

  const legacy = parseStored('{"start":"2026-12-04","apps":[{"slug":"gmail","done":32,"submitted":0,"approved":true}]}',
    (key) => key === "runway.cutover.gmail.default.2026-12-04" ? "connect,invalid,credentials" : null);
  assert.deepEqual(legacy?.apps[0].cutoverDone, ["credentials", "connect"]);
});

test("legacy progress pins the base and reports a removed route or invalid step mask", () => {
  const guide = routedGuide();
  const fresh = emptyApp("gmail");
  const legacy = { ...fresh, done: 1 };
  assert.equal(planRoute(guide, fresh).routeId, "send-only");
  assert.equal(planRoute(guide, legacy).routeId, "default");
  const pinned = reducePlan({ ...initial, apps: [legacy] }, planRoute(guide, legacy), { type: "toggleStep", index: 1, checked: true }, today);
  assert.equal(pinned.apps[0].route, "default");
  const stale = { ...pinned, apps: [{ ...pinned.apps[0], route: "retired", done: 0x80000000, auth: "managed" as const }] };
  const result = reconcile(stale, {}, new Map([["gmail", guide]]));
  assert.deepEqual(result.reset, ["gmail"]);
  assert.equal(result.state.apps[0].done, 0);
  assert.equal(result.state.apps[0].auth, "managed");
  assert.equal(planRoute(guide, result.state.apps[0]).routeId, "default");
  const selected = reducePlan(result.state, planRoute(guide, result.state.apps[0]), { type: "selectRoute", route: "default" }, today);
  assert.equal(selected.apps[0].route, "default");
});

test("legacy Jira and Neon dates survive only when the real submit step is checked", () => {
  for (const [slug, incorrectId, correctId] of [["jira", "authorize-flow", "request-approval"], ["neon", "api-key-fallback", "contact-neon"]]) {
    const guide = savedGuide(slug);
    const incorrect = guide.steps.findIndex(({ id }) => id === incorrectId);
    const correct = guide.steps.findIndex(({ id }) => id === correctId);
    assert.ok(incorrect >= 0 && correct >= 0, slug);
    const app = { ...emptyApp(slug), submitted: 0, done: 1 << incorrect, review: { status: "waiting" as const, date: today } };
    const state = { start: today, kit: 0, apps: [app] };
    const lookup = new Map([[slug, guide]]);
    assert.equal(reconcile(state, {}, lookup).state.apps[0].submitted, null);
    const both = reconcile({ ...state, apps: [{ ...app, done: app.done | 1 << correct }] }, {}, lookup);
    assert.equal(both.state.apps[0].submitted, 0);
    assert.deepEqual(both.verifySubmission, [slug]);
  }
});

test("switching routes resets the review but switching auth preserves all custom progress", () => {
  const guide = routedGuide();
  const route = resolveRoute(guide);
  const app = { ...emptyApp(guide.slug), route: route.routeId, done: 0b111111, submitted: 0,
    review: { status: "waiting" as const, date: today }, readyRequirements: [0, 3], acceptedRequirements: [0] };
  const state = { start: today, kit: 0, apps: [app] };
  const restricted = reducePlan(state, route, { type: "selectRoute", route: "restricted-server" }, today);
  assert.equal(restricted.apps[0].done, 1);
  assert.deepEqual(restricted.apps[0].readyRequirements, [0]);
  assert.equal(restricted.apps[0].acceptedRequirements, undefined);
  assert.deepEqual(restricted.apps[0].review, { status: "none" });
  const read = planRoute(guide, restricted.apps[0]);
  assert.equal(reducePlan(restricted, read, { type: "selectAuth", auth: "managed" }, today), restricted);
  assert.match(planAuth(read, { auth: "managed" }).reason!, /unavailable/);
  const managed = reducePlan(state, route, { type: "selectAuth", auth: "managed" }, today);
  assert.deepEqual(managed.apps[0], { ...app, auth: "managed" });
  assert.deepEqual(reducePlan(managed, route, { type: "selectAuth", auth: "custom" }, today).apps[0], { ...app, auth: "custom" });
  assert.equal(reducePlan(managed, route, { type: "selectAuth", auth: "managed" }, today), managed);
});

test("submission, readiness, recovery and approval are explicit reducer transitions", () => {
  const active = resolveRoute(routedGuide());
  const apply = (state: PlanState, action: Parameters<typeof reducePlan>[2]) => reducePlan(state, active, action, today);
  let state = apply(initial, { type: "toggleStep", index: 0, checked: true });
  assert.equal(state.apps[0].route, "send-only");
  assert.equal(apply(state, { type: "toggleStep", index: 5, checked: true }), state);
  assert.equal(apply(state, { type: "toggleStep", index: 7, checked: true }), state);
  assert.equal(apply(state, { type: "markApproved", date: today }), state);
  assert.equal(apply(state, { type: "recordSubmission", date: "2026-12-07" }), state);
  assert.equal(requirementReadiness(active, state.apps[0]).unresolvedHighRisk[0].index, 0);
  state = apply(state, { type: "recordSubmission", date: "2026-12-02" });
  assert.equal(state.start, "2026-12-02");
  assert.equal(state.apps[0].submitted, 0);
  assert.equal(stepChecked(state.apps[0].done, 5), true);
  state = apply(state, { type: "toggleAcceptedRequirement", index: 0, checked: true });
  assert.deepEqual(state.apps[0].readyRequirements, [0]);
  assert.deepEqual(state.apps[0].acceptedRequirements, [0]);
  assert.equal(requirementReadiness(active, state.apps[0]).accepted, 1);
  state = apply(state, { type: "recordChangesRequested", date: "2026-12-04", note: " Fix scopes ", requirementIndex: 0, reopenRequirementIndex: 0, reopenStepIndex: 5 });
  assert.deepEqual(state.apps[0].review, { status: "changes_requested", date: "2026-12-04", note: "Fix scopes" });
  assert.equal(state.apps[0].readyRequirements, undefined);
  assert.equal(state.apps[0].acceptedRequirements, undefined);
  assert.equal(stepChecked(state.apps[0].done, 5), true);
  assert.equal(apply(state, { type: "resubmit", date: "2026-12-03" }), state);
  assert.equal(apply(state, { type: "editSubmissionDate", date: "2026-12-05" }), state);
  state = apply(state, { type: "resubmit", date: "2026-12-05" });
  assert.deepEqual(state.apps[0].review, { status: "waiting", date: "2026-12-05" });
  state = apply(state, { type: "markApproved", date: today, note: "Ready" });
  assert.deepEqual(state.apps[0].review, { status: "approved", date: today, note: "Ready" });
  state = apply(state, { type: "editSubmissionDate", date: "2026-12-04" });
  assert.equal(state.apps[0].submitted, 2);
  assert.deepEqual(state.apps[0].review, { status: "approved", date: today, note: "Ready" });
  state = apply(state, { type: "clearDecision" });
  assert.deepEqual(state.apps[0].review, { status: "waiting", date: "2026-12-04" });
  state = apply(state, { type: "undoSubmission" });
  assert.equal(state.apps[0].done, 1);
  assert.equal(state.apps[0].submitted, null);
  assert.deepEqual(state.apps[0].review, { status: "none" });
});

test("a rejection trap needs an authored reason, and falls back to the flag only when a guide has none", () => {
  const linked = resolveRoute(routedGuide());
  assert.deepEqual(rejectionTrap(linked, 0), { symptom: "Scope mismatch" });
  assert.equal(rejectionTrap(linked, 1), null);

  const unlinked = routedGuide();
  unlinked.rejectionReasons = unlinked.rejectionReasons!.map((reason) => ({ ...reason, requirementIndexes: undefined }));
  assert.equal(rejectionTrap(resolveRoute(unlinked), 0), null);

  const offRoute = routedGuide();
  offRoute.rejectionReasons = offRoute.rejectionReasons!.map((reason) => ({ ...reason, stepId: "casa" }));
  assert.equal(rejectionTrap(resolveRoute(offRoute), 0), null);

  const unauthored = routedGuide();
  unauthored.rejectionReasons = undefined;
  assert.deepEqual(rejectionTrap(resolveRoute(unauthored), 0), { symptom: null });
});

test("active review status controls the dated forecast and Do next ordering", () => {
  const guide = routedGuide();
  const active = resolveRoute(guide);
  const unknown = { ...savedGuide("quickbooks"), name: "Unknown work" };
  const status = { status: "waiting" as const, date: "2026-11-20" };
  const args = { start: status.date, today, submittedDay: (slug: string) => slug === guide.slug ? 0 : null,
    review: (slug: string) => slug === guide.slug ? status : undefined, active: (slug: string) => slug === guide.slug ? active : undefined };
  const math = planMath([unknown, guide], args);
  assert.equal(math.dates.get("gmail")!.latest, "2026-11-30");
  assert.equal(math.dates.get("gmail")!.status, "overdue");
  assert.equal(math.forecast, null);
  assert.deepEqual(math.order.map(({ slug }) => slug), ["gmail", "quickbooks"]);
  const approved = planMath([guide], { ...args, review: () => ({ status: "approved", date: "2026-11-29" }) });
  assert.equal(approved.dates.get("gmail")!.latest, "2026-11-29");
  assert.equal(approved.setsDate, null);
  const changes = planMath([unknown, guide], { ...args, review: () => ({ status: "changes_requested", date: "2026-11-29" }) });
  assert.equal(changes.dates.get("gmail")!.latest, null);
  assert.equal(changes.order[0], guide);
  const future = planMath([guide], { ...args, start: "2026-12-09", review: () => ({ status: "approved", date: "2026-12-10" }) });
  assert.equal(future.dates.get("gmail")?.status, "scheduled");
  const pending = planMath([unknown, guide], { ...args, submittedDay: () => null });
  assert.equal(pending.setsDateTag, "latest known estimate");
  assert.deepEqual(pending.forecast, { earliest: "2026-12-08", latest: "2026-12-16" });
  assert.match(planSentenceOne([unknown, guide], { ...args, submittedDay: () => null }), /Unknown work.*has the latest published estimate/);
  active.production = { ...active.production, days: { min: 0, max: 1 }, timing: estimate() };
  assert.equal(knownWait(active).kind, "bounded");
});

test("config normalizes domains and preserves exact valid OAuth callback strings", () => {
  const redirectUri = "https://EXAMPLE.com/OAuth/Callback?Next=%2FApp";
  const result = validateConfig({ appName: "  My app 🪁  ", appDomain: "https://EXAMPLE.com/", redirectUri });
  assert.deepEqual(result, { config: { appName: "My app 🪁", appDomain: "example.com", redirectUri }, errors: {} });
  for (const appDomain of ["localhost", "127.0.0.1", "foo.com:443", "foo.com/path", "foo.com-", "https://u@foo.com", "https://foo.com#"]) {
    assert.ok(validateConfig({ appDomain }).errors.appDomain, appDomain);
  }
  for (const uri of ["http://example.com", "https://user@host.com/x", "https://host.com/x#", "https://host.com/has a space", "http://0x7f000001/callback"]) {
    assert.equal(validRedirectUri(uri), false, uri);
  }
  for (const uri of ["http://localhost:3000/OAuth", "http://127.0.0.1/callback", "http://[::1]:8080/callback"]) {
    assert.equal(validRedirectUri(uri), true, uri);
  }
  assert.ok(validateConfig({ appName: "🎉".repeat(81) }).errors.appName);
  assert.ok(validateConfig({ appName: " hi\n" }).errors.appName);
  assert.equal(validateConfig({ redirectUri: "" }).config.redirectUri, DEFAULT_REDIRECT_URI);
  const store = parseConfig(JSON.stringify({ gmail: { appDomain: "EXAMPLE.com", redirectUri: "bad" } }));
  assert.deepEqual(configForGuide(store, "slack"), { appDomain: "example.com" });
});
