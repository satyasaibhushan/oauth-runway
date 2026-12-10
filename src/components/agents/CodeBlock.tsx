"use client";

import { useEffect, useRef, useState } from "react";
import { copyText } from "@/components/runway/copy";
import styles from "./agents.module.css";

/** A dark code well with a file bar and an in-place Copy that names what it copies. */
export function CodeBlock({ lang, title, code, open }: { lang: string; title: string; code: string; open?: string }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);
  return (
    <div className={styles.code}>
      <div className={styles.codeBar}>
        <span className={styles.lang}>{lang}</span>
        <span className={styles.codeTitle}>{title}</span>
        {open && (
          <a className={styles.codeAction} href={open} target="_blank" rel="noreferrer">
            Open in a new tab
          </a>
        )}
        <button
          type="button"
          className={styles.codeAction}
          aria-label={`Copy ${title}`}
          onClick={async () => {
            if (!(await copyText(code))) return;
            setCopied(true);
            if (timer.current) clearTimeout(timer.current);
            timer.current = setTimeout(() => setCopied(false), 1600);
          }}
        >
          <span aria-live="polite">{copied ? "Copied" : "Copy"}</span>
        </button>
      </div>
      <pre className={styles.pre} tabIndex={0}>
        <code>{code}</code>
      </pre>
    </div>
  );
}
