import type { CSSProperties } from "react";
import { COST_LABEL, COST_MEANING, DIFFICULTIES, DIFFICULTY_META, formatDays, formatMinutes } from "@/lib/format";
import type { Guide } from "@/lib/guide-schema";

type Props = {
  difficulty?: Guide["difficulty"];
  devReady?: Guide["devReady"];
  production?: Guide["production"];
  cost?: Guide["cost"];
  /** two-by-two layout for narrow columns */
  compact?: boolean;
};

const Pending = () => (
  <>
    <span className="skeleton mt-3 h-7 w-3/5" />
    <span className="skeleton mt-3 w-4/5" />
  </>
);

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * The verdict a developer reads first. Figures come from the numbers in the guide
 * so every guide reads the same way; the author's own label shows underneath when
 * it says something the figure does not. Missing fields render as skeletons so the
 * live draft can use the same tiles.
 */
export function VerdictTiles({ difficulty, devReady, production, cost, compact = false }: Props) {
  const level = difficulty ? DIFFICULTY_META[difficulty] : null;
  const devFigure = devReady ? formatMinutes(devReady.minutes) : null;
  const prodFigure = production ? formatDays(production.days) : null;

  return (
    <div className={compact ? "verdict verdict-2" : "verdict"}>
      <div>
        <div className="cap">Difficulty</div>
        {difficulty && level ? (
          <div className="arrive">
            <div className="figure flex items-center gap-2.5">
              <span className="dot !h-3.5 !w-3.5" style={{ "--dot": level.color } as CSSProperties} />
              {level.label}
            </div>
            <div className="sub">
              Level {DIFFICULTIES.indexOf(difficulty) + 1} of 5. {level.meaning}
            </div>
          </div>
        ) : (
          <Pending />
        )}
      </div>
      <div>
        <div className="cap">Dev-ready</div>
        {devReady && devFigure ? (
          <div className="arrive">
            <div className="figure">{devFigure}</div>
            <div className="sub">
              {!/\d/.test(devReady.label) && <strong className="text-ink">{devReady.label}. </strong>}
              {devReady.note}
            </div>
          </div>
        ) : (
          <Pending />
        )}
      </div>
      <div>
        <div className="cap">Production</div>
        {production && prodFigure ? (
          <div className="arrive">
            <div className="figure">{prodFigure}</div>
            <div className="sub">
              {!same(production.label, prodFigure) && !/^\d/.test(production.label) && <strong className="text-ink">{production.label}. </strong>}
              {production.gate}
            </div>
          </div>
        ) : (
          <Pending />
        )}
      </div>
      <div>
        <div className="cap">Out-of-pocket</div>
        {cost ? (
          <div className="arrive">
            <div className="figure">{COST_LABEL[cost.level]}</div>
            <div className="sub">
              {cost.level !== "free" && cost.level !== "unknown" && <strong className="text-ink">{COST_MEANING[cost.level]}. </strong>}
              {cost.note}
            </div>
          </div>
        ) : (
          <Pending />
        )}
      </div>
    </div>
  );
}
