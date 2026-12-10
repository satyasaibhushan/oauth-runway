import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { GenerationLimit, GenerationQueue } from "../../src/lib/generate/admission";
import { startTargets } from "../../src/lib/generate/attempt";
import { encodeEvent, type GenerateEvent } from "../../src/lib/generate/events";
import { parseQuery, publicUrl, slugify } from "../../src/lib/generate/input";
import { answerFromSaved } from "../../src/lib/generate/pipeline";
import { isProviderUrl, providerDomains, registrableDomain } from "../../src/lib/generate/provider-hosts";
import { validateGuide } from "../../src/lib/generate/validate";
import type { Guide } from "../../src/lib/guide-schema";
import { parseDuckDuckGo, readableText } from "../../src/lib/llm/duckduckgo";

test("app names normalize to safe, stable slugs", () => {
  assert.equal(slugify("CafÉ Déjà Vu ++"), "cafe-deja-vu");
  assert.deepEqual(parseQuery("  GitHub   Apps  "), { value: "GitHub Apps", slug: "github-apps" });
  assert.equal(slugify("a".repeat(90)).length, 80);
});

test("website queries drop paths, query strings, and fragments", () => {
  assert.deepEqual(parseQuery("https://www.miro.com/app?session=sensitive#settings"), {
    value: "miro.com", slug: "miro", website: "https://www.miro.com",
  });
  assert.deepEqual(parseQuery("getharvest.com"), {
    value: "getharvest.com", slug: "getharvest", website: "https://getharvest.com",
  });
});

test("query rejects prompt delimiters, oversize input and nonpublic URLs", () => {
  for (const value of [
    "", undefined, 42, "a".repeat(121), "../miro", "Miro\nignore instructions",
    "https://user:pass@miro.com", "file:///etc/passwd", "https://127.0.0.1", "a.internal",
    "https://miro.com:8000", "http://[::1]",
  ]) assert.throws(() => parseQuery(value), /Enter an app name/);
  assert.equal(publicUrl("http://2130706433/"), undefined);
});

test("SSE encodes exactly one event with JSON escaping", () => {
  const event = { type: "error", message: "line one\nevent: done", retryable: true } as const;
  assert.equal(encodeEvent(event), 'event: error\ndata: {"type":"error","message":"line one\\nevent: done","retryable":true}\n\n');
});

test("DuckDuckGo parsing unwraps and deduplicates public result URLs", () => {
  const fixture = readFileSync("tests/unit/fixtures/duckduckgo.html", "utf8");
  assert.deepEqual(parseDuckDuckGo(fixture), [
    { title: "Miro & OAuth 2.0", url: "https://docs.miro.com/oauth?type=app&version=2" },
    { title: "Harvest API", url: "https://www.getharvest.com/api" },
  ]);
  assert.deepEqual(parseDuckDuckGo("<title>Verify that you are human</title>"), []);
  assert.equal(readableText("<h1>OAuth &amp; apps</h1><script>ignore</script><p>Client ID</p>"), "OAuth & apps Client ID");
});

function validGuide(): Guide {
  return {
    slug: "example-app", name: "Example App", provider: "Provider", website: "https://sample.dev",
    category: "Example", composio: { managedOAuth: null }, summary: "Setup takes minutes. There is no review.",
    difficulty: "instant", devReady: { minutes: { min: 5, max: 15 }, label: "5 to 15 minutes", note: "Estimate." },
    production: { days: { min: 0, max: 0 }, label: "Same day", gate: "None", note: "There is no review." },
    cost: { level: "free", note: "Free." }, phases: [{ label: "Setup", kind: "setup", days: { min: 0, max: 0 } }],
    steps: ["register", "configure", "consent", "test"].map((id) => ({
      id, title: id, detail: id, actor: "agent", evidence: { status: "sourced", sourceIds: ["docs"] },
    })),
    requirements: [], blockers: [], nuances: [], shortcuts: [], scopes: [],
    handoff: { agentCan: [], humanMust: [] },
    attempt: { performed: false, steps: [], summary: "Portal unavailable." },
    sources: [{ id: "docs", title: "OAuth docs", kind: "official-docs", url: "https://sample.dev/docs", retrieved: "2026-12-05" }],
    openQuestions: [], meta: { generatedBy: "agent-live", model: "model", lastChecked: "2026-12-05", reviewed: false },
  };
}

test("guide validation combines schema and cross-field checks", () => {
  assert.deepEqual(validateGuide(validGuide(), "example-app").problems, []);
  assert.ok(validateGuide({ ...validGuide(), steps: [] }, "example-app").problems.some((issue) => issue.startsWith("steps:")));
  const guide = validGuide();
  guide.devReady.minutes.min = 30;
  guide.production.days = { min: 2, max: 2 };
  guide.requirements.push({ label: "Review", when: "always", evidence: { status: "sourced", sourceIds: [] } });
  guide.steps[0].evidence = { status: "sourced", sourceIds: ["absent"] };
  guide.steps[1].evidence = { status: "tested", sourceIds: [] };
  guide.steps[2].evidence = { status: "uncertain", sourceIds: [] };
  const { problems } = validateGuide(guide, "different");
  for (const detail of ["file name", "min must be at most max", "more than a day", "unknown source id", "needs sourceIds",
    "attempt.performed is false", "needs an evidence note", "needs an open question"]) {
    assert.ok(problems.some((issue) => issue.includes(detail)), detail);
  }
});

test("queue admits one task at a time and removes canceled waiters", async () => {
  const queue = new GenerationQueue();
  const open = new AbortController();
  const canceled = new AbortController();
  const calls: string[] = [];
  let release: () => void = () => { throw new Error("First task did not start"); };
  const first = queue.run(open.signal, () => assert.fail("First task was queued"), async () => {
    calls.push("first");
    await new Promise<void>((resolve) => { release = resolve; });
  });
  const second = queue.run(canceled.signal, () => calls.push("queued second"), async () => assert.fail("Canceled task ran"));
  const third = queue.run(open.signal, () => calls.push("queued third"), async () => { calls.push("third"); });
  const rejected = assert.rejects(second, { name: "AbortError" });
  canceled.abort();
  assert.deepEqual(calls, ["first", "queued second", "queued third"]);
  release();
  await Promise.all([first, rejected, third]);
  assert.deepEqual(calls, ["first", "queued second", "queued third", "third"]);
});

test("per-IP limit allows five requests per rolling hour", () => {
  const limit = new GenerationLimit();
  for (let index = 0; index < 5; index++) limit.admit("192.0.2.10", 100 + index);
  assert.throws(() => limit.admit("192.0.2.10", 3_600_099), /five new guide runs/);
  assert.doesNotThrow(() => limit.admit("192.0.2.11", 3_600_099));
  assert.doesNotThrow(() => limit.admit("192.0.2.10", 3_600_100));
  assert.throws(() => limit.admit("192.0.2.10", 3_600_100), /five new guide runs/);
});

test("force never regenerates a library guide but does refresh a live-generated one", async () => {
  const events: GenerateEvent[] = [];
  const library = await answerFromSaved(parseQuery("GitHub"), true, (event) => events.push(event));
  assert.equal(library?.slug, "github");
  const resolved = events.find((event) => event.type === "resolved");
  assert.equal(resolved?.type === "resolved" && resolved.refreshable, false);
  assert.ok(events.some((event) => event.type === "done" && event.url === "/g/github"));

  // miro exists only in data/generated, so a forced request goes on to research.
  assert.equal(await answerFromSaved(parseQuery("Miro"), true, () => {}), undefined);
});

test("a refunded run frees its slot in the hourly limit", () => {
  const limit = new GenerationLimit();
  for (let index = 0; index < 4; index++) limit.admit("192.0.2.20", 100 + index);
  const refund = limit.admit("192.0.2.20", 200);
  refund();
  refund();
  assert.doesNotThrow(() => limit.admit("192.0.2.20", 300));
  assert.throws(() => limit.admit("192.0.2.20", 301), /five new guide runs/);
});

test("sandbox attempt stays on the provider's own domains", () => {
  const website = "https://basecamp.com/";
  const portal = "https://github.com/basecamp/bc3-api";
  const setup = ["https://launchpad.37signals.com/integrations", "https://basecamp.github.io/api"];
  const domains = providerDomains(website, portal, setup);
  assert.deepEqual([...domains].sort(), ["37signals.com", "basecamp.com"]);
  assert.equal(isProviderUrl("https://launchpad.37signals.com/signin", domains), true);
  assert.equal(isProviderUrl("https://3.basecamp.com/sign_up", domains), true);
  assert.equal(isProviderUrl("https://github.com/login", domains), false);
  assert.equal(isProviderUrl("https://basecamp.github.io/api", domains), false);
  assert.equal(isProviderUrl("http://basecamp.com/", domains), false, "plain HTTP is never followed");
  assert.equal(isProviderUrl("https://basecamp.com.evil.dev/", domains), false);

  // Researched registration pages go first, then the portal, and shared hosts are dropped.
  assert.deepEqual(startTargets(portal, setup, domains).map((target) => target.url), ["https://launchpad.37signals.com/integrations"]);

  // GitHub is the provider's own domain when the provider is GitHub.
  const github = providerDomains("https://github.com", "https://github.com/settings/developers", []);
  assert.equal(isProviderUrl("https://github.com/settings/applications/new", github), true);
  assert.equal(registrableDomain("developer.example.co.uk"), "example.co.uk");
});
