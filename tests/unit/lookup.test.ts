import assert from "node:assert/strict";
import { test } from "node:test";
import { POST } from "../../src/app/api/generate/route";
import type { GenerateEvent } from "../../src/lib/generate/events";
import { resolveLookup, type LookupGuide } from "../../src/lib/lookup";

const guides: LookupGuide[] = [
  { slug: "google-drive", name: "Google Drive", provider: "Google", website: "https://drive.google.com", developerPortal: "https://console.cloud.google.com" },
  { slug: "google-calendar", name: "Google Calendar", provider: "Google", website: "https://calendar.google.com", developerPortal: "https://console.cloud.google.com" },
  { slug: "gmail", name: "Gmail", provider: "Google", website: "https://mail.google.com" },
  { slug: "outlook", name: "Outlook", provider: "Microsoft", website: "https://outlook.com" },
  { slug: "microsoft-teams", name: "Microsoft Teams", provider: "Microsoft", website: "https://www.microsoft.com/microsoft-teams" },
  { slug: "onedrive", name: "OneDrive", provider: "Microsoft", website: "https://www.microsoft.com/microsoft-365/onedrive/online-cloud-storage" },
  { slug: "jira", name: "Jira", website: "https://www.atlassian.com/software/jira" },
  {
    slug: "confluence", name: "Confluence", website: "https://www.atlassian.com/software/confluence",
    knownHosts: ["my-confluence.atlassian.net"], aliases: ["Atlassian Wiki"],
  },
];

test("full product hosts distinguish sibling apps", () => {
  for (const [query, slug] of [
    ["drive.google.com", "google-drive"],
    ["  HTTPS://CALENDAR.GOOGLE.COM/calendar/u/0?hl=en#agenda  ", "google-calendar"],
    ["mail.google.com/mail/u/0", "gmail"],
    ["outlook.office.com", "outlook"],
    ["my-confluence.atlassian.net", "confluence"],
  ]) assert.deepEqual(resolveLookup(query, guides), { kind: "match", slug });
});

test("the most specific stored path disambiguates a shared host", () => {
  assert.deepEqual(resolveLookup("atlassian.com/software/jira/features", guides), { kind: "match", slug: "jira" });
  assert.deepEqual(resolveLookup("https://www.microsoft.com/microsoft-teams", guides), { kind: "match", slug: "microsoft-teams" });
  assert.deepEqual(resolveLookup("atlassian.com/software/jira-service-management", guides), {
    kind: "ambiguous", candidates: ["confluence", "jira"],
  });
  assert.deepEqual(resolveLookup("console.cloud.google.com", guides), {
    kind: "ambiguous", candidates: ["google-calendar", "google-drive"],
  });
  assert.deepEqual(resolveLookup("apps.example.com/team/calendar/setup", [
    { slug: "team", name: "Team", website: "https://apps.example.com/team" },
    { slug: "team-calendar", name: "Team Calendar", website: "https://apps.example.com/team/calendar" },
  ]), { kind: "match", slug: "team-calendar" });
});

test("exact names, slugs and aliases precede conservative word completion", () => {
  for (const query of ["GOOGLE-DRIVE", "Google   Drive", "Drive", "google driv"]) {
    assert.deepEqual(resolveLookup(query, guides), { kind: "match", slug: "google-drive" });
  }
  assert.deepEqual(resolveLookup("Google Mail", guides), { kind: "match", slug: "gmail" });
  assert.deepEqual(resolveLookup("Atlassian Wiki", guides), { kind: "match", slug: "confluence" });
  assert.deepEqual(resolveLookup("Google", guides), { kind: "ambiguous", candidates: ["gmail", "google-calendar", "google-drive"] });
  assert.deepEqual(resolveLookup("Google", [guides[0]]), { kind: "none", query: "Google" });
  assert.deepEqual(resolveLookup("Microsoft", guides), { kind: "ambiguous", candidates: ["microsoft-teams", "outlook"] });
});

test("unknown products, unrecognized subdomains and misleading URLs stay unmatched", () => {
  for (const query of ["Google Docs", "docs.google.com", "drive.google.com.other.dev", "https://drive.google.com@other.dev"]) {
    assert.deepEqual(resolveLookup(query, guides), { kind: "none", query });
  }
  assert.deepEqual(resolveLookup("drive.google.com", [guides[2]]), { kind: "none", query: "drive.google.com" });
});

test("the generation endpoint resolves saved guides by path and reports ambiguous hosts", async (t) => {
  const originalProvider = process.env.LLM_PROVIDER;
  process.env.LLM_PROVIDER = "disabled-for-test";
  t.after(() => {
    if (originalProvider === undefined) delete process.env.LLM_PROVIDER;
    else process.env.LLM_PROVIDER = originalProvider;
  });

  async function events(query: string) {
    const response = POST(new Request("http://localhost/api/generate", {
      method: "POST", body: JSON.stringify({ query }),
    }));
    return (await response.text()).split("\n").filter((line) => line.startsWith("data: "))
      .map((line) => JSON.parse(line.slice(6)) as GenerateEvent);
  }
  for (const [query, slug] of [
    ["drive.google.com", "google-drive"],
    ["calendar.google.com", "google-calendar"],
    ["mail.google.com", "gmail"],
    ["outlook.office.com", "outlook"],
    ["Microsoft Outlook", "outlook"],
    ["https://www.atlassian.com/software/confluence/?ref=private#notes", "confluence"],
  ]) {
    const stream = await events(query);
    const done = stream.at(-1);
    assert.ok(done?.type === "done");
    assert.equal(done.slug, slug);
  }
  const stream = await events("console.cloud.google.com");
  const error = stream.at(-1);
  assert.ok(error?.type === "error");
  assert.equal(error.retryable, false);
  assert.ok(error.candidates?.includes("google-drive"));
  assert.ok(error.candidates?.includes("google-calendar"));
});
