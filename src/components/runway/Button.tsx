"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { copyText } from "./copy";

export type ButtonVariant = "primary" | "secondary" | "text";
type Common = { variant?: ButtonVariant; size?: "md" | "sm"; block?: boolean; className?: string; children: ReactNode };

export function buttonClass({ variant = "primary", size = "md", block = false, className = "" }: Omit<Common, "children">): string {
  return ["btn", variant === "secondary" && "btn-secondary", variant === "text" && "btn-text", size === "sm" && variant !== "text" && "btn-sm", block && "btn-block", className]
    .filter(Boolean)
    .join(" ");
}

/** Primary: ink. Secondary: 1px line. Text: cobalt, no box. 36px tall, 32px in rows. */
export function Button({ variant, size, block, className, children, ...rest }: Common & Omit<ComponentProps<"button">, "className">) {
  return (
    <button type="button" className={buttonClass({ variant, size, block, className })} {...rest}>
      {children}
    </button>
  );
}

/** A link styled as a button. External links open in a new tab. */
export function ButtonLink({ variant, size, block, className, children, href, ...rest }: Common & { href: string } & Omit<ComponentProps<"a">, "className" | "href">) {
  const external = /^https?:\/\//.test(href);
  if (external) {
    return (
      <a href={href} target="_blank" rel="noreferrer" className={buttonClass({ variant, size, block, className })} {...rest}>
        {children}
        <ExternalGlyph />
      </a>
    );
  }
  return (
    <Link href={href} className={buttonClass({ variant, size, block, className })} {...rest}>
      {children}
    </Link>
  );
}

export function ExternalGlyph() {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" className="flex-none opacity-70">
      <path d="M4.5 2.5h5v5M9.5 2.5 3 9" stroke="currentColor" strokeWidth="1.4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Copies `text` (or the result of `getText`) and reads "Copied" for 1.5 seconds. */
export function CopyButton({
  text,
  getText,
  label,
  copiedLabel = "Copied",
  variant,
  size,
  block,
  className,
}: {
  text?: string;
  getText?: () => string;
  label: string;
  copiedLabel?: string;
} & Omit<Common, "children">) {
  const [message, setMessage] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);
  return (
    <button
      type="button"
      className={buttonClass({ variant, size, block, className })}
      onClick={async () => {
        try {
          const ok = await copyText(getText ? getText() : (text ?? ""));
          if (!ok) return;
          setMessage(copiedLabel);
        } catch (error) {
          setMessage(error instanceof Error ? error.message : "Could not copy this link.");
        }
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(() => setMessage(null), 1500);
      }}
    >
      <span aria-live="polite">{message ?? label}</span>
    </button>
  );
}
