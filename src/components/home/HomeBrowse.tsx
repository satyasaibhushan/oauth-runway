"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { directoryParams, type DirectoryQuery, type GateFilter, type HomeApp, type HomeStats } from "@/lib/home";
import { Directory } from "./Directory";
import { StatsStrip } from "./StatsStrip";

const OWN_PARAMS = ["gate", "managed", "q", "sort"];

/**
 * The stats strip and the directory share one filter state. It starts from
 * the URL on the server, so a shared link renders filtered with no flash, and
 * every change is written back so the list stays shareable.
 */
export function HomeBrowse({ apps, stats, initial }: { apps: HomeApp[]; stats: HomeStats; initial: DirectoryQuery }) {
  const [query, setQuery] = useState(initial);
  const directory = useRef<HTMLElement>(null);
  const mounted = useRef(false);

  const change = useCallback((patch: Partial<DirectoryQuery>) => setQuery((current) => ({ ...current, ...patch })), []);

  useEffect(() => {
    // The first render already matches the URL it came from.
    if (!mounted.current) {
      mounted.current = true;
      return;
    }
    // Typing changes the query on every key. Browsers cap how often the URL may change, so wait for a pause.
    const timer = window.setTimeout(() => {
      const params = new URLSearchParams(window.location.search);
      for (const name of OWN_PARAMS) params.delete(name);
      for (const [name, value] of new URLSearchParams(directoryParams(query))) params.set(name, value);
      const search = params.toString();
      try {
        window.history.replaceState(window.history.state, "", `${window.location.pathname}${search ? `?${search}` : ""}${window.location.hash}`);
      } catch {
        // The filter still works. Only the link is stale.
      }
    }, 200);
    return () => window.clearTimeout(timer);
  }, [query]);

  // A segment of the gate bar sets the matching pill and brings the list into view. Picking it again clears it.
  const pickGate = (gate: Exclude<GateFilter, "all">) => {
    change({ gate: query.gate === gate ? "all" : gate });
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    directory.current?.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
  };

  return (
    <>
      <StatsStrip stats={stats} gate={query.gate} onPickGate={pickGate} />
      <Directory apps={apps} stats={stats} query={query} onChange={change} sectionRef={directory} />
    </>
  );
}
