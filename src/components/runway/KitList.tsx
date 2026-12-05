"use client";

import type { KitLine } from "@/lib/derive";

/**
 * "Prepare once": kit items that at least one picked app needs. Each line
 * opens to show every app's exact requirement and when it applies.
 */
export function KitList({ lines, kit, onToggle }: { lines: KitLine[]; kit: number; onToggle: (bit: number, on: boolean) => void }) {
  if (!lines.length) return null;
  return (
    <ul className="panel hairlines m-0 list-none overflow-hidden p-0">
      {lines.map((line) => {
        const checked = Boolean(kit & (1 << line.bit));
        const apps = [...new Set(line.needs.map((need) => need.name))];
        return (
          <li key={line.kind} className="flex items-start gap-3 px-4 py-3">
            <input
              id={`kit-${line.kind}`}
              type="checkbox"
              className="check mt-0.5"
              checked={checked}
              onChange={(event) => onToggle(line.bit, event.target.checked)}
              aria-label={`${line.label} ready`}
            />
            <details className="acc min-w-0 flex-1">
              <summary className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5">
                <span className="t-row">{line.label}</span>
                <span className="t-small muted">{apps.join(", ")}</span>
              </summary>
              <ul className="m-0 mt-2 grid list-none gap-2 p-0">
                {line.needs.map((need, index) => (
                  <li key={`${need.slug}-${index}`} className="t-small">
                    <span className="font-semibold">{need.name}:</span> {need.label}
                    <span className="muted block">Needed for: {need.when.replace(/\.$/, "")}</span>
                  </li>
                ))}
              </ul>
            </details>
          </li>
        );
      })}
    </ul>
  );
}
