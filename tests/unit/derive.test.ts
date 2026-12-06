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
  isGranted,
  knownWait,
  providerShort,
  stepDuration,
  titleWait,
  waitWords,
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
  // The provider's own words lead, then the level, so "free review" and "paid lab" never merge into one claim.
  assert.equal(feeLine({ level: "$$", note: "Google charges nothing for verification. The lab is paid." }), "Google charges nothing for verification. Expect hundreds to low thousands a year in total.");
  assert.equal(feeLine({ level: "free", note: "Registering is free. Listing is free." }), "Registering is free.");
  assert.equal(feeLine({ level: "free", note: "" }), "No fees.");
  assert.equal(feeLine({ level: "unknown", note: "Terms are not published" }), "Terms are not published. No reliable price found.");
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

test("D4 an authored submitStepId wins over the title match, and null means no step starts the clock", () => {
  const steps = [
    step({ title: "Create the app", actor: "human" }),
    step({ title: "Request offline_access in the authorization URL", actor: "agent" }),
    step({ title: "Ask Atlassian to review the app", actor: "human" }),
    step({ title: "Use API keys if no partnership", actor: "both" }),
  ];
  const base = guide({ days: null, steps });
  // Without the field, the title match picks the last "request" step: the Jira regression.
  assert.equal(submitStepIndex(base), 1);
  const authored = (submitStepId: string | null) => ({ ...base, production: { ...base.production, submitStepId } });
  assert.equal(submitStepIndex(authored(steps[2].id)), 2);
  // Neon: no step is an application, so nothing starts the day count, not even "Use API keys".
  assert.equal(submitStepIndex(authored(null)), null);
  // An id that names no step is not a reason to guess.
  assert.equal(submitStepIndex(authored("missing")), null);
  // Same-day apps never count, whatever the field says.
  assert.equal(submitStepIndex({ ...guide({ days: { min: 0, max: 0 }, steps }), production: { days: { min: 0, max: 0 }, label: "", gate: "", note: "", submitStepId: steps[2].id } }), null);
});

test("D1b known wait: end-to-end range, else the sum of published stages, never a total", () => {
  const phase = (kind: Guide["phases"][number]["kind"], min: number, max: number) => ({ label: kind, kind, days: { min, max } });
  assert.deepEqual(knownWait(guide({ days: { min: 1, max: 15 } })), { kind: "bounded", days: { min: 1, max: 15 } });
  assert.deepEqual(knownWait(guide({ days: { min: 0, max: 1 } })), { kind: "same-day", days: { min: 0, max: 1 } });
  const gmail = guide({ days: null, phases: [phase("setup", 0, 1), phase("review", 2, 5), phase("review", 14, 42)] });
  assert.deepEqual(knownWait(gmail), { kind: "partly", days: { min: 16, max: 47 }, open: 0 });
  assert.equal(waitWords(knownWait(gmail)), "2 to 7 weeks, then unpublished");
  const withOpen = guide({ days: null, phases: [phase("review", 0, 14), phase("partner", 0, 0)] });
  assert.deepEqual(knownWait(withOpen), { kind: "partly", days: { min: 0, max: 14 }, open: 1 });
  // Setup alone, or only stages with no time, publish nothing.
  assert.deepEqual(knownWait(guide({ days: null, phases: [phase("setup", 0, 1), phase("partner", 0, 0)] })), { kind: "unknown" });
  assert.equal(titleWait(gmail), "2 to 7 weeks of published reviews, no published total");
  assert.equal(titleWait(withOpen), "up to 2 weeks, plus an unpublished step");
});

test("provider names drop parent companies and legal suffixes", () => {
  assert.equal(providerShort({ provider: "Salesforce (Slack)", name: "Slack" }), "Slack");
  assert.equal(providerShort({ provider: "Neon (Databricks)", name: "Neon" }), "Neon");
  assert.equal(providerShort({ provider: "GitHub (Microsoft)", name: "GitHub" }), "GitHub");
  assert.equal(providerShort({ provider: "PandaDoc, Inc.", name: "PandaDoc" }), "PandaDoc");
  assert.equal(providerShort({ provider: "Google", name: "Gmail" }), "Google");
});

test("step durations: short ones fit the row, the rest open with the row, Unknown never shows", () => {
  assert.deepEqual(stepDuration("10 minutes"), { row: "10 minutes", detail: null });
  assert.deepEqual(stepDuration("About 30 minutes"), { row: "About 30 minutes", detail: null });
  assert.deepEqual(stepDuration("1 to 3 days"), { row: "1 to 3 days", detail: null });
  assert.deepEqual(stepDuration("10 min"), { row: "10 minutes", detail: null });
  assert.deepEqual(stepDuration("1 to 2 hr"), { row: "1 to 2 hours", detail: null });
  assert.deepEqual(stepDuration("Google estimates vary by verification type"), { row: null, detail: "Google estimates vary by verification type" });
  assert.deepEqual(stepDuration("Unknown"), { row: null, detail: null });
  assert.deepEqual(stepDuration(undefined), { row: null, detail: null });
  // The submit step's number is the provider's wait, which the wait row already shows.
  assert.deepEqual(stepDuration("1 to 3 weeks", true), { row: null, detail: null });
});

test("requirements the provider grants are told apart from things you can have ready", () => {
  assert.ok(isGranted("Marketplace review and approval"));
  assert.ok(isGranted("Active commercial partnership with Neon"));
  assert.ok(!isGranted("Privacy policy URL"));
  // A security review document is something you prepare, so it stays in the kit.
  assert.ok(!isGranted("Security review documents"));
  // Slack: a test bar you keep up during review is your work, not a grant.
  assert.ok(!isGranted("Install and test on 10 active workspaces and maintain 10 installs during review"));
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
  assert.equal(planSentenceOne([gmail, hubspot, brex]), "Gmail and HubSpot can be live in 2 to 13 weeks. Brex has no published timeline, so apply today and ask for a date.");
  assert.equal(planSentenceOne([slack]), "None of these apps has a review. Your users can connect the day you finish setup.");
  assert.equal(planSentenceOne([brex]), "Brex has no published timeline, so apply today and ask for a date.");
  assert.equal(planSentenceTwo([gmail, slack, hubspot]), "Ship today on Composio's managed OAuth for all three while your own apps clear review. Composio's name appears on the consent screen.");
  assert.equal(planSentenceTwo([gmail, brex]), "Ship today on Composio's managed OAuth for Gmail while your own app clears review. Composio's name appears on the consent screen.");
  assert.equal(planSentenceTwo([brex]), null);

  assert.equal(previewSummary([gmail, slack, hubspot]), "Gmail sets the date. Start it first.");
  assert.equal(previewSummary([gmail, brex]), "Brex has no published timeline. Apply today and ask for a date.");
  assert.equal(planMath([gmail, slack, hubspot]).setsDateTag, "sets the date");
  // With an app that has no end, the longest bounded app only holds the latest known date.
  assert.equal(planMath([gmail, brex]).setsDateTag, "latest known date");
});

test("one dated calculation: a submitted app that ends sooner does not set the date", () => {
  const zendesk = guide({ slug: "zendesk", name: "Zendesk", provider: "Zendesk", days: { min: 7, max: 21 } });
  const quickbooks = guide({ slug: "quickbooks", name: "QuickBooks", provider: "Intuit", days: { min: 7, max: 14 } });
  const submitted: Record<string, number | null> = { zendesk: 0, quickbooks: null };
  const dated = { start: "2026-11-20", today: "2026-12-06", submittedDay: (slug: string) => submitted[slug] ?? null };
  const math = planMath([zendesk, quickbooks], dated);
  assert.equal(math.dates.get("zendesk")!.latest, "2026-12-11");
  assert.equal(math.dates.get("quickbooks")!.latest, "2026-12-20");
  assert.deepEqual(math.order.map((g) => g.slug), ["quickbooks", "zendesk"]);
  assert.equal(math.setsDate?.slug, "quickbooks");
  assert.equal(planSentenceOne([zendesk, quickbooks], dated), "Your own OAuth apps can all be live between 13 Dec and 20 Dec. QuickBooks sets the date, so start it first.");
  // Stateless, Zendesk's longer range would win.
  assert.equal(planMath([zendesk, quickbooks]).setsDate?.slug, "zendesk");
});

test("dated plan sentences: approved apps sit out, and past dates are not quoted as a promise", () => {
  const intercom = guide({ slug: "intercom", name: "Intercom", provider: "Intercom", days: { min: 7, max: 15 } });
  const calendar = guide({ slug: "google-calendar", name: "Google Calendar", provider: "Google", days: { min: 1, max: 15 } });
  const submitted: Record<string, number> = { intercom: 0, "google-calendar": 2 };
  const at = (today: string, approved: string[] = []) => ({
    start: "2026-11-01",
    today,
    submittedDay: (slug: string) => submitted[slug] ?? null,
    approved: (slug: string) => approved.includes(slug),
  });
  assert.equal(planSentenceOne([intercom, calendar], at("2026-12-06")), "Google Calendar and Intercom are past their longest estimates, so ask each for an update.");
  assert.equal(planSentenceOne([intercom, calendar], at("2026-11-10")), "Your own OAuth apps can all be live any day now, and by 18 Nov. Google Calendar sets the date.");
  const approvedOne = planMath([intercom, calendar], at("2026-11-10", ["intercom"]));
  assert.deepEqual(approvedOne.order.map((g) => g.slug), ["google-calendar", "intercom"]);
  assert.equal(approvedOne.setsDate?.slug, "google-calendar");
  assert.equal(planSentenceOne([intercom, calendar], at("2026-11-10", ["intercom", "google-calendar"])), "Intercom and Google Calendar are approved, and nothing else waits on a review.");
});

test("partly known apps lead the plan and say the published stages are not a total", () => {
  const phase = (min: number, max: number) => ({ label: "Review", kind: "review" as const, days: { min, max } });
  const gmail = guide({ slug: "gmail", name: "Gmail", provider: "Google", days: null, phases: [phase(2, 5), phase(14, 42)] });
  const zendesk = guide({ slug: "zendesk", name: "Zendesk", provider: "Zendesk", days: { min: 7, max: 21 } });
  assert.deepEqual(planMath([zendesk, gmail]).order.map((g) => g.slug), ["gmail", "zendesk"]);
  assert.equal(planSentenceOne([gmail]), "Gmail takes at least 2 to 7 weeks and has no published total, so start it first.");
  const slack = guide({ slug: "slack", name: "Slack", provider: "Slack", days: null, phases: [phase(0, 14), phase(0, 70)] });
  assert.equal(planSentenceOne([gmail, slack]), "Start Slack and Gmail today. Neither publishes a total review time, so they set your launch date.");
  assert.equal(previewSummary([zendesk, gmail]), "Gmail takes at least 2 to 7 weeks and has no published total. Start it first.");
  assert.equal(
    verdictSentence({ ...gmail, phases: [phase(2, 5), phase(14, 42), { label: "Assessment", kind: "audit", days: { min: 0, max: 0 } }] }),
    "Your part takes about 30 minutes. Then Google's published reviews take 2 to 7 weeks. One more step has no published time.",
  );
  assert.equal(verdictSentence(gmail), "Your part takes about 30 minutes. Then Google's published reviews take 2 to 7 weeks. Google publishes no total.");
  assert.equal(previewSummary([guide({ days: { min: 0, max: 1 } })]), "No reviews. Your users can connect the day you finish setup.");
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
  // The label never leaks into the sentence; the minutes do the talking.
  assert.equal(yourPartSentence({ label: "Internal test install", minutes: { min: 10, max: 30 } }), "Your part takes 10 to 30 minutes.");
  assert.equal(yourPartSentence({ label: "5 to 15 minutes for credentials", minutes: { min: 5, max: 15 } }), "Your part takes 5 to 15 minutes.");
  assert.equal(yourPartSentence({ label: "Unknown until Neon issues credentials", minutes: { min: 30, max: 60 } }, "Neon"), "Your part takes 30 to 60 minutes once Neon gives you credentials.");
  assert.equal(yourPartSentence({ label: "15 to 30 minutes", minutes: { min: 45, max: 120 } }), "Your part takes 45 minutes to 2 hours.");
  // Same day, but an org owner can still say no: use the provider's own label instead of promising any user.
  assert.equal(
    verdictSentence(guide({ provider: "GitHub (Microsoft)", days: { min: 0, max: 0 }, production: { days: { min: 0, max: 0 }, label: "Immediate for personal authorization", gate: "No GitHub review for personal authorization. A restricted organization needs owner approval.", note: "" } })),
    "Your part takes about 30 minutes. Immediate for personal authorization.",
  );
});

test("wait status covers not submitted, waiting, overdue, partly known, unknown and approved", () => {
  const days = { kind: "bounded" as const, days: { min: 14, max: 90 } };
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
  assert.deepEqual(waitStatus({ kind: "unknown" }, "2026-12-06", 0, "2026-12-18"), { kind: "unknown", day: 12, submitted: "2026-12-06" });
  const partly = { kind: "partly" as const, days: { min: 16, max: 47 }, open: 0 };
  assert.deepEqual(waitStatus(partly, "2026-12-06", 0, "2026-12-18"), { kind: "partly", day: 12, submitted: "2026-12-06", earliest: "2026-12-22", latest: "2027-01-22", past: false });
  // Partly known is never "overdue": the published stages are not the whole wait.
  assert.equal(waitStatus(partly, "2026-12-06", 0, "2027-03-01").kind, "partly");
  // Approval ends the wait, even past the longest estimate.
  assert.deepEqual(waitStatus(days, "2026-12-01", 2, "2027-03-11", true), { kind: "approved", submitted: "2026-12-03" });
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
  // Statements in openQuestions would paste as numbered non-questions.
  const statements = providerEmail(guide({ provider: "PandaDoc, Inc.", openQuestions: ["Lab prices: no official list exists", "Is there a fee?"] }), null);
  assert.ok(!statements.body.includes("no official list"));
  assert.match(statements.body, /^Hello PandaDoc team,/);
  assert.ok(!providerEmail(guide(), null).body.includes("We submitted"));
});
