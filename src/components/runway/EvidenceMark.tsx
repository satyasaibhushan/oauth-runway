import type { EvidenceStatus } from "@/lib/guide-schema";

/**
 * Markers only for claims that are not plainly sourced. Sourced claims show
 * citations alone, because 94 percent of claims are sourced and a chip on
 * each would hide the ones that matter.
 */
export function EvidenceMark({ status, note }: { status: EvidenceStatus; note?: string }) {
  if (status === "sourced") return null;
  if (status === "tested")
    return (
      <span className="mark mark-tested">
        <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
          <path d="M2.5 6.2 5 8.6l4.5-5" stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        Tried in a real browser
      </span>
    );
  const label = status === "inferred" ? "Our reasoning" : "Not confirmed";
  if (!note) return <span className="mark mark-reasoning">{label}</span>;
  return (
    <span className="has-tip inline-flex align-middle" tabIndex={0} aria-label={`${label}: ${note}`}>
      <span className="mark mark-reasoning cursor-help" aria-hidden="true">
        {label}
      </span>
      <span className="tip" role="tooltip" aria-hidden="true">
        {note}
      </span>
    </span>
  );
}
