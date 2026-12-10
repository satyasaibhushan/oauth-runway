import assert from "node:assert/strict";
import { test } from "node:test";
import { setTimeout } from "node:timers/promises";
import { mergeOAuthProbe, probeOAuth, type ProbeInput } from "../../src/lib/generate/attempt";
import type { PublicProbeReader } from "../../src/lib/generate/public-network";

const website = "https://provider.com";
const issuer = "https://auth.provider.com/organization";
const portal = "https://developer.provider.com/apps?lang=en&state=private";
const lookup = issuer + "/.well-known/openid-configuration";
const fallback = "https://auth.provider.com/.well-known/oauth-authorization-server/organization";
const stamp = "2026-12-06T00:00:00Z";
const hint = { issuer, sourceId: "provider-docs" };
const opts = { now: () => stamp, verifiedHints: [hint] };
const input: ProbeInput = { website, developerPortal: portal, setupLinks: [], issuerHints: [hint] };
const signal = () => new AbortController().signal;
const metadata = (overrides: Record<string, unknown> = {}) => JSON.stringify({
  issuer, authorization_endpoint: "https://auth.provider.com/authorize", token_endpoint: "https://auth.provider.com/token",
  code_challenge_methods_supported: ["S256"], scopes_supported: ["profile", "profile", "email"], ...overrides,
});

test("probe accepts exact issuer metadata and collects portal 4xx without transient query data", async () => {
  const visited: string[] = [];
  const read: PublicProbeReader = async (url, _, kind) => {
    visited.push(url);
    if (kind === "portal") return { status: 403 };
    assert.equal(url, lookup);
    return { status: 200, body: metadata() };
  };
  const { probe } = await probeOAuth(input, signal(), { ...opts, read });
  assert.deepEqual(visited, [portal, lookup]);
  assert.deepEqual(probe, {
    probedAt: stamp, discoveryUrl: lookup, issuer, portalHttpStatus: 403, portalFinalUrl: "https://developer.provider.com/apps?lang=en",
    authorizationEndpoint: "https://auth.provider.com/authorize", tokenEndpoint: "https://auth.provider.com/token",
    pkceSupported: true, scopesSupportedCount: 2,
  });
});

test("probe validates the RFC 8414 path, zero scopes, malformed PKCE and a relative redirect", async () => {
  const list: string[] = [];
  const { probe } = await probeOAuth({ ...input, developerPortal: undefined }, signal(), { ...opts, read: async (url) => {
    list.push(url);
    if (url === lookup) return { status: 404 };
    if (url === fallback) return { status: 302, location: "/published/metadata" };
    return { status: 200, body: metadata({ code_challenge_methods_supported: [2], scopes_supported: [] }) };
  } });
  assert.deepEqual(list, [lookup, fallback, "https://auth.provider.com/published/metadata"]);
  assert.equal(probe?.discoveryUrl, list[2]);
  assert.equal(probe?.pkceSupported, undefined);
  assert.equal(probe?.scopesSupportedCount, 0);
});

test("wrong issuers and metadata pointing at unverified hosts leave only actual portal data", async () => {
  for (const overrides of [{ issuer: issuer + "/" }, { authorization_endpoint: "https://login.outside.com/oauth" },
    { token_endpoint: "https://auth.provider.com:9443/token" }, { token_endpoint: "https://auth.provider.com/token#fragment" }]) {
    const { probe } = await probeOAuth(input, signal(), { ...opts, read: async (_, __, kind) =>
      kind === "portal" ? { status: 500 } : { status: 200, body: metadata(overrides) } });
    assert.equal(probe?.discoveryUrl, undefined);
    assert.equal(probe?.portalHttpStatus, 500);
  }
});

test("unsafe destinations are rejected on both portal and discovery redirects", async () => {
  const seen: string[] = [];
  const read: PublicProbeReader = async (url, _, kind) => {
    seen.push(url);
    return { status: 302, location: kind === "portal" ? "https://external.com/signin" : "https://127.0.0.1/status" };
  };
  const { probe } = await probeOAuth(input, signal(), { ...opts, read });
  assert.ok(seen.every((url) => url.includes("provider.com")));
  assert.equal(probe?.portalHttpStatus, 302);
  assert.equal(probe?.portalFinalUrl, undefined);
  assert.equal(probe?.discoveryUrl, undefined);
});

test("combined request and redirect budget is six and reserves the declared portal", async () => {
  const seen: string[] = [];
  const { probe } = await probeOAuth(input, signal(), { ...opts, read: async (url, _, kind) => {
    seen.push(url);
    return { status: 307, location: `/${kind}-hop-${seen.length}` };
  } });
  assert.equal(seen.length, 6);
  assert.equal(seen.filter((url) => url.startsWith("https://developer.provider.com")).length, 3);
  assert.equal(probe?.discoveryUrl, undefined);
});

test("unverified issuer hints are ignored and a captured declared-portal result avoids a duplicate request", async () => {
  const seen: string[] = [];
  const { probe } = await probeOAuth(input, signal(), {
    now: () => stamp, portalObservation: () => ({ probedAt: stamp, portalHttpStatus: 401 }),
    read: async (url) => { seen.push(url); return { status: 404 }; },
  });
  assert.deepEqual(probe, { probedAt: stamp, portalHttpStatus: 401 });
  assert.ok(!seen.includes(lookup));
  assert.ok(seen.includes(website + "/.well-known/openid-configuration"));
});

test("probe timeout preserves a portal observation and parent cancellation propagates", async () => {
  const result = await probeOAuth(input, signal(), { ...opts, timeoutMs: 5, read: async (_, abort, kind) => {
    if (kind === "portal") return { status: 200 };
    await setTimeout(500, null, { signal: abort });
    return { status: 200, body: metadata() };
  } });
  assert.equal(result.probe?.portalHttpStatus, 200);
  assert.equal(result.probe?.discoveryUrl, undefined);
  const controller = new AbortController();
  const reason = new Error("Canceled by caller");
  await assert.rejects(probeOAuth(input, controller.signal, { ...opts, read: async () => {
    controller.abort(reason);
    return { status: 200 };
  } }), reason);
});


test("refresh carries forward each previous observation only when it was not repeated", () => {
  const prior = {
    probedAt: "2026-12-01T00:00:00Z",
    discoveryUrl: lookup, issuer, authorizationEndpoint: issuer + "/authorize", tokenEndpoint: issuer + "/token",
    pkceSupported: true, scopesSupportedCount: 10, portalHttpStatus: 403, portalFinalUrl: portal,
  };
  const portalOnly = mergeOAuthProbe(prior, { probedAt: stamp, portalHttpStatus: 200 });
  assert.equal(portalOnly?.issuer, issuer);
  assert.equal(portalOnly?.portalHttpStatus, 200);
  assert.equal(portalOnly?.portalFinalUrl, undefined);
  assert.match(portalOnly?.notes ?? "", /Discovery carried forward from 2026-12-01/);
  assert.equal(mergeOAuthProbe(prior, undefined)?.probedAt, prior.probedAt);
  assert.equal(mergeOAuthProbe(prior, { probedAt: stamp, discoveryUrl: lookup, issuer })?.pkceSupported, undefined);
});

test("Gmail and Drive use Google's published discovery and token hosts", async () => {
  const discovery = "https://accounts.google.com/.well-known/openid-configuration";
  const token = "https://oauth2.googleapis.com/token";
  for (const host of ["mail.google.com", "drive.google.com", "drive.google.com.example.com"]) {
    const seen: string[] = [];
    const { probe } = await probeOAuth({ website: `https://${host}`, setupLinks: [], issuerHints: [] }, signal(), {
      read: async (url) => {
        seen.push(url);
        return { status: 200, body: metadata({
          issuer: "https://accounts.google.com", authorization_endpoint: "https://accounts.google.com/o/oauth2/v2/auth",
          token_endpoint: token,
        }) };
      },
    });
    if (host.endsWith(".example.com")) {
      assert.ok(!seen.includes(discovery));
      assert.equal(probe, undefined);
    } else {
      assert.deepEqual(seen, [discovery]);
      assert.equal(probe?.tokenEndpoint, token);
      assert.equal(probe?.pkceSupported, true);
    }
  }
});
