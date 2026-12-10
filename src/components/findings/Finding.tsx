import Link from "next/link";
import type { ReactNode } from "react";
import type { AppRef } from "@/lib/findings";
import styles from "./findings.module.css";

/** One computed figure with what it counts. Linked when a filtered directory shows the apps behind it. */
export function StatTile({ value, label, href }: { value: number; label: string; href?: string }) {
  const body = (
    <>
      <span className={styles.tileValue}>{value}</span>
      <span className={styles.tileLabel}>{label}</span>
    </>
  );
  return <li>{href ? <Link href={href} className={`panel ${styles.tile}`}>{body}</Link> : <div className={`panel ${styles.tile}`}>{body}</div>}</li>;
}

export function Card({ title, figure, unit, children }: { title: string; figure?: number | string; unit?: string; children: ReactNode }) {
  return (
    <article className={`panel ${styles.card}`}>
      <h3>{title}</h3>
      {figure !== undefined && (
        <p className={styles.figure}>
          <b>{figure}</b>
          {unit && <span>{unit}</span>}
        </p>
      )}
      {children}
    </article>
  );
}

/** Every name opens its guide. Past `limit`, the rest are counted, not hidden without a trace. */
export function AppList({ apps, limit = 24 }: { apps: AppRef[]; limit?: number }) {
  if (!apps.length) return null;
  const shown = apps.slice(0, limit);
  return (
    <ul className={styles.apps}>
      {shown.map((app) => (
        <li key={app.slug}>
          <Link className={styles.app} href={`/g/${app.slug}`}>{app.name}</Link>
        </li>
      ))}
      {apps.length > limit && <li className={styles.app}>+{apps.length - limit} more</li>}
    </ul>
  );
}

/** `unit` is the singular noun. The bar adds the "s" for any count but one. */
type Bar = { label: string; value: number; max: number; unit: string; fill?: "agent" | "both" | "you" };

/** Ranked counts of the same thing: a 6px bar with the value written beside it. */
export function Bars({ rows }: { rows: Bar[] }) {
  return (
    <ul className={styles.bars}>
      {rows.map((row) => (
        <li key={row.label} className={styles.bar}>
          <span>{row.label}</span>
          <span className={styles.barValue}>{row.value} {row.value === 1 ? row.unit : `${row.unit}s`}</span>
          <span className={styles.track} aria-hidden="true">
            <span className={styles.fill} data-fill={row.fill} style={{ width: `${(row.value / row.max) * 100}%` }} />
          </span>
        </li>
      ))}
    </ul>
  );
}
