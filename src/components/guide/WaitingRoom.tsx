"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { calendarDay, daysBetween, isIsoDate, managedAvailable, orderedShortcuts, providerShort, resolvePointer, shortDate } from "@/lib/derive";
import { appCalendarEvents, CALENDAR_MIME, reviewFollowUpDate, serializeCalendar, type CalendarEvent } from "@/lib/ics";
import { requirementReadiness } from "@/lib/plan-state";
import { Citations, CopyControl, downloadFile, Sheet, SourceLinks, Tag } from "./GuideUI";
import { RequirementCheck } from "./RequirementCheck";
import { ReviewFields, StageFacts } from "./Triage";
import { RENEWAL } from "./workbench-data";
import { useWorkbench } from "./WorkbenchState";
import styles from "./workbench.module.css";

function Day({ date }: { date: string }) {
  const { today } = useWorkbench();
  return <time dateTime={date}>{shortDate(date, today)}</time>;
}

function useLocalValue(key: string) {
  const [entry, setEntry] = useState({ key: "", value: "" });
  useEffect(() => {
    let value = "";
    try { value = localStorage.getItem(key) ?? ""; } catch { /* The form still works in memory. */ }
    setEntry({ key, value });
  }, [key]);
  const value = entry.key === key ? entry.value : "";
  return [value, (next: string) => {
    setEntry({ key, value: next });
    try { if (next) localStorage.setItem(key, next); else localStorage.removeItem(key); } catch { /* Keep the in-memory value. */ }
  }] as const;
}

function DateForm({ label, button, min, max, initial, note, onSave, onCancel }: {
  label: string; button: string; min?: string; max: string; initial: string; note?: string;
  onSave: (date: string, note: string) => void; onCancel?: () => void;
}) {
  const [date, setDate] = useState(initial);
  const [message, setMessage] = useState(note ?? "");
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const timer = requestAnimationFrame(() => input.current?.focus());
    return () => cancelAnimationFrame(timer);
  }, []);
  const validNote = [...message].length <= 160 && !/[\p{Cc}\u2028\u2029]/u.test(message);
  return (
    <form className={styles.inlineForm} onSubmit={(event) => {
      event.preventDefault();
      if (isIsoDate(date) && date <= max && (!min || date >= min) && validNote) onSave(date, message);
    }}>
      <div className={styles.actions}>
        <label className={styles.field}><span>{label}</span>
          <input ref={input} type="date" value={date} min={min} max={max} required onChange={(event) => setDate(event.target.value)} />
        </label>
        {note !== undefined && <label className={styles.field}><span>Note (optional)</span>
          <input value={message} maxLength={320} aria-invalid={!validNote} onChange={(event) => setMessage(event.target.value)} />
        </label>}
        <button type="submit" className={styles.primary} disabled={!validNote}>{button}</button>
        {onCancel && <button type="button" className={styles.secondary} onClick={onCancel}>Cancel</button>}
      </div>
      {note !== undefined && <p className={styles.small}>{validNote ? "Anyone with the status link can read this note." : "Use up to 160 characters on one line."}</p>}
    </form>
  );
}

function CalendarButton({ events, renewal }: { events: CalendarEvent[]; renewal?: boolean }) {
  const { guide } = useWorkbench();
  return (
    <button type="button" className={styles.secondary} disabled={!events.length}
      title={!events.length ? "Nothing to remind you about yet" : undefined}
      onClick={() => downloadFile(`${guide.slug}-reminders.ics`, CALENDAR_MIME, serializeCalendar(events, new Date().toISOString()))}>
      {renewal ? "Download renewal (.ics)" : "Download reminders (.ics)"}
    </button>
  );
}

function Bridge({ consent, setConsent, repeat, setRepeat }: {
  consent: string; setConsent: (value: string) => void; repeat: boolean; setRepeat: (value: boolean) => void;
}) {
  const { guide, active, today } = useWorkbench();
  const eligible = managedAvailable(active);
  const shortcuts = orderedShortcuts(guide).filter(({ shortcut }) => !/managed.*(?:app|oauth)|composio.*managed/i.test(shortcut.title)).slice(0, 2);
  const warning = active.route?.testModeWarning;
  const expiry = consent && warning?.expiresAfterDays ? calendarDay(consent, warning.expiresAfterDays) : null;
  const remaining = expiry ? daysBetween(today, expiry) : null;
  const [edit, setEdit] = useState(false);
  if (!eligible && !shortcuts.length && !warning) return null;
  return (
    <section className={styles.bridge} data-tone={eligible ? "instant" : undefined}>
      <h3>Keep shipping while you wait</h3>
      {eligible ? (
        <>
          <p>{active.route?.managedBridgeNote ?? `Connect through Composio’s ${guide.name} app while your own app is under review.`}</p>
          <button type="button" className={styles.secondary} onClick={() => document.getElementById("guide-auth-managed")?.focus()}>Use managed auth now</button>
        </>
      ) : shortcuts.map(({ index, shortcut }) => (
        <p key={index}><strong>{shortcut.title}.</strong> {shortcut.detail}<Citations sources={guide.sources} ids={shortcut.evidence.sourceIds} /></p>
      ))}
      {warning && <div className={styles.testWarning} data-tone={remaining !== null && remaining < 2 ? "wall" : "wait"}>
        <Tag tone={remaining !== null && remaining < 2 ? "wall" : "wait"}>◷ Testing</Tag>
        <p><strong>{warning.label}.</strong> {warning.detail}</p>
        {expiry && remaining !== null && (
          <p>{remaining < 0 ? <>Test tokens expired on <Day date={expiry} />. Reauthorize each test user.</> :
            <>Test tokens {remaining === 0 ? "expire today" : `expire in ${remaining} ${remaining === 1 ? "day" : "days"}`} on <Day date={expiry} />.</>}</p>
        )}
        {warning.expiresAfterDays && (
          <button type="button" className={styles.textButton} aria-expanded={edit || Boolean(consent)} onClick={() => {
            if (consent) document.getElementById("test-consent-date")?.focus();
            else setEdit(!edit);
          }}>{consent ? "Edit test authorization date" : "Set the date you authorized"}</button>
        )}
        {(edit || consent) && (
          <div className={styles.actions}>
            <label className={styles.field}><span>Test consent date</span>
              <input id="test-consent-date" type="date" max={today} value={consent} onChange={(event) => {
                const value = event.target.value;
                if (!value || (isIsoDate(value) && value <= today)) setConsent(value);
              }} />
            </label>
            {consent && <label className={styles.checkLine}><input type="checkbox" checked={repeat} onChange={(event) => setRepeat(event.target.checked)} />
              Repeat every {warning.expiresAfterDays} days</label>}
          </div>
        )}
      </div>}
    </section>
  );
}

function recoveryOptions(active: ReturnType<typeof useWorkbench>["active"]) {
  const reasons = active.base.rejectionReasons;
  if (!reasons?.length) return active.base.blockers.flatMap((item, index) => item.whatToDo ? [{
    id: `blocker-${index}`, symptom: item.title, cause: item.detail, fix: item.whatToDo, stepId: undefined,
    evidence: resolvePointer(active.base, item.whatToDoFrom)?.evidence ?? item.evidence,
  }] : []);
  return reasons.filter(({ stepId }) => !stepId || active.steps.some(({ step }) => step.id === stepId));
}

function Recovery({ options, selected, onSelect, onSave, onCancel }: {
  options: ReturnType<typeof recoveryOptions>; selected: string; onSelect: (id: string) => void;
  onSave: (date: string, note: string) => void; onCancel: () => void;
}) {
  const { guide, app, active, submitIndex, today, submitted, act, openArtifact } = useWorkbench();
  const reason = options.find(({ id }) => id === selected);
  const linked = active.steps.find(({ step }) => step.id === reason?.stepId);
  const decision = app.review.status === "changes_requested" ? app.review : null;
  function reopen() {
    if (!linked || linked.index === submitIndex) return;
    act({ type: "toggleStep", index: linked.index, checked: false });
    const step = document.getElementById(`step-${linked.step.id}`);
    const parent = step?.closest("details");
    if (parent) parent.open = true;
    step?.querySelector<HTMLButtonElement>("button")?.focus();
  }

  return (
    <section className={styles.recovery} data-tone="wall" aria-label="Reviewer asked for changes">
      <h3>Reviewer asked for changes</h3>
      <fieldset className={styles.reasons}>
        <legend>What did the reviewer say?</legend>
        {options.map((item) => (
          <label key={item.id} className={styles.checkLine}><input type="radio" name="review-reason" checked={selected === item.id}
            onChange={() => onSelect(item.id)} />{item.symptom}</label>
        ))}
        <label className={styles.checkLine}><input type="radio" name="review-reason" checked={!reason} onChange={() => onSelect("")} />Something else</label>
      </fieldset>
      {reason ? (
        <div className={styles.causeFix}>
          <p><strong>Cause.</strong> {reason.cause}</p>
          <p><strong>Fix.</strong> {reason.fix}</p>
          <div className={styles.links}><SourceLinks sources={guide.sources} ids={reason.evidence?.sourceIds} /></div>
          {linked && linked.index !== submitIndex && <button type="button" className={styles.secondary} onClick={reopen}>Reopen step: {linked.step.title}</button>}
        </div>
      ) : <button type="button" className={styles.textButton} onClick={() => openArtifact("coding-agent-handoff")}>Open Coding Agent Handoff</button>}
      <DateForm label="Reply received on" button="Save changes requested" min={submitted ?? undefined} max={today}
        initial={decision?.date ?? today} note={decision?.note ?? ""} onSave={onSave} onCancel={onCancel} />
    </section>
  );
}

function Cutover({ events, followOn, followOnComplete, onLiveChange }: {
  events: CalendarEvent[]; followOn: ReactNode; followOnComplete: boolean; onLiveChange: (live: boolean) => void;
}) {
  const { active, app, guide, today, submitted, act, openArtifact } = useWorkbench();
  const approval = app.review.status === "approved" ? app.review : null;
  const [checked, setChecked] = useLocalValue(`runway.cutover.${guide.slug}.${active.routeId}.${approval?.date ?? submitted}`);
  const [editing, setEditing] = useState(false);
  const cutover = [
    ...(managedAvailable(active) ? [{ id: "switch", label: "Switch the Composio auth config to your verified OAuth client." }] : []),
    { id: "production", label: guide.provider.startsWith("Google") ? "Move the consent screen from Testing to In production." : "Enable the approved app for production in the provider console." },
    { id: "credentials", label: "Configure your verified production client ID and store its secret in your production secret store." },
    { id: "connect", label: "Connect an eligible external account and run the first production connection test." },
  ];
  const selected = checked.split(",");
  const live = followOnComplete && cutover.every(({ id }) => selected.includes(id));
  const renewal = active.route?.renewal;
  const event = events.find(({ kind }) => kind === "renewal");
  const owner = active.production.decisionOwner ?? providerShort(guide);
  useEffect(() => onLiveChange(live), [live, onLiveChange]);

  return (
    <section id="waiting-room" className={styles.waitRoom} data-tone="instant" data-approved>
      <div className={styles.split}>
        <h2 id="review-status-title" tabIndex={-1}><span aria-hidden="true">✓</span> Approved by {owner}</h2>
        {approval?.date && submitted && <Tag tone="instant">{daysBetween(submitted, approval.date)} days in review</Tag>}
      </div>
      {approval?.date && <p>Approved on <Day date={approval.date} />.</p>}
      <h3>{live ? "Live" : "Go-live cutover"}</h3>
      {live && <p>Your users connect through your own app.</p>}
      {followOn}
      <ul className={styles.cutover}>
        {cutover.map(({ id, label }) => (
          <li key={id}>
            <label className={styles.checkLine}><input type="checkbox" checked={selected.includes(id)} onChange={(e) => setChecked(
              (e.target.checked ? [...selected, id] : selected.filter((value) => value !== id)).filter(Boolean).join(","),
            )} />{label}</label>
          </li>
        ))}
      </ul>
      {managedAvailable(active) && <button type="button" className={styles.textButton} onClick={() => openArtifact("composio-auth-config")}>Open Composio Auth Config</button>}
      {renewal && <div className={styles.renewal}>
        <h3>{RENEWAL[renewal]}</h3>
        {event ? (
          <><p>Prepare by <Day date={event.start.value} />. Check the renewal schedule for your approval.</p><CalendarButton events={[event]} renewal /></>
        ) : <p>Enter the approval date to set a renewal reminder.</p>}
      </div>}
      {editing || (renewal && !approval?.date) ? (
        <DateForm label={approval?.date ? "Approved on" : "When was it approved?"} button="Save approval" initial={approval?.date ?? today}
          min={submitted ?? undefined} max={today} note={approval?.note ?? ""} onCancel={approval?.date ? () => setEditing(false) : undefined}
          onSave={(date, note) => { act({ type: "markApproved", date, note }); setEditing(false); }} />
      ) : <button type="button" className={styles.textButton} onClick={() => setEditing(true)}>Edit approval</button>}
      <button type="button" className={styles.textButton} onClick={() => act({ type: "clearDecision" })}>Clear approval</button>
    </section>
  );
}

export function WaitingRoom({ followOn, followOnComplete, onLiveChange }: {
  followOn: ReactNode; followOnComplete: boolean; onLiveChange: (live: boolean) => void;
}) {
  const { active, guide, app, today, submitted, known, wait, settings, origin, submitIndex, act, share, openArtifact, files, outcomesOpen, setOutcomesOpen } = useWorkbench();
  const [form, setForm] = useState<"changes" | "resubmit" | "approved" | null>(null);
  const [reason, setReason] = useLocalValue(`runway.feedback.${guide.slug}.${active.routeId}.${submitted}`);
  const routeKey = `${guide.slug}.${active.routeId}`;
  const [consent, setConsent] = useLocalValue(`runway.test-consent.${routeKey}`);
  const [repeat, setRepeat] = useLocalValue(`runway.test-repeat.${routeKey}`);
  const [draftReason, setDraftReason] = useState("");
  const [draftDate, setDraftDate] = useState<string | null>(null);
  if (!submitted || wait.kind === "not-submitted") return null;

  const events = appCalendarEvents({
    active, app, config: settings.config, submittedDate: submitted,
    guideUrl: `${origin}/g/${guide.slug}?route=${active.routeId}`,
    testConsent: isIsoDate(consent) ? { date: consent, repeat: repeat === "yes" } : undefined,
  }, today);
  if (wait.kind === "approved") return <Cutover events={events} followOn={followOn} followOnComplete={followOnComplete} onLiveChange={onLiveChange} />;

  const scheduled = wait.kind === "scheduled";
  const changes = wait.kind === "changes_requested";
  const overdue = wait.kind === "overdue";
  const owner = active.production.decisionOwner ?? providerShort(guide);
  const followUp = reviewFollowUpDate(known, submitted);
  const counter = "day" in wait ? wait.day : null;
  const highRisks = requirementReadiness(active, app).unresolvedHighRisk;
  const tone = changes || overdue ? "wall" : "wait";
  const options = recoveryOptions(active);
  const selected = options.find(({ id }) => id === reason);
  const hasEmail = files.some(({ artifact }) => artifact.id === "provider-eta-email" && artifact.available);
  const terminalDate = "date" in app.review && app.review.status === "changes_requested" ? app.review.date : today;
  const lastEdit = terminalDate < today ? terminalDate : today;
  const dateError = draftDate && (draftDate > lastEdit || !isIsoDate(draftDate)) ? "Enter a valid date on or before the recorded decision and today." : "";
  const personalCheckIn = known.kind === "unknown" || known.kind === "partly";

  function saveDate() {
    if (draftDate && !dateError) act({ type: "editSubmissionDate", date: draftDate });
    if (!dateError) setDraftDate(null);
  }
  function finishReply() {
    setForm(null);
    requestAnimationFrame(() => document.getElementById("review-status-title")?.focus());
  }

  function chooseForm(next: "changes" | "resubmit" | "approved") {
    setOutcomesOpen(false);
    if (next === "changes") setDraftReason(reason);
    setForm(next);
  }
  const replyButtons = changes ? <div className={styles.actions}>
    <button type="button" className={styles.primary} disabled={submitIndex === null} onClick={() => chooseForm("resubmit")}>Log resubmission</button>
    <button type="button" className={styles.secondary} onClick={() => chooseForm("changes")}>Edit reply</button>
    <button type="button" className={styles.textButton} onClick={() => {
      setOutcomesOpen(false); act({ type: "clearDecision" }); setReason(""); finishReply();
    }}>Clear this decision</button>
  </div> : <div className={styles.replyActions}>
    <button type="button" className={styles.secondary} onClick={() => chooseForm("changes")}>Reviewer asked for changes</button>
    <button type="button" className={overdue ? styles.primary : styles.secondary} disabled={!hasEmail}
      onClick={() => { setOutcomesOpen(false); openArtifact("provider-eta-email"); }}>No reply / ask for ETA</button>
    <button type="button" className={styles.instantButton} onClick={() => chooseForm("approved")}>Mark approved</button>
  </div>;

  return (
    <section id="waiting-room" className={styles.waitRoom} data-tone={tone}>
      <div className={styles.split}>
        <h2 id="review-status-title" tabIndex={-1}>{!scheduled && !changes && <i className={styles.waitDot} aria-hidden="true" />}
          {scheduled ? "Submission scheduled" : changes ? `Changes requested by ${owner}` : `Waiting on ${owner}`}
        </h2>
        {overdue && <Tag tone="wall">Follow-up due</Tag>}
        {!overdue && !changes && !scheduled && personalCheckIn && <Tag tone="unknown">? No published timeline</Tag>}
      </div>
      {counter !== null && <p className={styles.counter} data-overdue={overdue}>Day <strong>{counter}</strong>{known.kind === "bounded" && ` of ${Math.ceil(known.days.max)}`}</p>}
      {changes && <p className={styles.figure}>Reply received <Day date={wait.date} /></p>}
      <p>{scheduled ? "Submission scheduled for" : "Submitted on"} <Day date={submitted} />.
        {wait.kind === "overdue" && <> {wait.overBy} {wait.overBy === 1 ? "day" : "days"} past {providerShort(guide)}’s estimate.</>}
        {wait.kind === "waiting" && <> {providerShort(guide)}’s estimate ends <Day date={wait.latest} />.{today > wait.earliest && " A reply could arrive any day."}</>}
        {!scheduled && !changes && followUp && <> {personalCheckIn ? "Personal check-in" : "Follow up"} {followUp < today ? "was due on" : "on"} <Day date={followUp} />.</>}
      </p>
      {!changes && !scheduled && <StageFacts />}
      {changes && (
        <div className={styles.causeFix}>
          {selected && <><p><strong>{selected.symptom}.</strong> {selected.cause}</p><p>{selected.fix}</p>
            <div className={styles.links}><SourceLinks sources={guide.sources} ids={selected.evidence?.sourceIds} /></div></>}
          {wait.note && <p>{wait.note}</p>}
        </div>
      )}
      {!!highRisks.length && (
        <details className={styles.openRisks}>
          <summary>Still open ({highRisks.length})</summary>
          {highRisks.map((item) => <RequirementCheck key={item.index} {...item} prefix={`${guide.slug}-waiting`} />)}
        </details>
      )}
      <div className={styles.waitFields}>
        <form onSubmit={(event) => { event.preventDefault(); saveDate(); }}>
          <label className={styles.field}><span>Submitted on</span>
            <input type="date" required max={lastEdit} value={draftDate ?? submitted} aria-invalid={Boolean(dateError)}
              onChange={(event) => setDraftDate(event.target.value)} />
          </label>
          {dateError && <p className={styles.error} role="alert">{dateError}</p>}
          {draftDate !== null && draftDate !== submitted && <div className={styles.actions}>
            <button type="submit" className={styles.secondary} disabled={Boolean(dateError)}>Save date</button>
            <button type="button" className={styles.textButton} onClick={() => setDraftDate(null)}>Cancel</button>
          </div>}
        </form>
        <div className={styles.contactFields}><ReviewFields prefix="waiting" /></div>
      </div>
      {!scheduled && <Bridge consent={consent} setConsent={setConsent} repeat={repeat === "yes"} setRepeat={(value) => setRepeat(value ? "yes" : "")} />}
      <div className={styles.actions}>
        <CalendarButton events={events} />
        <CopyControl label="Copy shareable status link" getText={share} />
        <button type="button" className={styles.textButton} onClick={() => {
          act({ type: "undoSubmission" });
          requestAnimationFrame(() => document.querySelector<HTMLButtonElement>(submitIndex === null ? "#checklist button" : `#step-${active.steps.find(({ index }) => index === submitIndex)?.step.id} button`)?.focus());
        }}>Undo submission</button>
      </div>
      {!scheduled && (
        <section id="review-outcomes" className={styles.outcomes}>
          <h3>{changes ? "Next review attempt" : "Heard back?"}</h3>
          {replyButtons}
          {outcomesOpen && <Sheet title={changes ? "Next review attempt" : "Heard back?"} open onClose={() => setOutcomesOpen(false)}>
            {replyButtons}
          </Sheet>}
          {form === "changes" && <Recovery options={options} selected={draftReason} onSelect={setDraftReason}
            onSave={(date, note) => {
              act({ type: "recordChangesRequested", date, note });
              setReason(draftReason);
              finishReply();
            }} onCancel={() => setForm(null)} />}
          {form === "resubmit" && changes && <DateForm label="Resubmitted on" button="Confirm resubmission" initial={today}
            min={wait.date} max={today} onCancel={() => setForm(null)} onSave={(date) => {
              act({ type: "resubmit", date }); setReason(""); finishReply();
            }} />}
          {form === "approved" && !changes && <DateForm label="Approved on" button="Confirm approval" note="" initial={today} min={submitted}
            max={today} onCancel={() => setForm(null)} onSave={(date, note) => {
              act({ type: "markApproved", date, note }); finishReply();
            }} />}
        </section>
      )}
    </section>
  );
}

export function WaitingBadge() {
  const { guide, active, wait, known, submitted } = useWorkbench();
  const pending = wait.kind !== "not-submitted" && wait.kind !== "approved" && wait.kind !== "scheduled";
  const [passed, setPassed] = useState(false);
  useEffect(() => {
    if (!pending) return;
    const room = document.getElementById("waiting-room");
    if (!room) return;
    const observer = new IntersectionObserver(([entry]) => {
      setPassed(!entry.isIntersecting && entry.boundingClientRect.bottom < 72);
    }, { rootMargin: "-72px 0px 0px" });
    observer.observe(room);
    return () => observer.disconnect();
  }, [pending, submitted, active.routeId]);

  if (!pending || !passed) return null;
  const owner = active.production.decisionOwner ?? providerShort(guide);
  const status = wait.kind === "changes_requested" ? "Changes requested" : `Waiting on ${owner}`;
  const day = "day" in wait ? `Day ${wait.day}${known.kind === "bounded" ? ` of ${Math.ceil(known.days.max)}` : ""}` : null;
  return (
    <div className={styles.waitStickyAnchor}>
      <div className={styles.waitSticky} data-tone={wait.kind === "changes_requested" || wait.kind === "overdue" ? "wall" : "wait"}>
        <span><i className={styles.dot} aria-hidden="true" /> {status}</span>
        {day && <code>{day}</code>}
        <a className={styles.link} href="#review-outcomes">{wait.kind === "changes_requested" ? "Log resubmission" : "Heard back?"}</a>
      </div>
    </div>
  );
}
