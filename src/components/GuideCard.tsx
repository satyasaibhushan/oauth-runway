import Link from "next/link";
import type { CSSProperties } from "react";
import { ComposioTag, DifficultyTag } from "@/components/tags";
import { DIFFICULTY_META, formatDays, formatMinutes, type GuideSummary, type Range } from "@/lib/format";

/** Position of a wait on the shared log scale: 0 at no wait, 1 at six months or more. */
const onScale = (days: number) => Math.min(1, Math.log1p(days) / Math.log1p(180));

/** Rounded so the server-rendered style and the client value are the same string. */
const barWidth = (days: number) => `${Math.max(onScale(days) * 100, 2.5).toFixed(1)}%`;

export function WaitBar({ days, color }: { days: Range | null; color: string }) {
  const style = { "--bar": color } as CSSProperties;
  if (!days) {
    return (
      <div className="waitbar" style={style} title="No upper bound stated">
        <span className="open" />
      </div>
    );
  }
  return (
    <div className="waitbar" style={style} title={formatDays(days)}>
      <span className="range" style={{ width: barWidth(days.max) }} />
      <span style={{ width: barWidth(days.min) }} />
    </div>
  );
}

export function GuideCard({ guide }: { guide: GuideSummary }) {
  return (
    <Link href={`/g/${guide.slug}`} className="guide-card">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="name">{guide.name}</div>
          {guide.provider !== guide.name && <div className="small muted truncate">{guide.provider}</div>}
        </div>
        <DifficultyTag level={guide.difficulty} className="mt-0.5" />
      </div>
      <div>
        <dl className="clock-rows">
          <div>
            <dt>Dev app</dt>
            <dd className="figure">{formatMinutes(guide.devMinutes)}</dd>
          </div>
          <div>
            <dt>Production</dt>
            <dd className="figure">{formatDays(guide.prodDays)}</dd>
          </div>
        </dl>
        <div className="mt-3">
          <WaitBar days={guide.prodDays} color={DIFFICULTY_META[guide.difficulty].color} />
        </div>
      </div>
      <p className="small muted clamp-3 m-0">{guide.gate}</p>
      <div className="mt-auto flex flex-wrap gap-1.5 pt-1">
        <ComposioTag managed={guide.managed} />
        {guide.origin === "generated" && <span className="note-tag">Generated live</span>}
        {guide.reviewed && <span className="note-tag">Reviewed</span>}
      </div>
    </Link>
  );
}
