"use client";

import { useState } from "react";
import { GuideWorkbench } from "@/components/guide/GuideWorkbench";
import { CheckGlyph } from "@/components/ui/glyphs";
import { REPLAY_LABEL } from "@/lib/generate-replay";
import type { Guide } from "@/lib/guide-schema";
import styles from "./generate.module.css";
import { Timeline } from "./Timeline";
import type { RunState } from "./run-state";

/**
 * After a run: a 48px bar that says how the guide was made, with the run log
 * one click away, over the full workbench for the saved guide. The address
 * already reads /g/<slug>?from=run, so a reload opens the same guide page.
 */
export function FinishedGuide({ guide, run, iconPath }: { guide: Guide; run: RunState; iconPath: string | null }) {
  const [showRun, setShowRun] = useState(false);
  const seconds = run.done?.seconds;
  const sources = guide.sources.length;
  const label = run.replay || !seconds
    ? REPLAY_LABEL
    : `Researched live in ${seconds}s from ${sources} ${sources === 1 ? "source" : "sources"}`;
  const origin = typeof window === "undefined" ? "" : window.location.origin;

  return (
    <div>
      <div className={styles.bar}>
        <div className={`wrap ${styles.handoff}`}>
          <p className={styles.handoffText} role="status">
            <span className="tone-instant tone-fg"><CheckGlyph /></span>
            {run.replay ? <span className="tag tone-unknown">{label}</span> : label}
          </p>
          <button type="button" className={styles.textBtn} aria-expanded={showRun} aria-controls="finished-run" onClick={() => setShowRun((open) => !open)}>
            {showRun ? "Hide run log" : "View run log"}
          </button>
        </div>
      </div>
      <div id="finished-run" hidden={!showRun} className={`wrap ${styles.runLog}`}>
        {showRun && <div className="pt-4"><Timeline run={run} title={run.replay ? REPLAY_LABEL : "Run log"} /></div>}
      </div>
      <GuideWorkbench guide={guide} origin={origin} icon={iconPath} fixture={false} />
    </div>
  );
}
