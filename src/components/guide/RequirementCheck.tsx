"use client";

import { Citations, Tag } from "./GuideUI";
import { useWorkbench } from "./WorkbenchState";
import styles from "./workbench.module.css";

export function RequirementCheck({ index, requirement, prefix, children }: {
  index: number; requirement: ReturnType<typeof useWorkbench>["active"]["requirements"][number]["requirement"];
  prefix: string; children?: React.ReactNode;
}) {
  const { guide, app, act } = useWorkbench();
  const id = `${prefix}-req-${index}`;
  return (
    <div className={styles.requirement}>
      <div className={styles.requirementCheck}>
        <input type="checkbox" id={id} checked={app.readyRequirements?.includes(index) ?? false}
          onChange={(event) => act({ type: "toggleReadyRequirement", index, checked: event.target.checked })} />
        <div>
          <label htmlFor={id}>{requirement.label}</label>
          <Citations sources={guide.sources} ids={requirement.evidence.sourceIds} />
          {!/^always$/i.test(requirement.when.trim()) && <p className={styles.small}>{requirement.when}</p>}
          {requirement.highRejectionRisk && <Tag tone="wall">Rejection trap</Tag>}
        </div>
      </div>
      {children}
    </div>
  );
}
