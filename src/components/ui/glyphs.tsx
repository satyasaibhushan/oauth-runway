import type { SVGProps } from "react";
import type { GateGlyph } from "@/lib/home";

/**
 * 12px glyphs that ride with a status color, so the color never works alone:
 * bolt, check, clock, shield and key for the five gates, a question mark for
 * unknown and a prompt for anything an agent does.
 */

type GlyphProps = SVGProps<SVGSVGElement>;

const base = (props: GlyphProps) => ({
  viewBox: "0 0 12 12",
  width: 12,
  height: 12,
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.5,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
  ...props,
});

export const BoltGlyph = (props: GlyphProps) => (
  <svg {...base(props)}>
    <path d="M6.8 1 2.6 6.8h3L5.2 11l4.2-5.8h-3z" fill="currentColor" stroke="none" />
  </svg>
);

export const CheckGlyph = (props: GlyphProps) => (
  <svg {...base(props)}>
    <path d="M2.2 6.4 4.8 9l5-5.8" />
  </svg>
);

export const ClockGlyph = (props: GlyphProps) => (
  <svg {...base(props)}>
    <circle cx="6" cy="6" r="4.6" />
    <path d="M6 3.5V6l1.7 1.2" />
  </svg>
);

export const ShieldGlyph = (props: GlyphProps) => (
  <svg {...base(props)}>
    <path d="M6 1.2 10 2.6v3c0 2.5-1.6 4.3-4 5.2-2.4-.9-4-2.7-4-5.2v-3z" />
  </svg>
);

export const KeyGlyph = (props: GlyphProps) => (
  <svg {...base(props)}>
    <circle cx="3.9" cy="8.1" r="2.3" />
    <path d="M5.6 6.4 10.4 1.6M8.4 3.6l1.6 1.6" />
  </svg>
);

export const QuestionGlyph = (props: GlyphProps) => (
  <svg {...base(props)}>
    <path d="M4 4.3a2 2 0 1 1 3.1 1.7C6.4 6.5 6 6.9 6 7.6" />
    <circle cx="6" cy="10" r=".8" fill="currentColor" stroke="none" />
  </svg>
);

export const PromptGlyph = (props: GlyphProps) => (
  <svg {...base(props)}>
    <path d="M1.8 3.4 4.6 6 1.8 8.6M6.4 9h3.8" />
  </svg>
);

export const PlusGlyph = (props: GlyphProps) => (
  <svg {...base(props)}>
    <path d="M6 2v8M2 6h8" />
  </svg>
);

export const ArrowGlyph = (props: GlyphProps) => (
  <svg {...base(props)}>
    <path d="M2 6h8M6.8 2.8 10 6 6.8 9.2" />
  </svg>
);

const GATE_GLYPH: Record<GateGlyph, (props: GlyphProps) => React.JSX.Element> = {
  bolt: BoltGlyph,
  check: CheckGlyph,
  clock: ClockGlyph,
  shield: ShieldGlyph,
  key: KeyGlyph,
};

export function GateGlyphIcon({ glyph, ...props }: GlyphProps & { glyph: GateGlyph }) {
  const Glyph = GATE_GLYPH[glyph];
  return <Glyph {...props} />;
}
