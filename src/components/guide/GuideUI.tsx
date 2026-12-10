"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { CheckIcon, CopyIcon } from "@/components/icons";
import { copyText } from "@/components/runway/copy";
import type { Guide } from "@/lib/guide-schema";
import styles from "./workbench.module.css";

/**
 * Copies text and says so. `icon` renders the 32px square button used in dense
 * rows: the label moves to the accessible name and the tooltip, and the
 * result is announced without changing the button's width.
 */
export function CopyControl({ label, getText, copied = "Copied", disabled, name, icon = false, ghost = false }: {
  label: string; getText: () => string | Promise<string>; copied?: string; disabled?: boolean; name?: string; icon?: boolean; ghost?: boolean;
}) {
  const [feedback, setFeedback] = useState("");
  const [ok, setOk] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  async function copy() {
    let done = false;
    try {
      done = await copyText(await getText());
      setFeedback(done ? copied : "Could not copy");
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : "Could not copy");
    }
    setOk(done);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => { setFeedback(""); setOk(false); }, 3200);
  }
  if (icon) return (
    <button type="button" disabled={disabled} className={styles.iconButton} onClick={copy} aria-label={name ?? label} title={feedback || label} data-done={ok}>
      {ok ? <CheckIcon /> : <CopyIcon />}
      <span className="sr-only" aria-live="polite">{feedback}</span>
    </button>
  );
  return (
    <button type="button" disabled={disabled} className={ghost ? styles.ghost : styles.secondary} onClick={copy} aria-label={name}>
      {ghost && (ok ? <CheckIcon /> : <CopyIcon />)}
      <span aria-live="polite">{feedback || label}</span>
    </button>
  );
}

export function downloadFile(filename: string, mime: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

type Tone = "instant" | "wait" | "wall" | "agent" | "unknown";

export function Tag({ tone, children }: { tone: Tone; children: ReactNode }) {
  return <span className={styles.tag} data-tone={tone}>{children}</span>;
}

export function Citations({ sources, ids }: { sources: Guide["sources"]; ids?: string[] }) {
  const numbers = sources.flatMap(({ id }, index) => ids?.includes(id) ? [index + 1] : []);
  if (!numbers.length) return null;
  return (
    <sup className={styles.citations}>
      {numbers.map((number) => (
        <a key={number} href={`#source-${number}`} aria-label={`Source ${number}`} onClick={() => {
          const details = document.getElementById("sources");
          if (details instanceof HTMLDetailsElement) details.open = true;
        }}>{number}</a>
      ))}
    </sup>
  );
}

export function SourceLinks({ sources, ids }: { sources: Guide["sources"]; ids?: string[] }) {
  return sources.filter(({ id }) => ids?.includes(id)).map(({ id, title, url }) => (
    <a key={id} className={styles.link} href={url} target="_blank" rel="noreferrer">{title} ↗</a>
  ));
}

export function ExternalLink({ href, children }: { href: string; children: ReactNode }) {
  return <a className={styles.secondary} href={href} target="_blank" rel="noreferrer">{children} <span aria-hidden="true">↗</span></a>;
}

export function Sheet({ title, open, onClose, children }: { title: string; open: boolean; onClose: () => void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const id = useId();
  useEffect(() => {
    const node = dialog.current;
    if (open && node && !node.open) {
      node.showModal();
      heading.current?.focus();
    } else if (!open && node?.open) node.close();
  }, [open]);
  return (
    <dialog
      ref={dialog}
      className={styles.sheet}
      aria-labelledby={id}
      onClose={onClose}
      onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}
    >
      <div className={styles.sheetInner}>
        <div className={styles.sheetHandle} aria-hidden="true" />
        <header className={styles.split}>
          <h2 id={id} ref={heading} tabIndex={-1}>{title}</h2>
          <button type="button" className={styles.secondary} onClick={onClose}>Close</button>
        </header>
        {children}
      </div>
    </dialog>
  );
}

export function nextChoice(event: KeyboardEvent, index: number, count: number): number | null {
  if (event.key === "Home") return 0;
  if (event.key === "End") return count - 1;
  if (["ArrowRight", "ArrowDown"].includes(event.key)) return (index + 1) % count;
  if (["ArrowLeft", "ArrowUp"].includes(event.key)) return (index + count - 1) % count;
  return null;
}
