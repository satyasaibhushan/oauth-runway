"use client";

import type { ReactNode } from "react";
import { rejectionTrap } from "@/lib/derive";
import { Citations, Tag } from "./GuideUI";
import { useWorkbench } from "./WorkbenchState";
import styles from "./workbench.module.css";

/**
 * One requirement to tick off. `meta` sits on the line with the trap mark, and
 * `action` is the row's one button, pinned to the right of the label.
 */
export function RequirementCheck({ index, requirement, prefix, meta, action }: {
  index: number; requirement: ReturnType<typeof useWorkbench>["active"]["requirements"][number]["requirement"];
  prefix: string; meta?: ReactNode; action?: ReactNode;
}) {
  const { guide, active, app, act } = useWorkbench();
  const id = `${prefix}-req-${index}`;
  const trap = rejectionTrap(active, index);
  return (
    <div className={styles.requirement}>
      <input type="checkbox" id={id} checked={app.readyRequirements?.includes(index) ?? false}
        onChange={(event) => act({ type: "toggleReadyRequirement", index, checked: event.target.checked })} />
      <div className={styles.requirementBody}>
        <label htmlFor={id}>{requirement.label}</label>
        <Citations sources={guide.sources} ids={requirement.evidence.sourceIds} />
        {!/^always\.?$/i.test(requirement.when.trim()) && <p className={styles.requirementWhen}>{requirement.when}</p>}
        {(trap || meta) && (
          <div className={styles.requirementMeta}>
            {trap && <span title={trap.symptom ? `Reviewers say: ${trap.symptom}` : undefined}><Tag tone="wall">Rejection trap</Tag></span>}
            {meta}
          </div>
        )}
      </div>
      {action}
    </div>
  );
}
