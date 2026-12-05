"use client";

import { useState, type ReactNode } from "react";
import { CheckIcon } from "@/components/icons";

async function writeClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Clipboard API needs a secure context. Fall back to a hidden textarea.
    const area = document.createElement("textarea");
    area.value = text;
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand("copy");
    area.remove();
    return ok;
  }
}

/** Copies text and confirms in place. `text` may be a function so the value can use the current URL. */
export function CopyButton({
  text,
  children,
  done,
  className = "btn btn-ghost",
  icon,
}: {
  text: string | (() => string);
  children: ReactNode;
  done: string;
  className?: string;
  icon?: ReactNode;
}) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");

  const copy = async () => {
    const ok = await writeClipboard(typeof text === "function" ? text() : text);
    setState(ok ? "copied" : "failed");
    window.setTimeout(() => setState("idle"), 2200);
  };

  return (
    <button type="button" className={className} onClick={copy}>
      {state === "copied" ? <CheckIcon /> : icon}
      <span aria-live="polite">{state === "copied" ? done : state === "failed" ? "Copy failed" : children}</span>
    </button>
  );
}
