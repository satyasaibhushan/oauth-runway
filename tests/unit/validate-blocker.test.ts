import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { validateGuide } from "../../src/lib/generate/validate";
import { Guide } from "../../src/lib/guide-schema";

function guideWithBlocker(whatToDo?: string | null, whatToDoFrom?: string | null): Guide {
  const guide = Guide.parse(JSON.parse(readFileSync("tests/fixtures/guides/github.json", "utf8")));
  guide.blockers[0] = { ...guide.blockers[0], whatToDo, whatToDoFrom };
  return guide;
}

test("blocker actions can cite an item or a production note in the same guide", () => {
  for (const pointer of ["/steps/0", "/blockers/0", "/production/note"]) {
    assert.deepEqual(validateGuide(guideWithBlocker("Ask an organization owner for approval.", pointer), "github").problems, []);
  }
});

test("blocker actions reject missing and unresolved pointers", () => {
  for (const pointer of [undefined, null, "", "steps/0", "/steps/00", "/steps/1000", "/steps/length", "/steps/~2", "/constructor", "/production/missing"]) {
    const { problems } = validateGuide(guideWithBlocker("Ask an organization owner for approval.", pointer), "github");
    assert.ok(problems.some((problem) => problem.startsWith("blockers.0.whatToDoFrom:")), String(pointer));
  }
});

test("older guides and blockers with no documented action remain valid", () => {
  for (const value of [undefined, null]) {
    assert.deepEqual(validateGuide(guideWithBlocker(value, value), "github").problems, []);
  }
});
