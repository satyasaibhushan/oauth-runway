"use client";

import Link from "next/link";
import { AppIcon } from "@/components/runway/AppIcon";
import { GatePill } from "@/components/ui/GatePill";
import { actionableRequirement, reviewSteps, submitStepIndex, type ActiveGuide } from "@/lib/derive";
import { stepChecked, type PlanApp } from "@/lib/plan-state";
import styles from "./plan.module.css";
import { SHIP_TODAY_LABEL, type AppStatus, type AppView } from "./plan-view";

const ACTOR = { agent: "Agent", both: "Agent + You", human: "You" } as const;

export function StatusTag({ status }: { status: AppStatus }) {
  const tone = status.tone === "plain" ? "tag-plain" : `tone-${status.tone}`;
  return (
    <span className={`tag ${tone} ${styles.status}`}>
      {status.kind === "waiting" && <span aria-hidden="true" className={`tone-dot ${styles.waitDot}`} />}
      {status.label}
    </span>
  );
}

type Entry = { view: AppView; icon: string | null; href: string };

/** The two questions the plan answers first: what ships today, and which review to start first. */
export function ShipAndSubmit({ entries }: { entries: Entry[] }) {
  const ship = entries.filter(({ view }) => view.shipToday);
  const submit = entries.filter(({ view }) => view.submitFirst);
  return (
    <div className={styles.split}>
      <section className={`panel gate-edge tone-instant ${styles.column}`} aria-labelledby="ship-today">
        <h2 id="ship-today" className="t-h2">
          Ship today <span className="num">{ship.length}</span>
        </h2>
        <p className={styles.columnNote}>No review stands between these and your users.</p>
        {ship.length ? (
          <ul className={`${styles.mini} ${styles.unranked}`}>
            {ship.map(({ view, icon, href }) => (
              <li key={view.slug}>
                <AppIcon name={view.name} path={icon} size={24} />
                <span className="min-w-0">
                  <span className={styles.miniName}>{view.name}</span>
                  <span className={styles.miniLine}>{SHIP_TODAY_LABEL[view.shipToday!]}{view.shipCondition && ` · ${view.shipCondition}`}</span>
                </span>
                <Link className={styles.link} href={href} aria-label={`Open the ${view.name} guide`}>Open guide</Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className={styles.empty}>No route is ready to ship today. Check each app for its next step.</p>
        )}
      </section>
      <section className={`panel gate-edge tone-wait ${styles.column}`} aria-labelledby="submit-first">
        <h2 id="submit-first" className="t-h2">
          Submit first <span className="num">{submit.length}</span>
        </h2>
        <p className={styles.columnNote}>Reviews in the order to start them. The number is the real order.</p>
        {submit.length ? (
          <ol className={styles.mini}>
            {submit.map(({ view, icon, href }, index) => (
              <li key={view.slug}>
                <span className={styles.rank}>{index + 1}</span>
                <AppIcon name={view.name} path={icon} size={24} />
                <span className="min-w-0">
                  <span className={styles.miniName}>
                    {view.name}
                    {view.routeLabel && <span className={styles.route}> · {view.routeLabel}</span>}
                  </span>
                  <span className={styles.miniLine}><StatusTag status={view.status} /></span>
                </span>
                <Link className={styles.link} href={href} aria-label={`Open the ${view.name} guide`}>Open guide</Link>
              </li>
            ))}
          </ol>
        ) : (
          <p className={styles.empty}>No reviews left to submit. Everything here is approved or needs none.</p>
        )}
      </section>
    </div>
  );
}

type RowProps = Entry & {
  active: ActiveGuide;
  app: PlanApp;
  ready: boolean;
  onStep: (index: number, checked: boolean, submit: boolean) => void;
  onRequirement: (index: number, checked: boolean) => void;
  onRemove: () => void;
};

/** One app: gate edge, route, review status, the next action, and its checklist behind a disclosure. */
export function AppRow({ view, icon, href, active, app, ready, onStep, onRequirement, onRemove }: RowProps) {
  const submit = submitStepIndex(active);
  const { prep, cutover } = reviewSteps(active);
  const steps = app.submitted === null ? prep : [...prep, ...cutover];
  const requirements = active.requirements.filter(({ requirement }) => actionableRequirement(requirement));
  const readyCount = requirements.filter(({ index }) => app.readyRequirements?.includes(index)).length;
  const slug = view.slug;
  return (
    <article className={`panel gate-edge tone-${view.tone} ${styles.row}`} aria-labelledby={`${slug}-name`}>
      <div className={styles.rowTop}>
        <AppIcon name={view.name} path={icon} size={32} />
        <div className="min-w-0">
          <div className={styles.rowName}>
            <h3 id={`${slug}-name`}>{view.name}</h3>
            <GatePill difficulty={view.difficulty} />
            {view.routeLabel && <span className={styles.rowRoute}>{view.routeLabel}</span>}
          </div>
          <p className={styles.action}>{view.action}</p>
          {view.shipCondition && <p className={styles.action}>{view.shipCondition}</p>}
        </div>
      </div>
      <div className={styles.rowFoot}>
        <StatusTag status={view.status} />
        <Link className={styles.link} href={href}>Open guide</Link>
        <button type="button" className={styles.remove} onClick={onRemove} aria-label={`Remove ${view.name} from the stack`}>
          Remove
        </button>
      </div>
      <details className={styles.disclose}>
        <summary>
          {view.managed ? "Custom OAuth checklist" : "Checklist"} · {view.stepsDone} of {view.stepsTotal} steps
          {requirements.length > 0 && ` · ${readyCount} of ${requirements.length} ready`}
        </summary>
        <ul className={styles.checks}>
          {steps.map(({ step, index }) => {
            const id = `${slug}-step-${index}`;
            return (
              <li key={id}>
                <input
                  id={id}
                  type="checkbox"
                  className="check"
                  disabled={!ready}
                  checked={stepChecked(app.done, index)}
                  onChange={(event) => onStep(index, event.target.checked, index === submit)}
                />
                <label htmlFor={id}>
                  {step.title}
                  {index === submit && <span className={styles.sub}>Checking this records today as the submission date.</span>}
                </label>
                <span className={styles.actor} data-actor={step.actor}>
                  {step.actor !== "human" && <span aria-hidden="true">&gt;_</span>}
                  {ACTOR[step.actor]}
                </span>
              </li>
            );
          })}
        </ul>
        {requirements.length > 0 && (
          <>
            <p className={styles.checksTitle}>Have these ready for {view.provider}</p>
            <ul className={styles.checks}>
              {requirements.map(({ requirement, index }) => {
                const id = `${slug}-req-${index}`;
                return (
                  <li key={id}>
                    <input
                      id={id}
                      type="checkbox"
                      className="check"
                      disabled={!ready}
                      checked={app.readyRequirements?.includes(index) ?? false}
                      onChange={(event) => onRequirement(index, event.target.checked)}
                    />
                    <label htmlFor={id}>
                      {requirement.label}
                      {!/^always\.?$/i.test(requirement.when.trim()) && <span className={styles.sub}>{requirement.when}</span>}
                    </label>
                    <span />
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </details>
    </article>
  );
}
