import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { GuideDraft } from "../../src/lib/generate/pipeline";
import { Guide } from "../../src/lib/guide-schema";

const fixture = Guide.parse(JSON.parse(readFileSync("tests/fixtures/guides/github.json", "utf8")));

test("synthesis defaults missing blocker actions to a pair of nulls", () => {
  const blocker = { ...fixture.blockers[0], whatToDo: undefined, whatToDoFrom: undefined };
  const draft = GuideDraft.parse({ ...fixture, blockers: [blocker] });
  assert.equal(draft.blockers[0].whatToDo, null);
  assert.equal(draft.blockers[0].whatToDoFrom, null);
});

test("synthesis requires a concise action paired with a pointer to supporting material", () => {
  for (const pointer of ["/steps/0", "/production/note", "/blockers/0/detail"]) {
    const blocker = { ...fixture.blockers[0], whatToDo: "Review the organization policy.", whatToDoFrom: pointer };
    assert.ok(GuideDraft.safeParse({ ...fixture, blockers: [blocker] }).success);
  }
  for (const [whatToDo, whatToDoFrom] of [
    ["Review the organization policy.", null],
    [null, "/steps/0"],
    [" ", "/steps/0"],
    ["x".repeat(241), "/steps/0"],
    ["Review the organization policy.", "/meta"],
    ["Review the organization policy.", "/blockers/1/detail"],
  ]) {
    const blocker = { ...fixture.blockers[0], whatToDo, whatToDoFrom };
    assert.equal(GuideDraft.safeParse({ ...fixture, blockers: [blocker] }).success, false);
  }
});
