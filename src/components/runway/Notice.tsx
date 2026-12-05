import type { ReactNode } from "react";

/** A one-line banner: shared progress, reset progress, the post-research summary. */
export function Notice({ children, action, tone = "neutral" }: { children: ReactNode; action?: ReactNode; tone?: "neutral" | "info" }) {
  return (
    <div role="status" className={`notice ${tone === "info" ? "notice-info" : ""}`}>
      <span className="min-w-0 flex-1">{children}</span>
      {action}
    </div>
  );
}
