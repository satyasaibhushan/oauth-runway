import type { CSSProperties } from "react";
import { DIFFICULTY_META } from "@/lib/format";
import type { Difficulty, Guide } from "@/lib/guide-schema";

export function DifficultyTag({ level, className = "" }: { level: Difficulty; className?: string }) {
  const meta = DIFFICULTY_META[level];
  return (
    <span className={`dtag ${className}`}>
      <span className="dot" style={{ "--dot": meta.color } as CSSProperties} />
      {meta.label}
    </span>
  );
}

type Actor = Guide["steps"][number]["actor"];

/** Who does a step. "Both" shows the two badges side by side: the agent prepares, you submit. */
export function ActorBadge({ actor }: { actor: Actor }) {
  return (
    <span className="inline-flex items-center gap-1">
      {actor !== "human" && <span className="actor actor-agent">Agent</span>}
      {actor !== "agent" && <span className="actor actor-you">You</span>}
    </span>
  );
}

export function ComposioTag({ managed }: { managed: boolean | null }) {
  if (managed === null) return null;
  return <span className="note-tag">{managed ? "Composio-managed" : "Bring your own app"}</span>;
}
