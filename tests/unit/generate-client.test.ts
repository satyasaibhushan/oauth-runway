import assert from "node:assert/strict";
import { test } from "node:test";
import { createGenerationRun } from "../../src/lib/generate-client";
import { encodeEvent, type GenerateEvent } from "../../src/lib/generate/events";

test("retry sends the same force flag and stop reports the last known slug", async (t) => {
  const resolved: GenerateEvent = {
    type: "resolved", slug: "miro", name: "Miro", website: "https://miro.com", provider: "Miro", inLibrary: false,
  };
  const error: GenerateEvent = { type: "error", message: "Try again.", retryable: true };
  const discovery: GenerateEvent = {
    type: "partial", guide: {}, discoveredSources: [{ url: "https://miro.com/docs", domain: "miro.com", title: "Docs" }],
  };
  const requests: RequestInit[] = [];
  t.mock.method(globalThis, "fetch", async (_url: string, request: RequestInit) => {
    requests.push(request);
    return new Response(encodeEvent(resolved) + encodeEvent(discovery) + encodeEvent(error));
  });

  const run = createGenerationRun("Miro", { force: true });
  assert.deepEqual(await run.events.next(), { value: resolved, done: false });
  assert.deepEqual(await run.events.next(), { value: discovery, done: false });
  assert.deepEqual(await run.events.next(), { value: error, done: false });
  assert.equal((await run.events.next()).done, true);

  const retry = run.retry();
  assert.deepEqual(await retry.events.next(), { value: resolved, done: false });
  assert.deepEqual(retry.stop(), { slug: "miro" });
  assert.deepEqual(retry.stop(), { slug: "miro" });
  assert.ok(requests[1].signal?.aborted);
  assert.equal((await retry.events.next()).done, true);
  assert.deepEqual(requests.map(({ body }) => body), [
    JSON.stringify({ query: "Miro", force: true }),
    JSON.stringify({ query: "Miro", force: true }),
  ]);
});

test("stop before resolution has no slug and does not start a request", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () => assert.fail("Canceled request started"));
  const run = createGenerationRun("Miro");
  assert.deepEqual(run.stop(), {});
  assert.equal((await run.events.next()).done, true);
  assert.equal(fetch.mock.callCount(), 0);
});
