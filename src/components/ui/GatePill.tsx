import type { Difficulty } from "@/lib/guide-schema";
import { GATE } from "@/lib/home";
import { GateGlyphIcon } from "./glyphs";

/** The gate as a pill: wash, text and a glyph, so the status reads without color. */
export function GatePill({ difficulty, className = "" }: { difficulty: Difficulty; className?: string }) {
  const gate = GATE[difficulty];
  return (
    <span className={`pill tone-${gate.tone} ${className}`}>
      <GateGlyphIcon glyph={gate.glyph} />
      {gate.label}
    </span>
  );
}
