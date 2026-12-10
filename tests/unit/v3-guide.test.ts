import assert from "node:assert/strict";
import { test } from "node:test";
import { z } from "zod";
import { GET as guideApi } from "../../src/app/api/guides/[slug]/route";
import { GET as llms } from "../../src/app/llms.txt/route";
import { computeFindings } from "../../src/lib/findings";
import { validateGuide } from "../../src/lib/generate/validate";
import { GuideDraft } from "../../src/lib/generate/pipeline";
import { deadlineRange, guideMarkdownUrl, knownWait, resolveRoute, submitStepIndex } from "../../src/lib/derive";
import { listGuides } from "../../src/lib/guides";
import { guideToMarkdown } from "../../src/lib/markdown";
import { estimate, readScope, routedGuide, sendScope } from "./v3-guide-fixture";

test("v3 schema parses a full extension and remains exportable for synthesis", () => {
  assert.deepEqual(validateGuide(routedGuide(), "gmail").problems, []);
  const json = z.toJSONSchema(GuideDraft, { target: "draft-7", io: "input" });
  assert.ok(json.properties?.routes);
  assert.ok(json.properties?.aiPolicy);
  assert.equal(json.properties?.oauthProbe, undefined);
});

test("v3 cross-references reject bad route, timing, evidence and URL fields at their paths", () => {
  const guide = routedGuide();
  const route = guide.routes![0];
  route.id = "default";
  route.includeStepIds = ["pick-scopes", "absent", "pick-scopes"];
  route.includeRequirementIndices = [0, 100, 0];
  route.scopes = ["https://www.googleapis.com/auth/GMAIL.SEND", sendScope, sendScope];
  route.devReady = { ...guide.devReady, start: "conditional", firstCallMinutes: { min: 22, max: 20 } };
  route.production!.decisionOwner = undefined;
  route.production!.timing = { ...estimate(), kind: "observed", sourceIds: ["missing"] };
  guide.routes![1].default = true;
  guide.composio.customScopes = ["one,two", "a b", "duplicate", "duplicate"];
  guide.sources = guide.sources.filter(({ id }) => id !== "composio-gmail");
  guide.aiPolicy!.evidence = { status: "sourced", sourceIds: ["composio-other"] };
  guide.rejectionReasons!.push({ ...guide.rejectionReasons![0], stepId: "absent" });
  guide.reviewContact!.url = "https://outside.com/#contact";
  guide.oauthProbe!.issuer = "https://accounts.google.com?state=foo";
  guide.oauthProbe!.tokenEndpoint = "https://user:password@accounts.google.com/token";
  const { problems } = validateGuide(guide, "gmail");
  for (const path of [
    "routes.0.id", "routes.1.default", "routes.0.includeStepIds.1", "routes.0.includeStepIds.2",
    "routes.0.includeRequirementIndices.1", "routes.0.includeRequirementIndices.2", "routes.0.scopes.0", "routes.0.scopes.2",
    "routes.0.devReady.prerequisite", "routes.0.devReady.firstCallMinutes", "routes.0.production.submitStepId",
    "routes.0.production.timing.sourceIds.0", "routes.0.production.timing.completed", "routes.0.production.decisionOwner",
    "composio.customScopes.0", "composio.customScopes.1", "composio.customScopes.3", "composio.customScopes",
    "aiPolicy.evidence", "rejectionReasons.1.stepId", "rejectionReasons.1.id", "reviewContact.url", "oauthProbe.issuer", "oauthProbe.tokenEndpoint",
  ]) {
    assert.ok(problems.some((problem) => problem.startsWith(`${path}:`)), path);
  }
});

test("new synthesis requires an actual submission step or explicit null", () => {
  const guide = routedGuide();
  delete guide.production.submitStepId;
  assert.ok(validateGuide(guide, "gmail", { liveDraft: true }).problems.some((problem) => problem.startsWith("production.submitStepId:")));
});

test("active routes preserve original slots, explicit order and whole-value overrides", () => {
  const guide = routedGuide();
  const send = resolveRoute(guide, "absent");
  assert.equal(send.routeId, "send-only");
  assert.deepEqual(send.steps.map(({ index }) => index), [0, 1, 2, 3, 4, 5]);
  assert.deepEqual(send.requirements.map(({ index }) => index), [0, 1, 2, 3, 4, 5, 7]);
  assert.deepEqual(send.phases, []);
  assert.deepEqual(send.scopes.map(({ name }) => name), [sendScope]);
  const read = resolveRoute(guide, "restricted-server");
  assert.deepEqual(read.steps.map(({ index }) => index), [0, 5, 6, 7]);
  assert.equal(submitStepIndex(read), 5);
  assert.deepEqual(read.scopes.map(({ name }) => name), [readScope]);
  assert.equal(deadlineRange(knownWait(read)), null);
  assert.equal(resolveRoute(guide, "default").steps.length, guide.steps.length);
  delete guide.routes![0].default;
  assert.equal(resolveRoute(guide).routeId, "send-only");
  guide.routes![0].includeStepIds = [];
  guide.routes![0].includeRequirementIndices = [];
  guide.routes![0].scopes = [];
  assert.deepEqual(resolveRoute(guide).steps, []);
  assert.deepEqual(resolveRoute(guide).requirements, []);
  assert.deepEqual(resolveRoute(guide).scopes, []);
});

test("Markdown retains base evidence slots and shows active policy, scope, timing and recovery", () => {
  const guide = routedGuide();
  const markdown = guideToMarkdown(guide, "https://runway.com/g/gmail", "send-only");
  assert.match(markdown, /Send mail \(send-only\)/);
  assert.match(markdown, /provider-estimate from submission \[2\]/);
  assert.match(markdown, /restricted.*Google limits model data use/);
  assert.match(markdown, /Owner: devops\. High rejection risk/);
  assert.match(markdown, /Scope mismatch/);
  assert.ok(markdown.includes(sendScope));
  assert.ok(!markdown.includes(`\`${readScope}\``));
  assert.match(markdown, /`\/steps\/5`/);
  const link = markdown.match(/Permalink: (\S+)/)![1];
  assert.deepEqual(JSON.parse(new URL(link).searchParams.get("v")!), [{ slug: "gmail", route: "send-only" }]);
  assert.equal(guideMarkdownUrl("https://runway.com/", "gmail", "send-only"), "https://runway.com/api/guides/gmail.md?route=send-only");
});

test("guide Markdown boundary accepts the legacy base route and gives a 400 for an unknown route", async () => {
  const params = Promise.resolve({ slug: "gmail.md" });
  const base = await guideApi(new Request("https://runway.com/api/guides/gmail.md?route=default"), { params });
  assert.equal(base.status, 200);
  assert.equal(base.headers.get("cache-control"), "no-store");
  assert.match(await base.text(), /Base guide \(default\)/);
  const invalid = await guideApi(new Request("https://runway.com/api/guides/gmail.md?route=absent"), { params });
  assert.equal(invalid.status, 400);
  assert.deepEqual((await invalid.json()).availableRoutes, ["default", "send-only", "restricted-server", "internal-org"]);
});

test("published timing and setup totals use the same default-route population as the Markdown index", async () => {
  const guides = listGuides().map(({ guide }) => guide);
  const findings = computeFindings([...guides, guides[0]]);
  assert.equal(findings.total, 107);
  assert.equal(Object.values(findings.timing).reduce((a, b) => a + b, 0), guides.length);
  assert.equal(findings.setup.immediate + findings.setup.conditional + findings.setup.unbounded, guides.length);
  const markdown = await llms(new Request("https://runway.com/llms.txt", { headers: { host: "runway.com" } })).text();
  assert.ok(markdown.includes(`${findings.timing.published} end-to-end provider estimates, ${findings.timing.partial} partial estimates and ${findings.timing.unknown} without a published bound.`));
  for (const slug of ["zendesk", "quickbooks", "canva", "confluence", "jira"]) {
    assert.equal(deadlineRange(knownWait(resolveRoute(guides.find((guide) => guide.slug === slug)!))), null);
  }
  const conditional = routedGuide();
  conditional.routes![0].devReady = { ...conditional.devReady, start: "unbounded", prerequisite: "Agreement" };
  assert.equal(computeFindings([conditional]).setup.withinHour, 0);
  assert.equal(computeFindings([conditional]).setup.unbounded, 1);
  assert.equal(computeFindings([conditional]).probes.observed, 1);
});
