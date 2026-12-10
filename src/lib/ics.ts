import { APP_NAME_PLACEHOLDER, type AppConfig } from "@/lib/config-state";
import { calendarDay, deadlineRange, isIsoDate, knownWait, submitStepIndex, type ActiveGuide, type KnownWait, type PlanMath } from "@/lib/derive";
import { Instant } from "@/lib/guide-schema";
import { planAuth, type PlanApp } from "@/lib/plan-state";

export type CalendarKind = "test-expiry" | "review-follow-up" | "renewal" | "launch-window";
export type CalendarEvent = {
  uid: string;
  kind: CalendarKind;
  start: { type: "date"; value: string } | { type: "utc"; value: string };
  summary: string;
  description: string;
  url?: string;
  repeatDays?: number;
};

export type CalendarAppInput = {
  active: ActiveGuide;
  app: PlanApp;
  config: AppConfig;
  submittedDate: string | null;
  guideUrl: string;
  testConsent?: { date: string; repeat: boolean };
};

export const CALENDAR_MIME = "text/calendar;charset=utf-8";

function identity(input: CalendarAppInput): string {
  return `${input.active.base.slug}.${input.active.routeId}.custom`;
}

function marker(
  id: string, kind: CalendarKind, date: string | null, summary: string, description: string, url: string, repeatDays?: number,
): CalendarEvent[] {
  return date ? [{ uid: `${id}@oauth.bhushan.fun`, kind, start: { type: "date", value: date }, summary, description, url, repeatDays }] : [];
}

export function reviewFollowUpDate(wait: KnownWait, submittedDate: string): string {
  const range = deadlineRange(wait);
  return calendarDay(submittedDate, range ? Math.ceil(range.max) + 1 : 3) ?? "";
}

export function appCalendarEvents(input: CalendarAppInput, today: string): CalendarEvent[] {
  if (!isIsoDate(today)) return [];
  const { active, app, config, submittedDate, guideUrl, testConsent } = input;
  const id = identity(input);
  const appName = `${config.appName || APP_NAME_PLACEHOLDER} / ${active.base.name}`;
  const warning = active.route?.testModeWarning;
  const expires = warning?.expiresAfterDays;
  const renewal = active.route?.renewal;
  const auth = planAuth(active, app).mode;
  const events: CalendarEvent[] = [];

  if (app.review.status === "approved") {
    if (renewal && app.review.date) {
      const name = { recertification: "recertification", casa: "CASA", both: "recertification and CASA" }[renewal];
      events.push(...marker(`${id}.renewal`, "renewal", calendarDay(app.review.date, 335), `${appName}: prepare ${name}`,
        "This planning reminder is 30 days before a 365-day cycle. Check the renewal schedule that applies to this approval.", guideUrl));
    }
    return events;
  }
  if (expires && testConsent && auth === "custom" && testConsent.date <= today) {
    events.push(...marker(`${id}.test-expiry`, "test-expiry", calendarDay(testConsent.date, expires), `${appName}: reauthorize your test connection`,
      `${warning.detail} Reauthorize the test connection. Replace this reminder after leaving Testing mode.`, guideUrl,
      testConsent.repeat ? expires : undefined));
  }
  const hasReview = active.production.reviewRequired ?? submitStepIndex(active) !== null;
  if (hasReview && app.review.status === "waiting" && isIsoDate(submittedDate)) {
    const wait = knownWait(active);
    const date = reviewFollowUpDate(wait, submittedDate);
    const detail = deadlineRange(wait)
      ? "Follow up with the provider. This reminder is set one day after the upper published estimate."
      : "Check in with the provider. The three-day personal reminder sets no provider response deadline.";
    events.push(...marker(`${id}.review-follow-up`, "review-follow-up", date, `${appName}: ${date < today ? "Follow-up due" : "review follow-up"}`,
      detail, guideUrl));
  }
  return events.sort(compareEvents);
}

/** FNV-1a over UTF-8, using the unsigned 64-bit result as lowercase hexadecimal. */
function fnv64(text: string): string {
  let hash = BigInt("0xcbf29ce484222325");
  for (const octet of new TextEncoder().encode(text)) hash = BigInt.asUintN(64, (hash ^ BigInt(octet)) * BigInt("0x100000001b3"));
  return hash.toString(16).padStart(16, "0");
}

const compareEvents = (a: CalendarEvent, b: CalendarEvent) =>
  a.start.value.localeCompare(b.start.value) || a.uid.localeCompare(b.uid);

export function planCalendarEvents(inputs: CalendarAppInput[], math: PlanMath, today: string, planUrl: string): CalendarEvent[] {
  const events = inputs.flatMap((input) => appCalendarEvents(input, today));
  for (const input of inputs) {
    const slug = input.active.base.slug;
    const dates = math.dates.get(slug);
    const wait = math.wait.get(slug);
    if (math.unresolved.some((guide) => guide.slug === slug) || !dates?.earliest || !dates.latest || dates.latest < today || !wait || wait.kind !== "bounded" ||
        dates.approved || dates.status === "changes_requested") continue;
    const id = `${identity(input)}.launch-window`;
    const summary = `${input.config.appName || APP_NAME_PLACEHOLDER} / ${input.active.base.name}: review estimate`;
    const description = dates.submitted ? "Estimate based on the recorded submission." : "Estimate assumes setup and review start today.";
    if (dates.earliest !== dates.latest) events.push(...marker(`${id}.earliest`, "launch-window", dates.earliest, `${summary} begins`, description, planUrl));
    events.push(...marker(`${id}.latest`, "launch-window", dates.latest, summary, description, planUrl));
  }
  const { forecast, unresolved } = math;
  if (forecast && forecast.latest >= today && math.setsDate) {
    const id = `plan.${fnv64(inputs.map(identity).sort().join(","))}.launch-window`;
    const summary = unresolved.length ? "Latest known estimate" : "Estimated launch window";
    const description = unresolved.length ? `No end-to-end estimate for ${unresolved.map(({ name }) => name).join(", ")}.`
      : "Based on the available end-to-end estimates and recorded submissions.";
    if (forecast.earliest !== forecast.latest) events.push(...marker(`${id}.earliest`, "launch-window", forecast.earliest, `${summary} begins`, description, planUrl));
    events.push(...marker(`${id}.latest`, "launch-window", forecast.latest, summary, description, planUrl));
  }
  return [...new Map(events.map((event) => [event.uid, event])).values()].sort(compareEvents);
}

function utc(value: string): string | null {
  if (!Instant.safeParse(value).success || !isIsoDate(value.slice(0, 10))) return null;
  const stamp = new Date(value);
  return Number.isFinite(stamp.getTime()) ? stamp.toISOString().replace(/[-:]|\.\d{3}/g, "") : null;
}

function text(value: string): string {
  return value.replace(/\r\n?/g, "\n").replace(/[\x00-\x09\x0B-\x1F]/g, "")
    .replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");
}

function calendarUrl(value: string | undefined): string | null {
  if (!value || /[\p{Cc}\s\\]/u.test(value) || !/^https?:\/\//i.test(value)) return null;
  try {
    const url = new URL(value);
    return url.username || url.password || /^https?:\/\/[^/?#]*@/i.test(value) ? null : url.href;
  } catch {
    return null;
  }
}

function fold(line: string): string {
  const encoder = new TextEncoder();
  let width = 0;
  let result = "";
  for (const point of line) {
    const size = encoder.encode(point).length;
    if (width + size > 75) {
      result += "\r\n ";
      width = 1;
    }
    result += point;
    width += size;
  }
  return result;
}

export function serializeCalendar(events: CalendarEvent[], stamp: string): string {
  const printedStamp = utc(stamp);
  if (!printedStamp) throw new RangeError("Expected a valid UTC calendar timestamp.");
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//OAuth Runway//Launch Plan//EN", "CALSCALE:GREGORIAN"];
  const seen = new Set<string>();
  for (const event of events) {
    if (!event.uid || seen.has(event.uid)) continue;
    const { type, value } = event.start;
    const start = type === "date" ? (isIsoDate(value) && value.replaceAll("-", "")) : utc(value);
    if (!start) continue;
    seen.add(event.uid);
    lines.push("BEGIN:VEVENT", `UID:${text(event.uid)}`, `DTSTAMP:${printedStamp}`,
      `DTSTART${type === "date" ? ";VALUE=DATE" : ""}:${start}`,
      `SUMMARY:${text(event.summary)}`, `DESCRIPTION:${text(event.description)}`);
    const url = calendarUrl(event.url);
    if (url) lines.push(`URL:${url}`);
    if (type === "date" && event.kind === "test-expiry" && Number.isSafeInteger(event.repeatDays) && event.repeatDays! > 0) {
      lines.push(`RRULE:FREQ=DAILY;INTERVAL=${event.repeatDays}`);
    }
    lines.push("END:VEVENT");
  }
  return lines.concat("END:VCALENDAR").map(fold).join("\r\n") + "\r\n";
}
