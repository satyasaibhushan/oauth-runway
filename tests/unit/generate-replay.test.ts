import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { buildReplay, createReplayRun } from "../../src/lib/generate-replay";
import type { GenerateEvent } from "../../src/lib/generate/events";
import { Guide } from "../../src/lib/guide-schema";

const guide = Guide.parse(JSON.parse(readFileSync("data/generated/pandadoc.json", "utf8")));

test("a replay follows the pipeline's event order and ends with the saved guide", () => {
  const { events, query } = buildReplay(guide);
  const list = events.map(({ event }) => event);
  assert.equal(query, guide.name);
  assert.deepEqual(events.map(({ at }) => at), [...events.map(({ at }) => at)].sort((a, b) => a - b), "times only move forward");

  const index = (match: (event: GenerateEvent) => boolean) => list.findIndex(match);
  const resolved = index((event) => event.type === "resolved");
  const researchDone = index((event) => event.type === "step" && event.id === "research" && event.status === "ok");
  const gate = index((event) => event.type === "partial" && event.guide.difficulty !== undefined);
  const setup = index((event) => event.type === "partial" && Boolean(event.guide.devReady && event.guide.cost));
  const wait = index((event) => event.type === "partial" && Boolean(event.guide.production && event.guide.phases));
  const handoff = index((event) => event.type === "step" && event.tag === "handoff");
  const whole = index((event) => event.type === "partial" && Boolean(event.guide.steps));
  assert.ok(resolved > 0 && resolved < researchDone && researchDone < handoff && handoff < whole);

  assert.ok(resolved < gate && gate < researchDone && researchDone < setup && setup < handoff && handoff < wait && wait < whole);
  assert.ok(list.some((event) => event.type === "step" && event.detail === "Sources cited in the saved guide"));
  assert.ok(list.some((event) => event.type === "step" && event.detail === "Guide loaded from the saved run"));

  const discovered = list.flatMap((event) => (event.type === "partial" && event.discoveredSources ? [event.discoveredSources.length] : []));
  assert.deepEqual(discovered, guide.sources.map((_, n) => n + 1), "sources arrive one at a time before research finishes");

  for (const event of list) {
    if (event.type !== "screenshot") continue;
    const file = event.url.replace(`/api/attempts/${guide.slug}/`, "");
    assert.ok(existsSync(`data/attempts/${guide.slug}/${file}`), `${file} is a saved screenshot`);
  }

  const last = list[list.length - 1];
  assert.equal(last.type, "done");
  assert.equal(last.type === "done" && last.seconds, undefined);
  assert.equal(last.type === "done" && last.replay, true);
  assert.ok(list.every((event) => event.type !== "step" || event.at === undefined));
  assert.ok(list.every((event) => event.type !== "step" || !/Found \d+|Opening a fresh browser/.test(event.detail ?? "")));
  assert.deepEqual(list[whole].type === "partial" && list[whole].guide, guide);
});

test("a replay run stops on request and reports the slug it reached", async () => {
  const run = createReplayRun(buildReplay(guide), { speed: 1000 });
  const seen: GenerateEvent["type"][] = [];
  for await (const event of run.events) {
    seen.push(event.type);
    if (event.type === "resolved") break;
  }
  assert.deepEqual(run.stop(), { slug: guide.slug });
  assert.deepEqual(seen, ["step", "resolved"]);
});
