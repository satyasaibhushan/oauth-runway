import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import {
  attemptStepIndex,
  composioShortcutIndex,
  effortSentence,
  feeLine,
  firstSentence,
  guidePrompt,
  kitKinds,
  orderedShortcuts,
  planKit,
  planMath,
  planPrompt,
  planSentenceOne,
  planSentenceTwo,
  planEffortSentence,
  previewSummary,
  providerEmail,
  stepPrompt,
  submitStepIndex,
  verdictSentence,
  yourPartSentence,
  waitBucket,
  waitStatus,
} from "../../src/lib/derive";
import type { Guide } from "../../src/lib/guide-schema";
import { listGuides } from "../../src/lib/guides";

const fixture = (name: string) => JSON.parse(readFileSync(path.join("tests/fixtures/guides", `${name}.json`), "utf8")) as Guide;

type StepInput = Pick<Guide["steps"][number], "title" | "actor">;
const step = ({ title, actor }: StepInput): Guide["steps"][number] => ({
  id: title.toLowerCase().replace(/\W+/g, "-"),
  title,
  actor,
  detail: `${title} detail.`,
  evidence: { status: "sourced", sourceIds: ["s1"] },
});

function guide(overrides: Partial<Guide> & { days?: { min: number; max: number } | null } = {}): Guide {
  const { days = { min: 14, max: 90 }, ...rest } = overrides;
  return {
    slug: "demo",
    name: "Demo",
    provider: "Acme",
    website: "https://demo.example",
    category: "Test",
    composio: { managedOAuth: null },
    summary: "A demo.",
    difficulty: "reviewed",
    devReady: { minutes: { min: 15, max: 45 }, label: "About 30 minutes", note: "" },
    production: { days, label: "", gate: "Provider review of the app.", note: "" },
    cost: { level: "free", note: "" },
    phases: [],
    steps: [step({ title: "Create the app", actor: "human" }), step({ title: "Write the manifest", actor: "agent" }), step({ title: "Submit for review", actor: "both" })],
    requirements: [],
    blockers: [],
    nuances: [],
    shortcuts: [],
    scopes: [],
    handoff: { agentCan: [], humanMust: [] },
    attempt: { performed: false, summary: "", steps: [] },
    sources: [{ id: "s1", title: "Docs", url: "https://demo.example/docs", retrieved: "2026-12-01", kind: "official-docs" }],
    openQuestions: [],
    meta: { generatedBy: "agent-batch", model: "x", lastChecked: "2026-12-05", reviewed: false },
    ...rest,
  };
}

test("D1 wait buckets split on 1, 14 and 42 days, null is none", () => {
  assert.equal(waitBucket(null), "none");
  assert.equal(waitBucket({ min: 0, max: 0 }), "same-day");
  assert.equal(waitBucket({ min: 0, max: 1 }), "same-day");
  assert.equal(waitBucket({ min: 1, max: 14 }), "two-weeks");
  assert.equal(waitBucket({ min: 14, max: 42 }), "six-weeks");
  assert.equal(waitBucket({ min: 14, max: 43 }), "longer");
});

test("D3 fee words carry the first sentence of the note, keeping abbreviations and prices intact", () => {
  assert.equal(firstSentence("Google charges nothing. The lab costs $3.50 a day."), "Google charges nothing.");
  assert.equal(firstSentence("Fees vary, e.g. a lab may charge more. Ask first."), "Fees vary, e.g. a lab may charge more.");
  assert.equal(feeLine({ level: "$$", note: "The audit is paid. It recurs." }), "Hundreds to low thousands. The audit is paid.");
  assert.equal(feeLine({ level: "free", note: "" }), "No fees");
});

test("D4 submit step: last submit verb wins, then a gate word on a non-agent step, else null", () => {
  assert.equal(submitStepIndex(guide()), 2);
  const ruleTwo = guide({ steps: [step({ title: "Create", actor: "human" }), step({ title: "Pass the security review", actor: "both" }), step({ title: "Check approval docs", actor: "agent" })] });
  assert.equal(submitStepIndex(ruleTwo), 1);
  const none = guide({ steps: [step({ title: "Create", actor: "human" }), step({ title: "Build", actor: "agent" }), step({ title: "Ship", actor: "human" })] });
  assert.equal(submitStepIndex(none), null);
  // Same-day apps have no clock to start.
  assert.equal(submitStepIndex(guide({ days: { min: 0, max: 1 } })), null);
  // An unknown wait still has a submit step.
  assert.equal(submitStepIndex(guide({ days: null })), 2);
});

test("D4 submit step snapshot for every guide with a wait", () => {
  const file = path.join("tests/unit/fixtures/submit-steps.json");
  const actual: Record<string, string | null> = {};
  for (const { guide: entry } of listGuides()) {
    if (waitBucket(entry.production.days) === "same-day") continue;
    const index = submitStepIndex(entry);
    actual[entry.slug] = index === null ? null : `${index + 1}. ${entry.steps[index].title}`;
  }
  if (process.env.UPDATE_SNAPSHOTS === "1" || !existsSync(file)) {
    writeFileSync(file, `${JSON.stringify(actual, null, 2)}\n`);
    return;
  }
  const expected = JSON.parse(readFileSync(file, "utf8")) as Record<string, string | null>;
  assert.deepEqual(actual, expected, "Submit steps changed. Read the diff, then rerun with UPDATE_SNAPSHOTS=1 to accept it.");
});

test("D5 kit kinds classify requirement labels, one label can match several", () => {
  assert.deepEqual(kitKinds("Privacy policy on the homepage domain covering Google user data"), ["privacy"]);
  assert.deepEqual(kitKinds("Verified domain for homepage and authorized domains"), ["domain"]);
  assert.deepEqual(kitKinds("Demo video of the end-to-end flow"), ["video"]);
  assert.deepEqual(kitKinds("CASA security assessment and Letter of Validation, renewed yearly"), ["security"]);
  assert.deepEqual(kitKinds("Privacy policy and terms of service URLs"), ["privacy", "terms"]);
  assert.deepEqual(kitKinds("Accept the terms of service page"), []);
  assert.deepEqual(kitKinds("App logo, name and homepage that match the brand"), ["branding"]);
  assert.deepEqual(kitKinds("Logo use needs approval before launch"), []);
  assert.deepEqual(kitKinds("Test account credentials for the reviewer"), ["reviewer"]);
  assert.deepEqual(kitKinds("Support email and help article"), ["support"]);
});

test("D5 plan kit is the union across apps in bit order, with each app's own text", () => {
  const a = guide({ slug: "a", name: "A", requirements: [{ label: "Demo video", when: "always", evidence: { status: "sourced", sourceIds: [] } }] });
  const b = guide({
    slug: "b",
    name: "B",
    requirements: [
      { label: "Screencast of the flow", when: "public apps", evidence: { status: "sourced", sourceIds: [] } },
      { label: "Privacy policy URL", when: "always", evidence: { status: "sourced", sourceIds: [] } },
    ],
  });
  const kit = planKit([a, b]);
  assert.deepEqual(kit.map((line) => line.kind), ["privacy", "video"]);
  assert.deepEqual(kit[1].needs.map((need) => `${need.slug}:${need.label}:${need.when}`), ["a:Demo video:always", "b:Screencast of the flow:public apps"]);
});

test("D7 Composio shortcut is found by title or detail and ordered first", () => {
  const item = (title: string, detail = "") => ({ title, detail, evidence: { status: "sourced" as const, sourceIds: [] } });
  const g = guide({ shortcuts: [item("Send-only"), item("Managed app", "Composio runs one."), item("Internal")] });
  assert.equal(composioShortcutIndex(g), 1);
  assert.deepEqual(orderedShortcuts(g).map((entry) => entry.index), [1, 0, 2]);
  assert.equal(composioShortcutIndex(guide()), null);
});

test("D8 attempt step is the first tested step", () => {
  const gmail = fixture("gmail");
  const index = attemptStepIndex(gmail);
  assert.equal(index === null ? null : gmail.steps[index].evidence.status, index === null ? null : "tested");
  assert.equal(attemptStepIndex(guide()), null);
});

test("D9 plan math: unknown first, then longest wait, then same day; range and date setter", () => {
  const gmail = guide({ slug: "gmail", name: "Gmail", provider: "Google", days: { min: 14, max: 90 }, composio: { managedOAuth: true } });
  const hubspot = guide({ slug: "hubspot", name: "HubSpot", provider: "HubSpot", days: { min: 14, max: 60 }, composio: { managedOAuth: true } });
  const slack = guide({ slug: "slack", name: "Slack", provider: "Slack", days: { min: 0, max: 1 }, composio: { managedOAuth: true } });
  const brex = guide({ slug: "brex", name: "Brex", provider: "Brex", days: null });

  const math = planMath([slack, gmail, brex, hubspot]);
  assert.deepEqual(math.order.map((g) => g.slug), ["brex", "gmail", "hubspot", "slack"]);
  assert.deepEqual(math.range, { min: 14, max: 90 });
  assert.equal(math.setsDate?.slug, "gmail");
  assert.equal(math.counts.total, 12);

  assert.equal(planSentenceOne([gmail, slack, hubspot]), "Your own OAuth apps can all be live in 2 to 13 weeks. Gmail sets the date, so start it first.");
  assert.equal(planSentenceOne([gmail, hubspot, brex]), "Gmail and HubSpot can be live in 2 to 13 weeks. Brex publishes no timeline, so apply today and ask for a date.");
  assert.equal(planSentenceOne([slack]), "None of these apps has a review. Your users can connect the day you finish setup.");
  assert.equal(planSentenceOne([brex]), "Brex publishes no timeline, so apply today and ask for a date.");
  assert.equal(planSentenceTwo([gmail, slack, hubspot]), "Your users can connect today through Composio's apps for all three, with Composio's name on the consent screen.");
  assert.equal(planSentenceTwo([gmail, brex]), "Your users can connect today through Composio's app for Gmail, with Composio's name on the consent screen.");
  assert.equal(planSentenceTwo([brex]), null);

  assert.equal(previewSummary([gmail, slack, hubspot]), "Gmail sets the date. Start it first.");
  assert.equal(previewSummary([gmail, brex]), "Brex publishes no timeline. Apply today and ask for a date.");
  assert.equal(previewSummary([slack]), "No reviews. Your users can connect the day you finish setup.");
});

test("effort sentences count actors", () => {
  assert.equal(effortSentence({ agent: 1, both: 4, human: 3, total: 8 }), "8 steps: your agent can do 1 alone and prepare 4 more. 3 need you.");
  assert.equal(effortSentence({ agent: 0, both: 2, human: 1, total: 3 }), "3 steps: your agent can prepare 2. 1 needs you.");
  assert.equal(planEffortSentence({ agent: 4, both: 10, human: 7, total: 21 }), "21 steps. Your agent can do 4 alone and prepare 10 more. 7 need you.");
});

test("verdict sentence has three cases", () => {
  assert.equal(verdictSentence(guide({ provider: "Google" })), "Your part takes about 30 minutes. Then Google takes 2 to 13 weeks.");
  assert.equal(
    verdictSentence(guide({ days: { min: 0, max: 0 }, devReady: { minutes: { min: 10, max: 30 }, label: "About 20 minutes.", note: "" } })),
    "Your part takes about 20 minutes. There is no review, so any user can connect the same day.",
  );
  assert.equal(verdictSentence(guide({ provider: "Brex", days: null })), "Your part takes about 30 minutes. Brex publishes no timeline for the approval that follows.");
  // Labels that are not durations: a prerequisite, or what the minutes cover.
  assert.equal(
    yourPartSentence({ label: "Tenant provisioning comes first", minutes: { min: 60, max: 120 } }),
    "Tenant provisioning comes first. After that, your part takes 1 to 2 hours.",
  );
  assert.equal(yourPartSentence({ label: "Internal test install", minutes: { min: 10, max: 30 } }), "Your part takes 10 to 30 minutes (internal test install).");
});

test("wait status covers not submitted, waiting, overdue and unknown", () => {
  const days = { min: 14, max: 90 };
  assert.deepEqual(waitStatus(days, null, null, "2026-12-18"), { kind: "not-submitted" });
  assert.deepEqual(waitStatus(days, "2026-12-06", 0, "2026-12-18"), {
    kind: "waiting",
    day: 12,
    submitted: "2026-12-06",
    earliest: "2026-12-20",
    latest: "2027-03-06",
  });
  const late = waitStatus(days, "2026-12-01", 2, "2027-03-11");
  assert.equal(late.kind, "overdue");
  assert.equal(late.kind === "overdue" && late.overBy, 8);
  assert.deepEqual(waitStatus(null, "2026-12-06", 0, "2026-12-18"), { kind: "unknown", day: 12, submitted: "2026-12-06" });
});

test("D10 step prompt leaves out missing lines", () => {
  const g = guide();
  const full = { ...g.steps[2], agentCan: "Draft the form.", humanMust: "Press submit." };
  assert.equal(
    stepPrompt(g, full, "https://x.test/"),
    'I am setting up an OAuth app for Demo. Do this step: "Submit for review".\n\nSubmit for review detail.\n\nYour part: Draft the form.\nStop before this, and tell me what to do: Press submit.\n\nFull guide: https://x.test/api/guides/demo.md',
  );
  assert.ok(!stepPrompt(g, g.steps[0], "https://x.test").includes("Your part"));
});

test("D11 guide and plan prompts list done steps and the rules once", () => {
  const g = guide();
  const prompt = guidePrompt(g, 0b101, "https://x.test");
  assert.match(prompt, /^Follow this OAuth setup guide for Demo: https:\/\/x\.test\/api\/guides\/demo\.md\nSteps already done: 1, 3\./);
  assert.match(guidePrompt(g, 0, "https://x.test"), /Steps already done: none\./);
  const plan = planPrompt([{ guide: g, done: 0 }, { guide: { ...g, slug: "b", name: "B" }, done: 1 }], "https://x.test");
  assert.equal(plan.match(/Never sign in/g)?.length, 1);
  assert.equal(plan.match(/Follow this OAuth setup guide/g)?.length, 2);
});

test("D12 provider email adds the submit date and open questions", () => {
  const email = providerEmail(guide({ openQuestions: ["Does the review overlap the audit?"] }), "2026-12-06");
  assert.equal(email.subject, "Demo OAuth app approval: timeline");
  assert.match(email.body, /need approval for: Provider review of the app\.\nWe submitted on 6 Dec 2026\./);
  assert.match(email.body, /3\. Does the review overlap the audit\?/);
  assert.ok(!providerEmail(guide(), null).body.includes("We submitted"));
});
