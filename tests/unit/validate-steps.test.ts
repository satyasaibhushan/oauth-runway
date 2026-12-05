import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { Guide } from "../../src/lib/guide-schema";
import { validateGuide } from "../../src/lib/generate/validate";

function readGuide(): Guide {
  return Guide.parse(JSON.parse(readFileSync("tests/fixtures/guides/github.json", "utf8")));
}

test("step titles reject observation verbs, but evidence notes can describe them", () => {
  const guide = readGuide();
  const step = guide.steps[0];
  step.evidence.note = "The browser opened the sign-in page.";
  assert.deepEqual(validateGuide(guide, guide.slug).problems, []);

  for (const verb of ["REDIRECTED", "showed", "opened", "returned", "loaded", "displayed", "landed"]) {
    step.title = `The browser ${verb} at sign-in`;
    const { problems } = validateGuide(guide, guide.slug);
    assert.ok(problems.some((problem) => problem.startsWith(`steps.${step.id}.title:`)), verb);
  }
});

test("a production submission step must refer to a step in the guide", () => {
  const guide = readGuide();
  for (const value of [undefined, null, guide.steps[0].id]) {
    guide.production.submitStepId = value;
    assert.deepEqual(validateGuide(guide, guide.slug).problems, []);
  }

  for (const value of ["missing", ""]) {
    guide.production.submitStepId = value;
    assert.deepEqual(validateGuide(guide, guide.slug).problems, [
      "production.submitStepId: expected an existing step id",
    ]);
  }
});
