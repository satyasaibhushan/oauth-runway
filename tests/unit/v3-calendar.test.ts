import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_REDIRECT_URI } from "../../src/lib/config-state";
import { knownWait, planMath, resolveRoute } from "../../src/lib/derive";
import { appCalendarEvents, planCalendarEvents, reviewFollowUpDate, serializeCalendar, type CalendarAppInput } from "../../src/lib/ics";
import { emptyApp } from "../../src/lib/plan-state";
import { routedGuide, savedGuide } from "./v3-guide-fixture";

function input(route?: string): CalendarAppInput {
  const active = resolveRoute(routedGuide(), route);
  return {
    active, app: { ...emptyApp("gmail"), auth: "custom", route: active.routeId },
    config: { appName: "Example app", appDomain: "", redirectUri: DEFAULT_REDIRECT_URI },
    submittedDate: null, guideUrl: "https://runway.com/g/gmail",
  };
}
const stamp = "2026-12-06T03:04:05.456Z";

test("calendar date vectors for test consent, pending review and dated approval", () => {
  const send = input();
  send.testConsent = { date: "2026-12-01", repeat: true };
  send.submittedDate = "2026-12-02";
  send.app.review = { status: "waiting", date: send.submittedDate };
  const bounded = appCalendarEvents(send, "2026-12-06");
  assert.deepEqual(bounded.map(({ kind, start }) => [kind, start.value]), [["test-expiry", "2026-12-08"], ["review-follow-up", "2026-12-13"]]);
  assert.equal(bounded[0].repeatDays, 7);
  assert.equal(bounded[1].repeatDays, undefined);
  send.app.auth = "managed";
  assert.deepEqual(appCalendarEvents(send, "2026-12-06"), [bounded[1]]);
  send.app.auth = "custom";
  const unknown = input("restricted-server");
  unknown.submittedDate = send.submittedDate;
  unknown.app.review = send.app.review;
  const checkIn = appCalendarEvents(unknown, "2026-12-06");
  assert.equal(checkIn[0].start.value, "2026-12-05");
  assert.match(checkIn[0].summary, /Follow-up due/);
  assert.match(checkIn[0].description, /personal reminder/);
  unknown.app.review = { status: "approved", date: "2026-12-01" };
  const renewal = appCalendarEvents(unknown, "2026-12-06");
  assert.equal(renewal[0].start.value, "2027-11-01");
  assert.match(renewal[0].summary, /recertification and CASA/);
  unknown.app.review = { status: "approved", date: null };
  assert.deepEqual(appCalendarEvents(unknown, "2026-12-06"), []);
  unknown.app.review = { status: "changes_requested", date: "2026-12-03" };
  assert.deepEqual(appCalendarEvents(unknown, "2026-12-06"), []);
  assert.equal(reviewFollowUpDate({ kind: "bounded", days: { min: 0, max: 1.01 } }, "2026-12-02"), "2026-12-05");
  assert.equal(reviewFollowUpDate(knownWait(unknown.active), "9999-12-31"), "");
  assert.equal(reviewFollowUpDate(knownWait(unknown.active), "2026-02-29"), "");
});

test("plan calendar uses the dated projection and labels a mixed forecast as a known estimate", () => {
  const send = input();
  const unknownGuide = savedGuide("quickbooks");
  const unknown = { ...input(), active: resolveRoute(unknownGuide), app: emptyApp(unknownGuide.slug) };
  const today = "2026-12-06";
  const dated = { today, start: today, submittedDay: () => null };
  const math = planMath([send.active.base, unknownGuide], dated);
  const url = "https://runway.com/plan?a=gmail,quickbooks";
  const events = planCalendarEvents([send, unknown], math, today, url);
  const aggregate = events.filter(({ uid }) => uid.startsWith("plan."));
  assert.equal(aggregate.length, 2);
  assert.deepEqual(aggregate.map(({ start }) => start.value), ["2026-12-08", "2026-12-16"]);
  assert.match(aggregate[1].summary, /Latest known estimate/);
  assert.match(aggregate[1].description, /QuickBooks/);
  assert.equal(aggregate[1].url, url);
  const reordered = planCalendarEvents([unknown, send], math, today, url);
  assert.deepEqual(reordered.map(({ uid }) => uid), events.map(({ uid }) => uid));
  const overdue = planMath([send.active.base], { ...dated, start: "2026-11-01", submittedDay: () => 0 });
  assert.equal(planCalendarEvents([send], overdue, today, url).length, 0);
});

test("RFC 5545 text escaping and folding preserve UTF-8 octets and stable identifiers", () => {
  const send = input();
  send.config.appName = "組織 📮 ".repeat(28).trim();
  send.active.route!.testModeWarning!.detail = "One, two; C:\\path\r\nnext\rline\u0001";
  send.guideUrl = "https://runway.com/ガイド?q=日本語";
  send.testConsent = { date: "2026-12-01", repeat: true };
  const [event] = appCalendarEvents(send, "2026-12-06");
  const file = serializeCalendar([event, event, { ...event, uid: "invalid", start: { type: "date", value: "2026-12-32" } }], stamp);
  assert.ok(file.endsWith("END:VCALENDAR\r\n"));
  assert.ok(!/[^\r]\n/.test(file));
  assert.equal((file.match(/BEGIN:VEVENT/g) ?? []).length, 1);
  assert.ok(file.split("\r\n").every((line) => Buffer.byteLength(line) <= 75));
  assert.ok(file.includes("\r\n "));
  const unfolded = file.replace(/\r\n /g, "");
  assert.match(unfolded, /^UID:gmail.send-only.custom.test-expiry@oauth\.bhushan\.fun\r$/m);
  assert.match(unfolded, /^DTSTAMP:20261206T030405Z\r$/m);
  assert.match(unfolded, /^DTSTART;VALUE=DATE:20261208\r$/m);
  assert.ok(unfolded.includes("DESCRIPTION:One\\, two\\; C:\\\\path\\nnext\\nline"));
  assert.ok(unfolded.includes("SUMMARY:" + send.config.appName));
  assert.match(unfolded, /URL:https:\/\/runway.com\/%/);
  assert.match(unfolded, /RRULE:FREQ=DAILY;INTERVAL=7/);
  assert.doesNotMatch(unfolded, /DTEND|METHOD|ATTENDEE/);
  send.testConsent.date = "2026-12-02";
  assert.equal(appCalendarEvents(send, "2026-12-06")[0].uid, event.uid);
  assert.throws(() => serializeCalendar([event], "2026-12-06T08:30:00+05:30"), RangeError);
  const utc = serializeCalendar([{ ...event, url: "https://user@example.com", start: { type: "utc", value: stamp } }], stamp);
  assert.match(utc, /DTSTART:20261206T030405Z/);
  assert.doesNotMatch(utc, /RRULE|URL:/);
});
