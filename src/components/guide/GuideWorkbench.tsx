"use client";

import type { Guide } from "@/lib/guide-schema";
import { ArtifactsPane } from "./ArtifactsPane";
import { Configurator, Triage } from "./Triage";
import { Checklist } from "./Checklist";
import { EvidenceSections } from "./EvidenceSections";
import { WaitingBadge } from "./WaitingRoom";
import { WorkbenchProvider } from "./WorkbenchState";
import styles from "./workbench.module.css";

type Props = { guide: Guide; origin: string; route?: string; icon?: string | null; fixture: boolean };

export function GuideWorkbench({ icon, fixture, ...props }: Props) {
  return (
    <WorkbenchProvider {...props}>
      <article className={styles.workbench}>
        <Triage icon={icon} />
        <Configurator />
        <div className={styles.columns}>
          <div className={styles.feed}>
            <WaitingBadge />
            <Checklist />
            <EvidenceSections fixture={fixture} />
          </div>
          <ArtifactsPane />
        </div>
      </article>
    </WorkbenchProvider>
  );
}
