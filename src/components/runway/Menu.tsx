"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { copyText } from "./copy";

export type MenuItem =
  | { label: string; href: string; external?: boolean }
  | { label: string; onSelect: () => void }
  | { label: string; copy: () => string; copiedLabel?: string };

/** A button that opens a list of actions. Arrow keys move, Escape closes and returns focus. */
export function Menu({ label, items, icon, align = "right" }: { label: string; items: MenuItem[]; icon?: ReactNode; align?: "left" | "right" }) {
  const [open, setOpen] = useState(false);
  const [flash, setFlash] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    const first = root.current?.querySelector<HTMLElement>("[role=menuitem]");
    first?.focus();
    const onDown = (event: MouseEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  const onKeyDown = (event: React.KeyboardEvent) => {
    const entries = [...(root.current?.querySelectorAll<HTMLElement>("[role=menuitem]") ?? [])];
    const index = entries.indexOf(document.activeElement as HTMLElement);
    if (event.key === "Escape") {
      setOpen(false);
      button.current?.focus();
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      entries[(index + 1) % entries.length]?.focus();
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      entries[(index - 1 + entries.length) % entries.length]?.focus();
    } else if (event.key === "Tab") {
      setOpen(false);
    }
  };

  return (
    <div ref={root} className="relative" onKeyDown={onKeyDown}>
      <button
        ref={button}
        type="button"
        className="btn btn-secondary w-9 px-0"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((value) => !value)}
      >
        {icon ?? (
          <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" fill="currentColor">
            <circle cx="3.5" cy="8" r="1.3" />
            <circle cx="8" cy="8" r="1.3" />
            <circle cx="12.5" cy="8" r="1.3" />
          </svg>
        )}
      </button>
      {open && (
        <div id={id} role="menu" aria-label={label} className={`pop top-[calc(100%+6px)] ${align === "right" ? "right-0" : "left-0"}`}>
          {items.map((item) => {
            if ("href" in item)
              return (
                <a
                  key={item.label}
                  role="menuitem"
                  className="pop-item"
                  href={item.href}
                  {...(item.external ? { target: "_blank", rel: "noreferrer" } : {})}
                  onClick={() => setOpen(false)}
                >
                  {item.label}
                </a>
              );
            return (
              <button
                key={item.label}
                type="button"
                role="menuitem"
                className="pop-item"
                onClick={async () => {
                  if ("copy" in item) {
                    if (await copyText(item.copy())) {
                      setFlash(item.label);
                      setTimeout(() => {
                        setFlash(null);
                        setOpen(false);
                      }, 900);
                    }
                    return;
                  }
                  item.onSelect();
                  setOpen(false);
                }}
              >
                {"copy" in item && flash === item.label ? (item.copiedLabel ?? "Copied") : item.label}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
