import assert from "node:assert/strict";
import { test } from "node:test";
import { spectrumCards } from "../../src/components/home/flagships";
import { appIconPath } from "../../src/components/runway/icon-path";
import { computeFindings } from "../../src/lib/findings";
import { listGuides } from "../../src/lib/guides";
import { resolveRoute } from "../../src/lib/derive";
import {
  DEFAULT_QUERY, GATE, directoryParams, filterApps, homeStats, parseDirectoryQuery, researchSuggestions, resultLine, searchApps, setupCaveat, sortApps, toHomeApp,
  type HomeApp,
} from "../../src/lib/home";
import { routedGuide, savedGuide } from "./v3-guide-fixture";

const guides = listGuides().map((entry) => entry.guide);
const apps = guides.map((guide) => toHomeApp(guide));
const findings = computeFindings(guides);
const stats = homeStats(findings);
const slugs = (list: HomeApp[]) => list.map((app) => app.slug);

test("the stats strip and the pill counts are the findings, and the rows agree with them", () => {
  assert.equal(stats.total, findings.total);
  assert.equal(stats.gates.reduce((sum, gate) => sum + gate.count, 0), findings.total);
  assert.deepEqual(stats.gates.map((gate) => gate.difficulty), ["instant", "self-serve", "reviewed", "audited", "partner-gated"]);
  assert.equal(stats.byFilter.all, apps.length);
  for (const gate of ["none", "reviewed", "audited", "partner"] as const) {
    assert.equal(stats.byFilter[gate], filterApps(apps, { gate, managed: false, q: "" }).length, gate);
  }
  assert.equal(stats.byFilter.none, findings.gates.instant + findings.gates["self-serve"]);
  assert.equal(stats.managed, filterApps(apps, { gate: "all", managed: true, q: "" }).length);
  assert.deepEqual(stats.lines.map((line) => line.value), [
    findings.total, stats.byFilter.none, findings.managed.all, findings.timing.unknown + findings.timing.partial,
  ]);
});

test("a stat with nothing to count is dropped, and one app reads in the singular", () => {
  const github = savedGuide("github");
  const only = homeStats(computeFindings([github]));
  assert.deepEqual(only.lines.map((line) => `${line.value} ${line.label}`), ["1 app", "1 needs no review", "1 has Composio managed auth"]);
});

test("a setup that cannot start today keeps its minutes and names the prerequisite", () => {
  const neon = apps.find((app) => app.slug === "neon")!;
  assert.equal(neon.setup.start, "unbounded");
  assert.equal(neon.setup.text, "30 to 60 min");
  assert.match(neon.setup.prerequisite ?? "", /partnership/);
  assert.equal(setupCaveat("unbounded"), "after access is granted");
  assert.equal(setupCaveat("conditional"), "once the prerequisite is met");
  assert.equal(setupCaveat("immediate"), null);
  const github = apps.find((app) => app.slug === "github")!;
  assert.equal(github.setup.start, "immediate");
  assert.equal(github.setup.prerequisite, undefined);
});

test("rows read the default route: gate, timing words and managed auth", () => {
  const guide = routedGuide();
  const app = toHomeApp(guide);
  assert.equal(app.difficulty, "reviewed");
  assert.equal(GATE[app.difficulty].label, "Reviewed");
  assert.deepEqual(app.timing, { kind: "bounded", text: guide.routes![0].production!.label, maxDays: 10 });
  assert.equal(app.managed, true);
  assert.equal(app.moreRoutes, 1);
  guide.routes![0].managedEligible = false;
  assert.equal(toHomeApp(guide).managed, false);
  guide.composio = { ...guide.composio, managedOAuth: null };
  assert.equal(toHomeApp(guide).managed, null);
});

test("filters combine with AND, and the text filter reads name, provider, slug, category and host", () => {
  const managedReviewed = filterApps(apps, { gate: "reviewed", managed: true, q: "" });
  assert.ok(managedReviewed.length > 0);
  assert.ok(managedReviewed.every((app) => app.difficulty === "reviewed" && app.managed === true));
  assert.ok(slugs(filterApps(apps, { gate: "all", managed: false, q: "  GOOGLE " })).includes("gmail"));
  assert.deepEqual(slugs(filterApps(apps, { gate: "all", managed: false, q: "microsoft-teams" })), ["microsoft-teams"]);
  assert.ok(slugs(filterApps(apps, { gate: "all", managed: false, q: "atlassian.com" })).includes("jira"));
  assert.deepEqual(filterApps(apps, { gate: "audited", managed: false, q: "no such app" }), []);
});

test("unpublished waits sort last in both wait orders and blocked setups sort last by setup", () => {
  const row = (slug: string, maxDays: number | null, maxMinutes = 10, start: HomeApp["setup"]["start"] = "immediate"): HomeApp => ({
    ...apps[0], slug, name: slug, timing: { kind: maxDays === null ? "unknown" : "bounded", text: "", maxDays }, setup: { text: "", maxMinutes, start },
  });
  const list = [row("b-unknown", null, 5), row("d-long", 42, 60), row("a-unknown", null, 20, "unbounded"), row("c-short", 1, 30)];
  assert.deepEqual(slugs(sortApps(list, "az")), ["a-unknown", "b-unknown", "c-short", "d-long"]);
  assert.deepEqual(slugs(sortApps(list, "shortest")), ["c-short", "d-long", "a-unknown", "b-unknown"]);
  assert.deepEqual(slugs(sortApps(list, "longest")), ["d-long", "c-short", "a-unknown", "b-unknown"]);
  assert.deepEqual(slugs(sortApps(list, "setup")), ["b-unknown", "c-short", "d-long", "a-unknown"]);
});

test("directory state survives the URL and a plain list has a plain URL", () => {
  assert.equal(directoryParams(DEFAULT_QUERY), "");
  const query = { gate: "reviewed", managed: true, q: " goo ", sort: "setup" } as const;
  assert.equal(directoryParams(query), "gate=reviewed&managed=1&q=goo&sort=setup");
  assert.deepEqual(parseDirectoryQuery({ gate: "reviewed", managed: "1", q: "goo", sort: "setup" }), { ...query, q: "goo" });
  assert.deepEqual(parseDirectoryQuery({ gate: "nope", managed: "yes", sort: ["longest", "az"], q: undefined }), { ...DEFAULT_QUERY, sort: "longest" });
  assert.equal(resultLine(40, { gate: "reviewed", managed: false, q: "" }), "40 apps, reviewed");
  assert.equal(resultLine(1, { gate: "none", managed: true, q: " goo " }), "1 app, no review, Composio managed, matching goo");
  assert.equal(resultLine(107, DEFAULT_QUERY), "107 apps");
});

test("search ranks the library and always ends with a research offer", () => {
  assert.deepEqual(searchApps("   ", apps), { heading: "In the library", apps: [], research: null });

  const typed = searchApps("gmai", apps);
  assert.equal(typed.apps[0].slug, "gmail");
  assert.deepEqual(typed.research, { label: '"gmai"', query: "gmai" });

  const prefix = searchApps("goo", apps);
  assert.ok(prefix.apps.length <= 6);
  assert.ok(prefix.apps.every((app) => app.name.toLowerCase().includes("goo") || app.provider.toLowerCase().includes("goo")));
  assert.ok(prefix.apps[0].name.startsWith("Goo"));

  assert.ok(slugs(searchApps("microsoft", apps).apps).includes("outlook"));
  assert.equal(searchApps("SLACK", apps).apps[0].slug, "slack");
  // An alias the resolver knows still finds its app, and typed letters never read as a question.
  assert.equal(searchApps("google mail", apps).apps[0].slug, "gmail");
  assert.equal(prefix.heading, "In the library");

  const missing = searchApps("zzz no such app", apps);
  assert.deepEqual(missing.apps, []);
  assert.deepEqual(missing.research, { label: '"zzz no such app"', query: "zzz no such app" });
});

test("a pasted URL resolves to its app and is researched by host", () => {
  const known = searchApps("https://mail.google.com/mail/u/0", apps);
  assert.equal(known.apps[0].slug, "gmail");
  assert.deepEqual(known.research, { label: "mail.google.com", query: "mail.google.com" });

  const unknown = searchApps("https://www.attio.com/pricing", apps);
  assert.deepEqual(unknown.apps, []);
  assert.deepEqual(unknown.research, { label: "attio.com", query: "attio.com" });

  const shared = searchApps("console.cloud.google.com", apps);
  assert.equal(shared.heading, "Did you mean");
  assert.ok(shared.apps.length > 1);
});

test("suggestions under the search bar are apps the library does not cover", () => {
  assert.deepEqual(researchSuggestions(["Gmail", "attio.com", "pipedrive.com", "Loom", "slack", "PostHog", "Plaid"], apps), ["attio.com", "Loom", "PostHog"]);
});

test("spectrum cards run from no review to a partner program and read from the guides", () => {
  const cards = spectrumCards(guides);
  assert.deepEqual(cards.map((card) => card.slug), ["github", "linear", "hubspot", "slack", "gmail", "spotify"]);
  assert.deepEqual(cards.map((card) => GATE[card.difficulty].tone), ["instant", "instant", "wait", "wait", "wall", "wall"]);
  for (const card of cards) {
    const guide = guides.find((item) => item.slug === card.slug)!;
    assert.equal(card.href, `/g/${card.slug}?route=${new URL(card.href, "https://runway.com").searchParams.get("route")}`, card.slug);
    assert.ok(guide.routes!.some((item) => item.id === new URL(card.href, "https://runway.com").searchParams.get("route")), card.slug);
    assert.equal(resolveRoute(guide, new URL(card.href, "https://runway.com").searchParams.get("route")!).difficulty, card.difficulty, card.slug);
    assert.ok(card.reason.length > 0 && !card.reason.endsWith("."), card.slug);
    assert.ok(card.chips.length > 0 && card.chips.length <= 2, card.slug);
    for (const chip of card.chips) {
      const route = new URL(chip.href, "https://runway.com").searchParams.get("route");
      if (route) assert.ok(guide.routes!.some((item) => item.id === route), `${card.slug} ${route}`);
    }
  }
  // A stage figure is a cited number with an open end. Only a route with no cited stage at all reads as unpublished.
  assert.deepEqual(cards.map((card) => [card.figure, card.cited]), [
    ["Same day", true], ["Same day", true], ["10 business days+", true], ["No published ETA", false], ["6 weeks + CASA", true], ["Partner + 6 weeks", true],
  ]);
  assert.equal(new Set(cards.map((card) => card.figure)).size, 5);
  assert.deepEqual(cards.find((card) => card.slug === "spotify")!.chips.at(-1), { label: "AI use prohibited", tone: "wall", href: "/g/spotify?route=extended-quota" });
  assert.equal(cards.find((card) => card.slug === "spotify")!.managed, false);
  assert.equal(cards.find((card) => card.slug === "gmail")!.managed, true);
});

test("every flagship has a brand mark, with local marks for the brands the icon package dropped", () => {
  for (const card of spectrumCards(guides)) assert.ok(appIconPath(guides.find((guide) => guide.slug === card.slug)!), card.slug);
  for (const slug of ["slack", "salesforce", "canva", "pandadoc"]) {
    const guide = guides.find((item) => item.slug === slug)!;
    assert.match(appIconPath(guide) ?? "", /^M[\d.\s-]/, slug);
  }
});

test("a flagship the library lacks drops out, and a missing route falls back to the default one", () => {
  const github = savedGuide("github");
  github.routes = github.routes!.filter((route) => route.id === "personal-oauth");
  const cards = spectrumCards([github]);
  assert.deepEqual(cards.map((card) => card.slug), ["github"]);
  assert.deepEqual(cards[0].chips.map((chip) => chip.label), ["Personal OAuth"]);
  assert.equal(cards[0].figure, "Same day");
});
