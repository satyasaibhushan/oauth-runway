import type { Guide } from "@/lib/guide-schema";

type Actor = Guide["steps"][number]["actor"];

/** Agent: cobalt on wash. Only you: ink. Both: agent half, then ink half. */
export function ActorChip({ actor }: { actor: Actor }) {
  if (actor === "agent")
    return (
      <span className="actor-chip actor-chip-agent">
        <span>Agent can do this</span>
      </span>
    );
  if (actor === "human")
    return (
      <span className="actor-chip actor-chip-human">
        <span>Only you</span>
      </span>
    );
  return (
    <span className="actor-chip actor-chip-both" aria-label="Agent prepares, you finish">
      <span aria-hidden="true">Agent prepares,</span>
      <span aria-hidden="true">you finish</span>
    </span>
  );
}
