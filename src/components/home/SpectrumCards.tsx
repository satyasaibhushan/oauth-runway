import Link from "next/link";
import type { CSSProperties } from "react";
import { AppIcon } from "@/components/runway/AppIcon";
import { GatePill } from "@/components/ui/GatePill";
import { ArrowGlyph, CheckGlyph } from "@/components/ui/glyphs";
import { GATE } from "@/lib/home";
import type { SpectrumCard } from "./flagships";

/**
 * Six real guides in order of gate severity, under a rail that runs from
 * minutes to months. The gate edge on each card is the loudest thing on the
 * page: emerald, then amber, then coral, left to right.
 */
export function SpectrumCards({ cards }: { cards: SpectrumCard[] }) {
  if (!cards.length) return null;
  return (
    <section aria-labelledby="spectrum-title" className="mt-12">
      <h2 id="spectrum-title" className="sr-only">
        The range of OAuth gates, from no review to a partner program
      </h2>
      {/* Below 768 the cards stack two wide, so a left to right rail would say nothing. */}
      <div aria-hidden="true" className="t-micro mb-4 hidden items-center gap-3 text-faint md:flex">
        <span>Minutes</span>
        <span className="rail flex-1" />
        <span>Months, or not at all</span>
      </div>
      <ul className="spectrum">
        {cards.map((card, index) => (
          <li key={card.slug} className={`spec-card gate-edge tone-${GATE[card.difficulty].tone}`} style={{ "--i": index } as CSSProperties}>
            <div className="flex min-w-0 items-center gap-2.5">
              <AppIcon name={card.name} path={card.icon} size={28} />
              <h3 className="t-h3 m-0 min-w-0 truncate">
                <Link href={card.href} className="stretch">
                  {card.name}
                </Link>
              </h3>
            </div>
            <div className="mt-3">
              <GatePill difficulty={card.difficulty} />
            </div>
            <p className={`t-figure m-0 mt-4 truncate text-[20px] leading-6 ${card.cited ? "" : "text-unknown-fg"}`} title={card.figure}>{card.figure}</p>
            <p className="t-small clamp-3 m-0 mt-1 text-muted">{card.reason}</p>
            {card.chips.length > 0 && (
              <div className="above mt-auto flex flex-wrap gap-1.5 pt-4">
                {card.chips.map((chip) => (
                  <Link key={chip.label} href={chip.href} className={`tag ${chip.tone ? `tone-${chip.tone}` : "tag-plain"}`}>
                    {chip.label}
                  </Link>
                ))}
              </div>
            )}
            {/* The line keeps its height without a managed mark, so the chip rows above it line up across the six cards. */}
            <p className={`t-micro m-0 flex min-h-7 items-center justify-between gap-2 pt-3 ${card.chips.length ? "" : "mt-auto"}`}>
              {card.managed ? (
                <span className="tone-instant tone-fg flex min-w-0 items-center gap-1">
                  <CheckGlyph />
                  <span className="truncate">Composio managed</span>
                </span>
              ) : (
                <span />
              )}
              <ArrowGlyph className="go hidden flex-none text-faint md:block" />
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}
