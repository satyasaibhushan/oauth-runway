"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { AppIcon } from "@/components/runway/AppIcon";
import { resolveLookup } from "@/lib/lookup";
import { SUGGESTED, gateLabel, waitText, type PickerApp } from "./apps";

type Row = { kind: "app"; app: PickerApp; added: boolean } | { kind: "research"; query: string };

const MAX_ROWS = 7;

function containsMatches(query: string, apps: PickerApp[]): PickerApp[] {
  const key = query.toLowerCase();
  const slugKey = key.replace(/\s+/g, "-");
  const hits = apps.filter((app) => app.name.toLowerCase().includes(key) || app.slug.includes(slugKey) || app.provider.toLowerCase().includes(key));
  const starts = (app: PickerApp) => (app.name.toLowerCase().startsWith(key) ? 0 : 1);
  return hits.sort((a, b) => starts(a) - starts(b) || a.name.localeCompare(b.name));
}

/**
 * The rows for a query. The resolver decides the first row: its match, its
 * ambiguous candidates, or the research row when nothing in the library
 * matches. Name matches fill in after it. Enter picks the active row and a
 * click picks the clicked row, through the same `choose`.
 */
function rowsFor(query: string, apps: PickerApp[], selected: Set<string>): { rows: Row[]; ambiguous: boolean } {
  const text = query.trim();
  if (!text) return { rows: [], ambiguous: false };
  const bySlug = new Map(apps.map((app) => [app.slug, app]));
  const resolved = resolveLookup(text, apps);
  const contains = containsMatches(text, apps);
  let lead: PickerApp[] = [];
  if (resolved.kind === "match") lead = [bySlug.get(resolved.slug)!];
  if (resolved.kind === "ambiguous") lead = resolved.candidates.map((slug) => bySlug.get(slug)!).sort((a, b) => a.name.localeCompare(b.name));
  const ordered = [...lead, ...contains.filter((app) => !lead.includes(app))].filter(Boolean).slice(0, MAX_ROWS);
  const rows: Row[] = ordered.map((app) => ({ kind: "app", app, added: selected.has(app.slug) }));
  if (resolved.kind === "none") rows.push({ kind: "research", query: text });
  return { rows, ambiguous: resolved.kind === "ambiguous" };
}

export function AppPicker({
  apps,
  selected,
  onAdd,
  onRemove,
  label = "Apps your users need to connect",
  suggestions = true,
  autoFocus = false,
}: {
  apps: PickerApp[];
  /** Slugs already picked, in pick order. */
  selected: string[];
  onAdd: (slug: string) => void;
  onRemove: (slug: string) => void;
  label?: string;
  suggestions?: boolean;
  autoFocus?: boolean;
}) {
  const router = useRouter();
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [focused, setFocused] = useState(false);
  // The full placeholder runs past a phone-width field, so phones get the short one.
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const query = window.matchMedia("(max-width: 520px)");
    const sync = () => setNarrow(query.matches);
    sync();
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);

  const bySlug = useMemo(() => new Map(apps.map((app) => [app.slug, app])), [apps]);
  const selectedSet = useMemo(() => new Set(selected), [selected]);
  const { rows, ambiguous } = useMemo(() => rowsFor(query, apps, selectedSet), [query, apps, selectedSet]);
  const open = focused && rows.length > 0;
  const activeIndex = Math.min(active, Math.max(0, rows.length - 1));
  const chips = selected.map((slug) => bySlug.get(slug)).filter((app): app is PickerApp => Boolean(app));
  const suggested = SUGGESTED.map((slug) => bySlug.get(slug)).filter((app): app is PickerApp => Boolean(app) && !selectedSet.has(app!.slug));

  const choose = (row: Row) => {
    if (row.kind === "research") {
      router.push(`/generate?q=${encodeURIComponent(row.query)}`);
      return;
    }
    if (!row.added) onAdd(row.app.slug);
    setQuery("");
    setActive(0);
    input.current?.focus();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown" && rows.length) {
      event.preventDefault();
      setActive((activeIndex + 1) % rows.length);
    } else if (event.key === "ArrowUp" && rows.length) {
      event.preventDefault();
      setActive((activeIndex - 1 + rows.length) % rows.length);
    } else if (event.key === "Enter") {
      if (!rows.length) return;
      event.preventDefault();
      choose(rows[activeIndex]);
    } else if (event.key === "Escape") {
      setQuery("");
    } else if (event.key === "Backspace" && !query && chips.length) {
      onRemove(chips[chips.length - 1].slug);
    }
  };

  const optionId = (index: number) => `${id}-option-${index}`;

  return (
    <div>
      <label htmlFor={`${id}-input`} className="sr-only">
        {label}
      </label>
      <div className="relative">
        <div
          className="flex min-h-12 cursor-text flex-wrap items-center gap-1.5 rounded-lg border border-line-strong bg-panel px-2.5 py-1.5 shadow-[0_1px_2px_rgb(0_0_0/0.04)] transition-colors focus-within:border-agent focus-within:shadow-[0_0_0_3px_color-mix(in_oklab,var(--agent)_18%,transparent)] hover:border-ink/40"
          onClick={() => input.current?.focus()}
        >
          <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" className="muted ml-1 mr-0.5 flex-none">
            <circle cx="7" cy="7" r="4.75" fill="none" stroke="currentColor" strokeWidth="1.5" />
            <path d="m10.5 10.5 3 3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
          {chips.map((app) => (
            <span key={app.slug} className="inline-flex h-8 items-center gap-1.5 rounded-md border border-line bg-sunken pl-1 pr-0.5 text-[14px] font-semibold">
              <AppIcon name={app.name} path={app.icon} size={24} />
              {app.name}
              <button
                type="button"
                className="inline-grid h-6 w-6 cursor-pointer place-items-center rounded border-0 bg-transparent text-muted hover:bg-line hover:text-ink"
                aria-label={`Remove ${app.name}`}
                onClick={(event) => {
                  event.stopPropagation();
                  onRemove(app.slug);
                }}
              >
                <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
                  <path d="M2 2l6 6M8 2 2 8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                </svg>
              </button>
            </span>
          ))}
          <input
            ref={input}
            id={`${id}-input`}
            type="text"
            role="combobox"
            aria-expanded={open}
            aria-controls={`${id}-listbox`}
            aria-autocomplete="list"
            aria-activedescendant={open ? optionId(activeIndex) : undefined}
            autoComplete="off"
            spellCheck={false}
            autoFocus={autoFocus}
            value={query}
            placeholder={chips.length ? "Add another app" : narrow ? `Search ${apps.length} apps or any website` : `Search ${apps.length} apps, or type any app name or website`}
            className="h-9 min-w-[12ch] flex-1 border-0 bg-transparent px-1 text-[15px] text-ink outline-none placeholder:text-muted focus-visible:outline-none"
            onChange={(event) => {
              setQuery(event.target.value);
              setActive(0);
            }}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            onKeyDown={onKeyDown}
          />
        </div>

        <ul
          id={`${id}-listbox`}
          role="listbox"
          aria-label="Matching apps"
          hidden={!open}
          className="absolute inset-x-0 top-[calc(100%+6px)] z-40 m-0 max-h-[380px] list-none overflow-auto rounded-[10px] border border-line bg-panel p-1.5 shadow-[var(--shadow-pop)]"
        >
          {ambiguous && (
            <li role="presentation" className="t-small muted px-2.5 pb-1 pt-1">
              Several apps match. Pick one.
            </li>
          )}
          {rows.map((row, index) => (
            <li
              key={row.kind === "app" ? row.app.slug : "research"}
              id={optionId(index)}
              role="option"
              aria-selected={index === activeIndex}
              aria-disabled={row.kind === "app" && row.added ? true : undefined}
              className={`flex cursor-pointer items-center gap-3 rounded-md px-2.5 py-2 ${index === activeIndex ? "bg-sunken" : ""}`}
              onMouseDown={(event) => event.preventDefault()}
              onMouseMove={() => index !== activeIndex && setActive(index)}
              onClick={() => choose(row)}
            >
              {row.kind === "app" ? (
                <>
                  <AppIcon name={row.app.name} path={row.app.icon} size={24} />
                  <span className="flex min-w-0 flex-1 flex-col sm:flex-row sm:items-baseline sm:gap-3">
                    <span className="truncate text-[14px] font-semibold">
                      {row.app.name}
                      {row.app.provider !== row.app.name && !row.app.provider.includes(row.app.name) && <span className="muted ml-1.5 font-normal">{row.app.provider}</span>}
                    </span>
                    <span className="t-small muted truncate sm:ml-auto">
                      {row.added ? "In your plan" : `${gateLabel(row.app)}, ${waitText(row.app.prodDays).toLowerCase()}`}
                    </span>
                  </span>
                  {row.added && (
                    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true" className="flex-none text-done">
                      <path d="M3 7.3 5.8 10 11 4" stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  )}
                </>
              ) : (
                <>
                  <span aria-hidden="true" className="inline-grid h-6 w-6 flex-none place-items-center rounded-md border border-dashed border-line-strong text-muted">
                    <svg width="12" height="12" viewBox="0 0 12 12">
                      <path d="M6 2v8M2 6h8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                    </svg>
                  </span>
                  <span className="min-w-0 flex-1 text-[14px]">
                    {rows.length > 1 ? (
                      <>
                        Not listed? <span className="font-semibold text-agent">Research &ldquo;{row.query}&rdquo; now</span>
                      </>
                    ) : (
                      <>
                        <span className="font-semibold">{row.query}</span> is not in the library. <span className="font-semibold text-agent">Research it now</span>
                      </>
                    )}
                    <span className="muted">, about 2 minutes.</span>
                  </span>
                </>
              )}
            </li>
          ))}
        </ul>
      </div>

      {suggestions && suggested.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          <span className="t-small muted mr-1">Try:</span>
          {suggested.map((app) => (
            <button
              key={app.slug}
              type="button"
              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-line bg-panel pl-1 pr-2.5 text-[13px] font-semibold text-ink hover:border-line-strong hover:bg-sunken"
              onClick={() => onAdd(app.slug)}
            >
              <AppIcon name={app.name} path={app.icon} size={24} />
              {app.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
