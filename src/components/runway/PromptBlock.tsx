import { CopyButton } from "./Button";

/** Mono text on the agent wash, with a copy button. Used for prompts and email drafts. */
export function PromptBlock({ text, label = "Copy prompt", title }: { text: string; label?: string; title?: string }) {
  return (
    <div className="prompt">
      <div className="flex items-center justify-between gap-3 border-b border-[color-mix(in_oklab,var(--agent)_14%,transparent)] px-3 py-1.5">
        <span className="t-small font-semibold text-agent">{title ?? "Prompt"}</span>
        <CopyButton text={text} label={label} variant="text" />
      </div>
      <pre className="max-h-72 overflow-auto px-3 py-2.5">{text}</pre>
    </div>
  );
}
