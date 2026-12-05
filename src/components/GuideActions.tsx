"use client";

import { CopyButton } from "@/components/CopyButton";
import { BracesIcon, CopyIcon, LinkIcon } from "@/components/icons";

export function GuideActions({ slug, markdown }: { slug: string; markdown: string }) {
  return (
    <div className="no-print flex flex-wrap gap-2">
      <CopyButton text={markdown} done="Markdown copied" icon={<CopyIcon />}>
        Copy as Markdown
      </CopyButton>
      <CopyButton text={() => window.location.href.split("#")[0]} done="Link copied" icon={<LinkIcon />}>
        Share link
      </CopyButton>
      <a className="btn btn-ghost" href={`/api/guides/${slug}`} target="_blank" rel="noreferrer">
        <BracesIcon />
        Open JSON
      </a>
    </div>
  );
}
