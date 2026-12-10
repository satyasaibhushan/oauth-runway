"use client";

import { useEffect, useRef, useState } from "react";
import type { HomeApp } from "@/lib/home";
import { CommandSearch } from "./CommandSearch";

let cache: HomeApp[] | null = null;
let pending: Promise<HomeApp[]> | null = null;

/** The library rows, fetched once per page load and shared by every open of the dialog. */
export function loadSearchApps(): Promise<HomeApp[]> {
  if (cache) return Promise.resolve(cache);
  pending ??= fetch("/api/search")
    .then((response) => (response.ok ? (response.json() as Promise<{ apps: HomeApp[] }>) : Promise.reject(new Error("Search is unavailable"))))
    .then(({ apps }) => (cache = apps))
    .finally(() => {
      pending = null;
    });
  return pending;
}

/**
 * The library search as a modal, opened from the header or with "/" on any
 * page. It is the same CommandSearch the home page uses, so a query finds
 * the same rows and ends with the same offer to research the app live.
 */
export function SearchDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [apps, setApps] = useState<HomeApp[] | null>(cache);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    if (!open) {
      if (node.open) node.close();
      return;
    }
    if (!node.open) node.showModal();
    let cancelled = false;
    setFailed(false);
    loadSearchApps().then(
      (loaded) => { if (!cancelled) setApps(loaded); },
      () => { if (!cancelled) setFailed(true); },
    );
    return () => { cancelled = true; };
  }, [open]);

  return (
    <dialog
      ref={dialog}
      className="search-dialog"
      aria-label="Search all guides"
      onClose={onClose}
      onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}
    >
      {open && (
        <div className="search-dialog-body">
          {apps ? (
            <CommandSearch apps={apps} hotkey={false} focusOnMount inline onNavigate={onClose} />
          ) : (
            <p className="t-small m-0 px-4 py-4 text-muted" role="status">{failed ? "Search could not load. Check your connection and try again." : "Loading the library."}</p>
          )}
          <p className="search-dialog-foot t-micro" aria-hidden="true">
            <span><kbd className="kbd">↑</kbd> <kbd className="kbd">↓</kbd> to move</span>
            <span><kbd className="kbd">Enter</kbd> to open</span>
            <span><kbd className="kbd">Esc</kbd> to close</span>
          </p>
        </div>
      )}
    </dialog>
  );
}
