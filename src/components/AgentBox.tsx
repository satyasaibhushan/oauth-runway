"use client";

import { CopyButton } from "@/components/CopyButton";
import { CopyIcon } from "@/components/icons";

/** Machine-readable entry points for the developer's own coding agent, plus a prompt that points at them. */
export function AgentBox({ slug, name }: { slug: string; name: string }) {
  const prompt = () =>
    [
      `Read the OAuth setup guide for ${name} at ${window.location.origin}/api/guides/${slug}.md before you start.`,
      "Do every step marked Agent yourself. For steps marked You, stop and tell me exactly what to do and which page to open.",
      "Treat claims marked inferred or uncertain as unverified and check them against the cited sources.",
    ].join("\n");

  return (
    <div>
      <pre className="codeblock">
        {`GET /api/guides/${slug}      JSON\nGET /api/guides/${slug}.md   Markdown`}
      </pre>
      <p className="small muted m-0 mt-2.5">Both follow the same schema as this page, including evidence tags and the agent and human split.</p>
      <div className="no-print mt-3">
        <CopyButton text={prompt} done="Prompt copied" className="btn btn-ghost btn-sm" icon={<CopyIcon width={14} height={14} />}>
          Copy a prompt for your agent
        </CopyButton>
      </div>
    </div>
  );
}
