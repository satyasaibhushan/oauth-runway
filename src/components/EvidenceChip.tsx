"use client";

import { useId, useState } from "react";
import { EvidenceGlyph } from "@/components/icons";
import { EVIDENCE_META, formatDate } from "@/lib/format";
import type { Guide } from "@/lib/guide-schema";

type Evidence = Guide["steps"][number]["evidence"];
type Source = Guide["sources"][number];

const KIND_LABEL: Record<Source["kind"], string> = {
  "official-docs": "Official docs",
  policy: "Policy page",
  "composio-docs": "Composio docs",
  forum: "Forum report",
  blog: "Blog post",
  other: "Other",
};

/**
 * The evidence tag on a claim. Clicking it opens the cited sources in the page
 * flow, so nothing clips on a phone and the panel prints with the guide.
 */
export function EvidenceChip({ evidence, sources }: { evidence: Evidence; sources: Source[] }) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const meta = EVIDENCE_META[evidence.status];
  const cited = (evidence.sourceIds ?? []).map((id) => sources.find((source) => source.id === id)).filter((source): source is Source => Boolean(source));

  return (
    <div>
      <button
        type="button"
        className={`ev ev-${evidence.status}`}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((value) => !value)}
        title={meta.meaning}
      >
        <EvidenceGlyph status={evidence.status} />
        {meta.label}
        {cited.length > 0 && <span className="muted font-normal">{cited.length === 1 ? "1 source" : `${cited.length} sources`}</span>}
      </button>
      {/* Closed with a class, not the hidden attribute, so print styles can open every panel. */}
      <div id={panelId} className={open ? "ev-panel" : "ev-panel ev-closed"}>
        <p className="m-0">
          <strong>{meta.label}.</strong> {meta.meaning}
        </p>
        {evidence.note && <p className="m-0 mt-1.5">{evidence.note}</p>}
        {cited.length > 0 && (
          <ul className="m-0 mt-2 list-none space-y-1.5 p-0">
            {cited.map((source) => (
              <li key={source.id}>
                <a className="link print-url font-semibold" href={source.url} target="_blank" rel="noreferrer">
                  {source.title}
                </a>
                <span className="muted block">
                  {KIND_LABEL[source.kind]}, read {formatDate(source.retrieved)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
