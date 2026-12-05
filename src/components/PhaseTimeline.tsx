import type { CSSProperties } from "react";
import { PHASE_COLOR, formatDays } from "@/lib/format";
import type { Guide } from "@/lib/guide-schema";

type Props = { phases: Guide["phases"]; production?: Guide["production"] };

const trim = (value: number) => (Number.isInteger(value) ? String(value) : value.toFixed(1));

/** Tick positions in days for a path that takes `total` days at most, labelled in the unit that fits. */
function ticks(total: number): Array<{ day: number; label: string }> {
  const [unit, word, steps] =
    total <= 13 ? ([1, "Day", [1, 2, 3]] as const) : total <= 120 ? ([7, "Week", [7, 14, 28]] as const) : ([30, "Month", [30, 60, 90, 180]] as const);
  const step = steps.find((candidate) => total / candidate <= 5) ?? steps[steps.length - 1];
  const marks: Array<{ day: number; label: string }> = [{ day: 0, label: "Day 0" }];
  for (let day = step; day < total - step * 0.45; day += step) marks.push({ day, label: `${word} ${trim(day / unit)}` });
  marks.push({ day: total, label: `${word} ${Math.round(total / unit)}` });
  return marks;
}

const KIND_WORD: Record<Guide["phases"][number]["kind"], string> = {
  setup: "Setup",
  review: "Provider review",
  audit: "Security audit",
  partner: "Partner approval",
  wait: "Waiting period",
};

/**
 * The path to production drawn to scale. Each phase is as wide as its longest
 * reported time; the solid part is the shortest. When the guide states no upper
 * bound the strip ends in an open dashed tail instead of a made-up length.
 */
export function PhaseTimeline({ phases, production }: Props) {
  const total = phases.reduce((sum, phase) => sum + phase.days.max, 0);
  const open = production ? production.days === null : false;
  const marks = total > 0 ? ticks(total) : [];

  return (
    <div>
      <div className="flex gap-[2px]">
        <div className="strip-threshold h-[34px]" aria-hidden />
        <div className={total > 0 ? "min-w-0 flex-1" : "flex-none"}>
          <div className="strip" role="img" aria-label={`Timeline: ${phases.map((phase) => `${phase.label}, ${formatDays(phase.days).toLowerCase()}`).join("; ")}`}>
            {phases.map((phase, index) => (
              <div
                key={`${phase.label}-${index}`}
                className="strip-seg"
                style={{ "--seg": PHASE_COLOR[phase.kind], flex: total > 0 ? `${Math.max(phase.days.max, 0.0001)} 1 0px` : "0 0 28px" } as CSSProperties}
                title={`${phase.label}: ${formatDays(phase.days)}`}
              >
                <span style={{ width: phase.days.max > 0 ? `${((phase.days.min / phase.days.max) * 100).toFixed(1)}%` : "100%" }} />
              </div>
            ))}
          </div>
          {marks.length > 0 && (
            <div className="strip-axis" aria-hidden>
              {marks.map((mark, index) => (
                <span
                  key={mark.day}
                  style={{
                    left: `${((mark.day / total) * 100).toFixed(1)}%`,
                    transform: index === 0 ? "none" : index === marks.length - 1 ? "translateX(-100%)" : "translateX(-50%)",
                  }}
                >
                  {mark.label}
                </span>
              ))}
            </div>
          )}
        </div>
        {open && <div className={`strip-open h-[34px] ${total > 0 ? "" : "!flex-1"}`} title="No upper bound stated" aria-hidden />}
      </div>

      <ul className="m-0 mt-4 grid list-none gap-x-8 gap-y-2 p-0 sm:grid-cols-2">
        {phases.map((phase, index) => (
          <li key={`${phase.label}-${index}`} className="small flex items-baseline gap-2.5">
            <span className="swatch translate-y-[1px]" style={{ "--seg": PHASE_COLOR[phase.kind] } as CSSProperties} />
            <span className="min-w-0 flex-1">
              <span className="font-semibold">{phase.label}</span>
              <span className="muted"> {KIND_WORD[phase.kind]}</span>
            </span>
            <span className="whitespace-nowrap font-semibold tabular-nums">{phase.days.max === 0 ? "Minutes" : formatDays(phase.days)}</span>
          </li>
        ))}
        {open && production && (
          <li className="small flex items-baseline gap-2.5">
            <span className="swatch translate-y-[1px]" style={{ "--seg": "var(--line-strong)" } as CSSProperties} />
            <span className="min-w-0 flex-1">
              <span className="font-semibold">No upper bound stated.</span> <span className="muted">{production.label}</span>
            </span>
          </li>
        )}
      </ul>
      <p className="small muted m-0 mt-3">
        Drawn to scale. The solid part of each phase is the shortest reported time and the tint runs to the longest.
      </p>
    </div>
  );
}
