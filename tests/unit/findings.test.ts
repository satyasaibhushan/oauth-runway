import assert from "node:assert/strict";
import { test } from "node:test";
import { actorHeading, computeFindings, percent } from "../../src/lib/findings";
import { knownWait, resolveRoute } from "../../src/lib/derive";
import { listGuides } from "../../src/lib/guides";

const guides = listGuides().map((entry) => entry.guide);
const findings = computeFindings(guides);

test("every guide lands in exactly one wait bucket", () => {
  assert.equal(findings.waits.reduce((sum, entry) => sum + entry.apps.length, 0), guides.length);
  assert.equal(findings.total, guides.length);
});

test("the no-timeline groups hold exactly the apps with nothing published, end to end or by stage", () => {
  const listed = findings.noTimeline.flatMap((group) => group.apps.map((app) => app.slug)).sort();
  const expected = guides.filter((guide) => knownWait(guide).kind === "unknown").map((guide) => guide.slug).sort();
  assert.deepEqual(listed, expected);
});

test("step and claim totals match the guides", () => {
  // Findings count the steps on each guide's authored default route.
  const steps = guides.reduce((sum, guide) => sum + resolveRoute(guide).steps.length, 0);
  assert.equal(findings.actors.total, steps);
  assert.equal(findings.actors.agent + findings.actors.both + findings.actors.human, steps);
  const { tested, sourced, inferred, uncertain, total } = findings.evidence;
  assert.equal(tested + sourced + inferred + uncertain, total);
});

test("prep kinds are sorted from most to fewest apps", () => {
  const counts = findings.kit.map((entry) => entry.apps.length);
  assert.deepEqual(counts, [...counts].sort((a, b) => b - a));
});

test("managed-app counts never exceed what they are counted from", () => {
  assert.ok(findings.managed.ofWaiting <= findings.managed.waiting);
  assert.ok(findings.managed.ofWaiting <= findings.managed.all);
});

test("percent never rounds a real share to 0 or a partial share to 100", () => {
  assert.equal(percent(0, 0), 0);
  assert.equal(percent(1, 1000), 1);
  assert.equal(percent(999, 1000), 99);
  assert.equal(percent(5, 5), 100);
  assert.equal(percent(0, 10), 0);
});

test("the actor heading follows the largest group", () => {
  assert.match(actorHeading({ agent: 85, both: 292, human: 145 }), /prepare most steps/);
  assert.match(actorHeading({ agent: 10, both: 20, human: 90 }), /Most steps still need a person/);
  assert.match(actorHeading({ agent: 90, both: 20, human: 10 }), /do many/);
});
