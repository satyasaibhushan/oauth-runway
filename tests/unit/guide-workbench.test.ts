import assert from "node:assert/strict";
import { test } from "node:test";
import { buildArtifact } from "../../src/lib/artifacts";
import { DEFAULT_REDIRECT_URI, parseConfig } from "../../src/lib/config-state";
import { requirementOwner, resolveRoute } from "../../src/lib/derive";
import { highlight, placeholderCount } from "../../src/lib/highlight";
import { workbenchDifficulty } from "../../src/components/guide/workbench-data";
import {
  decodeGuide, encodeGuide, encodePlan, EMPTY_PLAN, planRoute, previewGuideRoute, requestedGuideRoute, submittedDate,
} from "../../src/lib/plan-state";
import { savedGuide } from "./v3-guide-fixture";

test("flagship route permalinks preview a validated route without saving a stack entry", () => {
  const guide = savedGuide("gmail");
  const route = requestedGuideRoute(guide, new URLSearchParams("route=restricted-server"));
  const preview = previewGuideRoute(EMPTY_PLAN, guide, route);
  assert.equal(route, "restricted-server");
  assert.equal(planRoute(guide, preview.apps[0]).routeId, "restricted-server");
  assert.deepEqual(EMPTY_PLAN.apps, []);
  assert.equal(requestedGuideRoute(guide, new URLSearchParams("route=made-up")), undefined);
  assert.equal(requestedGuideRoute(guide, new URLSearchParams("route=default")), "default");
});

test("both shared formats take precedence over route permalinks", () => {
  const guide = savedGuide("gmail");
  const params = new URLSearchParams("route=restricted-server&p=20.0.a&k=1&s=2026-12-02");
  assert.equal(requestedGuideRoute(guide, params), undefined);
  assert.equal(planRoute(guide, decodeGuide(params, "gmail").apps[0]).routeId, "default");
  assert.equal(decodeGuide(params, "gmail").apps[0].review.status, "approved");

  params.set("v", JSON.stringify([{ slug: "gmail", route: "send-only", review: { status: "changes_requested", date: "2026-12-04" } }]));
  assert.equal(requestedGuideRoute(guide, params), undefined);
  const shared = decodeGuide(params, "gmail");
  assert.equal(planRoute(guide, shared.apps[0]).routeId, "send-only");
  assert.equal(shared.apps[0].review.status, "changes_requested");

  const preview = previewGuideRoute(shared, guide, "restricted-server");
  assert.equal(planRoute(guide, preview.apps[0]).routeId, "restricted-server");
  assert.equal(preview.apps[0].review.status, "none");
  assert.equal(submittedDate(shared.start, shared.apps[0]), "2026-12-02");
  assert.equal(shared.apps[0].review.status, "changes_requested");
});

test("local owner and case details persist per app and enter only the review draft", () => {
  const guide = savedGuide("gmail");
  const stored = parseConfig(JSON.stringify({
    gmail: { appName: "Example app", ownerInbox: " reviews@example.org ", caseId: " 4-8812000031 " },
    slack: { ownerInbox: "x@example.org\r\nBcc: y@example.org", caseId: "z".repeat(121) },
    github: { appDomain: "https://example.net" },
  }));
  assert.deepEqual(stored.gmail, { appName: "Example app", ownerInbox: "reviews@example.org", caseId: "4-8812000031" });
  assert.equal(stored.slack, undefined);
  assert.deepEqual(stored.github, { appDomain: "example.net" });
  assert.deepEqual(parseConfig(JSON.stringify(stored)), stored);

  const state = decodeGuide(new URLSearchParams("p=20.0&s=2026-12-02&v=%5B%7B%22slug%22%3A%22gmail%22%2C%22route%22%3A%22send-only%22%7D%5D"), "gmail");
  const app = state.apps[0];
  const ctx = {
    active: planRoute(guide, app), app, config: { appName: "Example app", appDomain: "", redirectUri: DEFAULT_REDIRECT_URI },
    reviewDetails: { ownerInbox: stored.gmail.ownerInbox!, caseId: stored.gmail.caseId! },
    origin: "https://runway.example", today: "2026-12-03", submittedDate: "2026-12-02",
  };
  const email = buildArtifact("provider-eta-email", ctx);
  assert.ok(email.available);
  assert.match(email.text, /^Hello Google OAuth verification team,$/m);
  assert.match(email.text, /Submission reference: 4-8812000031/);
  assert.match(email.text, /Project contact: reviews@example\.org/);
  const handoff = buildArtifact("coding-agent-handoff", ctx);
  assert.ok(handoff.available);
  for (const text of [encodeGuide(state, "gmail").toString(), encodePlan(state).toString(), handoff.text]) {
    assert.doesNotMatch(decodeURIComponent(text), /4-8812000031|reviews@example\.org/);
  }
});

test("artifact highlighting preserves escaped values, placeholders and exact source bytes", () => {
  const raw = '{"name":"Acme \\"Workspace\\"","id":"YOUR_CLIENT_ID","description":"[fill in value]"}';
  const tokens = highlight(raw, "application/json", ['Acme "Workspace"'])[0];
  assert.equal(tokens.map(({ text }) => text).join(""), raw);
  assert.ok(tokens.some(({ kind, text }) => kind === "variable" && text === 'Acme \\"Workspace\\"'));
  assert.deepEqual(tokens.filter(({ kind }) => kind === "empty").map(({ text }) => text), ["YOUR_CLIENT_ID", "[fill in value]"]);
  assert.equal(placeholderCount("YOUR_CLIENT_ID [fill in value] YOUR_CLIENT_ID"), 2);
});

test("legacy agreement requirements belong to the founder", () => {
  const guide = savedGuide("gmail");
  assert.equal(requirementOwner({ ...guide.requirements[0], owner: undefined, label: "Sign the commercial agreement" }), "founder");
});

test("route-specific gates reflect authored steps even without a difficulty override", () => {
  const gmail = savedGuide("gmail");
  const slack = savedGuide("slack");
  const neon = savedGuide("neon");
  assert.equal(workbenchDifficulty(resolveRoute(gmail, "send-only")), "reviewed");
  assert.equal(workbenchDifficulty(resolveRoute(gmail, "restricted-server")), "audited");
  assert.equal(workbenchDifficulty(resolveRoute(gmail, "internal-org")), "self-serve");
  assert.equal(workbenchDifficulty(resolveRoute(slack, "internal-bot")), "self-serve");
  assert.equal(workbenchDifficulty(resolveRoute(neon, "partner-oauth")), "partner-gated");
  assert.equal(workbenchDifficulty(resolveRoute(neon, "api-key")), "self-serve");
});
