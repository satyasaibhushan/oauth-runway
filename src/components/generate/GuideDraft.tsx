"use client";

import type { CSSProperties } from "react";
import { AppIcon } from "@/components/runway/AppIcon";
import { GatePill } from "@/components/ui/GatePill";
import { knownWait, resolveRoute, verdictSentence } from "@/lib/derive";
import { COST_LABEL, formatMinutes } from "@/lib/format";
import { waitFigure } from "@/lib/home";
import styles from "./generate.module.css";
import { isWholeGuide, type RunState } from "./run-state";

const ACTOR = { agent: "Agent", both: "Agent + You", human: "You" } as const;

function Bone({ width = "70%", style }: { width?: string; style?: CSSProperties }) {
  return <span aria-hidden="true" className={styles.bone} style={{ width, ...style }} />;
}

/** The guide header and verdict tiles. Each tile fills in as the partial guide arrives. */
export function GuideDraft({ run, iconPath }: { run: RunState; iconPath: string | null }) {
  const { guide } = run;
  const name = run.resolved?.name ?? guide.name;
  const whole = isWholeGuide(guide) ? guide : null;
  const active = whole ? resolveRoute(whole) : guide;
  const wait = active.production && active.phases ? waitFigure(knownWait({ production: active.production, phases: active.phases, difficulty: active.difficulty, devReady: active.devReady })) : null;
  const tiles: Array<{ label: string; value: React.ReactNode | null }> = [
    { label: "Gate", value: active.difficulty ? <GatePill difficulty={active.difficulty} /> : null },
    { label: "Your setup", value: active.devReady ? formatMinutes(active.devReady.minutes) : null },
    { label: "Approval wait", value: wait },
    { label: "Cost", value: active.cost ? COST_LABEL[active.cost.level] : null },
  ];
  const ended = run.phase === "error" || run.phase === "stopped";

  return (
    <section className={`panel ${styles.draft}`} aria-labelledby="draft-title" aria-busy={run.phase === "running"}>
      <div className={styles.draftHead}>
        {name ? <AppIcon name={name} path={iconPath} size={32} /> : <Bone width="32px" style={{ height: 32 }} />}
        <h2 id="draft-title" className="t-h2">{name ?? <Bone width="160px" style={{ height: 20 }} />}</h2>
        {!run.replay && <span className="tag tone-unknown">Researched live, not hand reviewed</span>}
      </div>
      <dl className={styles.tiles}>
        {tiles.map((tile) => (
          <div key={tile.label} className={styles.tile}>
            <dt>{tile.label}</dt>
            <dd>{tile.value ?? <Bone width="60%" style={{ marginTop: 5 }} />}</dd>
          </div>
        ))}
      </dl>
      {whole ? (
        <>
          <p className={`${styles.verdict} ${styles.fade}`}>{verdictSentence(whole)}</p>
          <h3 className="t-h3 m-0 mt-6">Steps</h3>
          <ol className={styles.draftSteps}>
            {whole.steps.map((step, index) => (
              <li key={step.id} className={styles.fade} style={{ animationDelay: `${Math.min(index, 12) * 40}ms` }}>
                <span className={styles.num}>{index + 1}</span>
                <span className="min-w-0">{step.title}</span>
                <span className={styles.actor} data-actor={step.actor}>
                  {step.actor !== "human" && <span aria-hidden="true">&gt;_</span>}
                  {ACTOR[step.actor]}
                </span>
              </li>
            ))}
          </ol>
        </>
      ) : ended ? (
        <p className={styles.writing}>{run.phase === "error" ? "This run ended before it wrote a guide." : "You stopped waiting before the guide arrived."}</p>
      ) : (
        <>
          <h3 className="t-h3 m-0 mt-6">Steps</h3>
          <div className="mt-3 grid gap-3" aria-hidden="true">
            {["82%", "64%", "74%", "52%"].map((width) => <Bone key={width} width={width} />)}
          </div>
          <p className={styles.writing}>{run.replay ? "Loading the saved guide." : "Writing the guide once research finishes."}</p>
        </>
      )}
    </section>
  );
}
