import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";
import { buildArtifact, type ArtifactContext, type ArtifactId } from "../../src/lib/artifacts";
import { DEFAULT_REDIRECT_URI } from "../../src/lib/config-state";
import { resolveRoute } from "../../src/lib/derive";
import { highlight, placeholderCount } from "../../src/lib/highlight";
import { listGuides } from "../../src/lib/guides";
import { emptyApp } from "../../src/lib/plan-state";
import { readScope, routedGuide, savedGuide, sendScope } from "./v3-guide-fixture";

// Credential placeholders and callback follow the documented v3.1 REST request.
const documentedOAuthRequest = {
  toolkit: { slug: "notion" },
  auth_config: {
    type: "use_custom_auth", authScheme: "OAUTH2", name: "Notion",
    credentials: {
      client_id: "YOUR_CLIENT_ID", client_secret: "YOUR_CLIENT_SECRET",
      oauth_redirect_uri: "https://backend.composio.dev/api/v3/toolkits/auth/callback",
    },
  },
};

const yaml = createRequire(import.meta.url)("js-yaml") as { load(text: string): unknown };

function context(active = resolveRoute(routedGuide())): ArtifactContext {
  return {
    active, app: { ...emptyApp(active.base.slug), route: active.routeId, auth: "custom" },
    origin: "https://runway.com", today: "2026-12-16", submittedDate: null,
    config: { appName: "Example app", appDomain: "example.com", redirectUri: DEFAULT_REDIRECT_URI },
  };
}

function available(id: ArtifactId, ctx: ArtifactContext) {
  const output = buildArtifact(id, ctx);
  if (!output.available) assert.fail(output.reason);
  return output;
}

test("Slack manifest serializes the exact bot and user shapes as YAML", () => {
  const guide = savedGuide("slack");
  const internal = available("slack-manifest", context(resolveRoute(guide)));
  assert.deepEqual((yaml.load(internal.text) as { oauth_config: unknown }).oauth_config, {
    redirect_urls: [DEFAULT_REDIRECT_URI], scopes: { bot: guide.routes!.find((route) => route.default)!.scopes },
  });
  // The legacy guide without authored routes offers the minimal bot template.
  delete guide.routes;
  const ctx = context(resolveRoute(guide));
  ctx.config.appName = "Example \"app\"";
  const bot = available("slack-manifest", ctx);
  const base = {
    display_information: { name: ctx.config.appName, description: "Slack integration for example.com" },
    oauth_config: { redirect_urls: [DEFAULT_REDIRECT_URI], scopes: { bot: ["chat:write"] } },
    settings: { org_deploy_enabled: false, socket_mode_enabled: false },
    features: { bot_user: { display_name: ctx.config.appName, always_online: false } },
  };
  assert.deepEqual(yaml.load(bot.text), base);
  assert.equal(bot.filename, "slack-manifest.yaml");
  guide.routes = [{
    id: "composio-user", label: "User app", summary: "Use approved workspace access.", scopes: ["search:read", "chat:write"], slackToken: "user",
  }];
  ctx.active = resolveRoute(guide);
  const user = available("slack-manifest", ctx);
  const { features, ...fields } = base;
  assert.ok(features);
  assert.deepEqual(yaml.load(user.text), { ...fields, oauth_config: { redirect_urls: [DEFAULT_REDIRECT_URI], scopes: { user: ["search:read", "chat:write"] } } });
  guide.routes[0].slackToken = "bot";
  assert.equal(buildArtifact("slack-manifest", resolveContext()).available, false);
  guide.routes[0].scopes = ["chat:write"];
  ctx.config.appName = "X".repeat(36);
  assert.equal(buildArtifact("slack-manifest", resolveContext()).available, false);
  ctx.config.appName = "Example app";
  ctx.config.redirectUri = "http://localhost:3000/Callback";
  assert.equal(buildArtifact("slack-manifest", resolveContext()).available, false);
  function resolveContext(): ArtifactContext {
    return { ...ctx, active: resolveRoute(guide) };
  }
});

test("Composio requests scope exactly and serialize complete custom and managed request bodies", () => {
  const ctx = context();
  const custom = available("composio-auth-config", ctx);
  const request = {
    toolkitSlug: "GMAIL", mode: "custom", appName: "Example app", appDomain: "example.com",
    providerRedirectUri: DEFAULT_REDIRECT_URI, scopeSelection: { kind: "selected", scopes: [sendScope] },
    requestBody: {
      toolkit: { slug: "GMAIL" },
      auth_config: {
        type: "use_custom_auth", authScheme: "OAUTH2", name: "Example app", credentials: {
          client_id: "YOUR_CLIENT_ID", client_secret: "YOUR_CLIENT_SECRET", oauth_redirect_uri: DEFAULT_REDIRECT_URI, scopes: sendScope,
        },
      },
    },
  };
  assert.equal(custom.text, JSON.stringify(request, null, 2) + "\n");
  ctx.app.auth = "managed";
  const managed = JSON.parse(available("composio-auth-config", ctx).text);
  assert.deepEqual(managed, { ...request, mode: "managed", requestBody: {
    toolkit: { slug: "GMAIL" }, auth_config: { type: "use_composio_managed_auth", name: "Example app", credentials: { scopes: sendScope } },
  } });
  ctx.active.base.composio.managedScopes = [readScope];
  assert.equal(JSON.parse(available("composio-auth-config", ctx).text).requestBody, null);
  ctx.app.auth = "custom";
  ctx.active.base.composio.customScopes = undefined;
  assert.equal(JSON.parse(available("composio-auth-config", ctx).text).requestBody, null);
});

test("custom OAuth body matches the documented Composio v3.1 REST example", () => {
  const notion = savedGuide("notion");
  notion.composio.slug = documentedOAuthRequest.toolkit.slug;
  const ctx = context(resolveRoute(notion, "default"));
  ctx.config.appName = "Notion";
  ctx.config.redirectUri = documentedOAuthRequest.auth_config.credentials.oauth_redirect_uri;
  ctx.legacyScopeChoice = { kind: "toolkit-defaults" };
  const artifact = available("composio-auth-config", ctx);
  assert.ok(artifact.requestBody);
  assert.deepEqual(JSON.parse(artifact.requestBody), documentedOAuthRequest);
});

test("blank app names stay visible as placeholders", () => {
  const ctx = context(resolveRoute(savedGuide("slack")));
  ctx.config.appName = " ";
  const manifest = available("slack-manifest", ctx);
  assert.deepEqual((yaml.load(manifest.text) as { display_information: { name: string } }).display_information.name, "[your app name]");
  assert.equal(placeholderCount(manifest.text), 1);
  assert.ok(highlight(manifest.text, manifest.mime, []).flat().some(({ kind, text }) => kind === "empty" && text === "[your app name]"));
  ctx.active = resolveRoute(savedGuide("gmail"), "send-only");
  assert.match(available("demo-video-shotlist", ctx).text, /^# Demo for \[your app name\]/);
});

test("Composio handoffs exist for all saved guides and preserve PandaDoc's toolkit scheme", () => {
  const guides = listGuides();
  assert.equal(guides.length, 107);
  for (const { guide } of guides) {
    const result = JSON.parse(available("composio-auth-config", context(resolveRoute(guide))).text);
    assert.equal(result.toolkitSlug, guide.composio.slug ?? null);
    if (guide.slug === "pandadoc") {
      assert.deepEqual(result.requestBody, { toolkit: { slug: "PANDADOC" }, auth_config: {
        type: "use_custom_auth", authScheme: "API_KEY", name: "Example app", credentials: {},
      } });
      assert.deepEqual(result.scopeSelection, { kind: "not-applicable", scopes: [] });
      assert.equal(guide.composio.managedOAuth, false);
    }
  }
});

test("legacy candidates require confirmation and an empty explicit request never selects defaults", () => {
  const guide = routedGuide();
  const ctx = context(resolveRoute(guide, "default"));
  assert.equal(JSON.parse(available("composio-auth-config", ctx).text).requestBody, null);
  ctx.legacyScopeChoice = { kind: "selected", scopes: [sendScope] };
  assert.equal(JSON.parse(available("composio-auth-config", ctx).text).requestBody.auth_config.credentials.scopes, sendScope);
  ctx.legacyScopeChoice = { kind: "selected", scopes: [sendScope.toUpperCase()] };
  assert.equal(JSON.parse(available("composio-auth-config", ctx).text).requestBody, null);
  ctx.legacyScopeChoice = { kind: "toolkit-defaults" };
  assert.equal(JSON.parse(available("composio-auth-config", ctx).text).requestBody.auth_config.credentials.scopes, undefined);
  guide.routes![0].scopes = [];
  const zero = context(resolveRoute(guide));
  zero.legacyScopeChoice = { kind: "toolkit-defaults" };
  assert.equal(JSON.parse(available("composio-auth-config", zero).text).requestBody, null);
});

test("authorization preview preserves unrelated params and uses verified endpoints and PKCE", () => {
  const ctx = context();
  ctx.config.redirectUri = "https://EXAMPLE.com/Callback?after=%2FApp";
  const artifact = available("oauth-auth-url", ctx);
  assert.equal(artifact.href, undefined);
  const url = new URL(artifact.text);
  assert.deepEqual([...url.searchParams], [
    ["prompt", "consent"], ["response_type", "code"], ["client_id", "YOUR_CLIENT_ID"], ["redirect_uri", ctx.config.redirectUri],
    ["scope", sendScope], ["state", "YOUR_RANDOM_STATE"], ["code_challenge", "YOUR_S256_CODE_CHALLENGE"], ["code_challenge_method", "S256"],
  ]);
  ctx.active.base.oauthProbe!.pkceSupported = undefined;
  assert.match(available("oauth-auth-url", ctx).notes!.join(" "), /Verify PKCE/);
  ctx.active.base.routes![0].scopes = [];
  ctx.active = resolveRoute(ctx.active.base);
  assert.equal(new URL(available("oauth-auth-url", ctx).text).searchParams.has("scope"), false);
  ctx.app.auth = "managed";
  assert.equal(buildArtifact("oauth-auth-url", ctx).available, false);
});

test("Limited Use clause, shot list and scope justification follow the active Gmail request", () => {
  const ctx = context();
  ctx.config.appName = "Example [Mail]";
  assert.equal(available("google-limited-use-privacy", ctx).text,
    "Example \\[Mail\\]'s use and transfer of information received from Google APIs follows the [Google API Services User Data Policy](https://developers.google.com/terms/api-services-user-data-policy), including its Limited Use requirements.\n");
  const demo = available("demo-video-shotlist", ctx);
  assert.equal(demo.text.match(/^\d\./gm)!.length, 5);
  assert.match(demo.text, /consent screen language to English and demonstrate every distinct consent workflow/);
  assert.match(demo.text, /https:\/\/support.google.com\/cloud\/answer\/13804565/);
  assert.ok(demo.text.includes(sendScope));
  assert.ok(!demo.text.includes(readScope));
  const justification = available("scope-justifications", ctx);
  assert.match(justification.text, /Send a message composed by the user/);
  assert.match(justification.text, /no mailbox-read scope/);
  assert.match(justification.text, /\[describe actual retention and processing\]/);
  assert.ok(!justification.text.includes(readScope));
});

test("review email switches actions by decision and includes the recorded upper estimate when overdue", () => {
  const ctx = context();
  assert.equal(buildArtifact("provider-eta-email", ctx).available, false);
  ctx.active = resolveRoute(routedGuide(), "restricted-server");
  const asking = available("provider-eta-email", ctx);
  assert.match(asking.text, /Subject: Example app \/ Gmail OAuth review: timeline/);
  assert.match(asking.href!, /^mailto:review@google.com\?subject=Example%20app/);
  ctx.active = resolveRoute(routedGuide());
  ctx.submittedDate = "2026-12-02";
  ctx.app.review = { status: "waiting", date: ctx.submittedDate };
  const pending = available("provider-eta-email", ctx);
  assert.match(pending.text, /14 days have elapsed. The upper estimate was 2026-12-12/);
  ctx.app.review = { status: "approved", date: "2026-12-15" };
  assert.equal(buildArtifact("provider-eta-email", ctx).available, false);
});

test("handoffs include current config, exact unchecked work and the route permalink", () => {
  const ctx = context();
  const teammate = available("teammate-handoff", ctx);
  assert.match(teammate.text, /Owner: devops/);
  assert.match(teammate.text, /Verify ownership of example.com/);
  ctx.app.done = 1;
  ctx.app.review = { status: "changes_requested", date: "2026-12-05", note: "Check [scope]." };
  const agent = available("coding-agent-handoff", ctx);
  assert.match(agent.text, /Google limits model data use/);
  assert.match(agent.text, /register|create-client/);
  assert.doesNotMatch(agent.text, /^- pick-scopes|^- casa /m);
  assert.match(agent.text, /Review: changes requested on 2026-12-05/);
  assert.match(agent.text, /Scope mismatch/);
  assert.ok(agent.text.endsWith("https://runway.com/api/guides/gmail.md?route=send-only\n"));
  assert.deepEqual(agent, available("coding-agent-handoff", ctx));
  ctx.config.redirectUri = "javascript:alert(1)";
  assert.equal(buildArtifact("coding-agent-handoff", ctx).available, false);
});
