"use client";

import type { KitLine } from "@/lib/derive";
import { shortWhen } from "./plan-view";
import styles from "./plan.module.css";

/**
 * The shared kit across the stack, deduplicated: one row per thing reviewers
 * ask for, each with the apps that need it and when. Checks write the plan's
 * `k` bitmask, so the same item checked here is checked in every guide.
 */
export function PrepareOnce({ lines, kit, ready, onToggle }: { lines: KitLine[]; kit: number; ready: boolean; onToggle: (bit: number, on: boolean) => void }) {
  return (
    <ul className={`panel ${styles.kit}`}>
      {lines.map((line) => {
        const id = `plan-kit-${line.kind}`;
        const needs = [...new Map(line.needs.map((need) => {
          const when = shortWhen(need.when);
          return [`${need.slug}:${when ?? ""}`, { name: need.name, when }] as const;
        })).values()];
        return (
          <li key={line.kind}>
            <input
              id={id}
              type="checkbox"
              className="check"
              disabled={!ready}
              checked={Boolean(kit & (1 << line.bit))}
              onChange={(event) => onToggle(line.bit, event.target.checked)}
            />
            <div className="min-w-0">
              <label htmlFor={id}>{line.label}</label>
              <ul className={styles.needs} aria-label={`Apps that need ${line.label.toLowerCase()}`}>
                {needs.map(({ name, when }) => (
                  <li key={`${name}:${when}`} className={styles.need}>
                    <b>{name}</b>
                    {when && <span>{when}</span>}
                  </li>
                ))}
              </ul>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
