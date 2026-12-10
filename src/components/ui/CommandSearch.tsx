"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { SearchIcon } from "@/components/icons";
import { AppIcon } from "@/components/runway/AppIcon";
import { searchApps, type HomeApp } from "@/lib/home";
import { GatePill } from "./GatePill";
import { ArrowGlyph, PromptGlyph } from "./glyphs";

type Option = { id: string; href: string } & ({ kind: "app"; app: HomeApp } | { kind: "research"; label: string });

const isEditable = (target: EventTarget | null) =>
  target instanceof HTMLElement && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));

/**
 * One search over the whole library. Type a name, a provider, a slug or paste
 * a URL. Library matches come first and the last row always offers to
 * research the query live, so no search ends without a next step.
 *
 * `fill` sets the query from outside, such as a suggestion chip. Pass a new
 * object each time so the same suggestion can be picked twice.
 *
 * The header dialog mounts it with `inline`, where the results sit in the
 * dialog under the field and not in a floating list, `focusOnMount`, and
 * `hotkey` off, because the header owns "/" there.
 */
export function CommandSearch({ apps, autoFocus = false, fill, hotkey = true, focusOnMount = false, inline = false, onNavigate }: {
  apps: HomeApp[]; autoFocus?: boolean; fill?: { value: string } | null;
  hotkey?: boolean; focusOnMount?: boolean; inline?: boolean; onNavigate?: () => void;
}) {
  const router = useRouter();
  const id = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);

  const result = useMemo(() => searchApps(query, apps), [query, apps]);
  const options = useMemo<Option[]>(() => {
    const rows: Option[] = result.apps.map((app) => ({ kind: "app", id: `${id}-${app.slug}`, href: `/g/${app.slug}`, app }));
    if (result.research) {
      rows.push({ kind: "research", id: `${id}-research`, href: `/generate?q=${encodeURIComponent(result.research.query)}`, label: result.research.label });
    }
    return rows;
  }, [result, id]);
  const showing = open && options.length > 0;
  const current = options[Math.min(active, options.length - 1)];

  // "/" focuses the search from anywhere outside an editable field.
  useEffect(() => {
    if (!hotkey) return;
    const onKey = (event: globalThis.KeyboardEvent) => {
      // A modal on top of the page owns the keyboard.
      if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey || isEditable(event.target) || document.querySelector("dialog[open]")) return;
      event.preventDefault();
      inputRef.current?.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [hotkey]);

  useEffect(() => {
    if (focusOnMount) inputRef.current?.focus();
  }, [focusOnMount]);

  // Focus on load only where a keyboard is likely, so phones do not open theirs.
  useEffect(() => {
    if (autoFocus && window.matchMedia("(min-width: 1024px) and (pointer: fine)").matches) inputRef.current?.focus({ preventScroll: true });
  }, [autoFocus]);

  useEffect(() => {
    if (!fill) return;
    setQuery(fill.value);
    setActive(0);
    setOpen(true);
    inputRef.current?.focus();
  }, [fill]);

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      if (!options.length) return;
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      setOpen(true);
      setActive((index) => (showing ? (Math.min(index, options.length - 1) + step + options.length) % options.length : 0));
    } else if (event.key === "Enter") {
      if (!showing || !current) return;
      event.preventDefault();
      router.push(current.href);
      onNavigate?.();
    } else if (event.key === "Escape" && !inline) {
      // First press clears, second press leaves the field. In the dialog, Escape closes it.
      if (query) {
        setQuery("");
        setOpen(false);
      } else {
        inputRef.current?.blur();
      }
    }
  };

  return (
    <div className="cmd" data-inline={inline}>
      <label className="cmd-bar">
        <SearchIcon width={18} height={18} className="flex-none" />
        <span className="sr-only">Search apps or paste a URL</span>
        <input
          ref={inputRef}
          type="search"
          role="combobox"
          aria-expanded={showing}
          aria-controls={`${id}-list`}
          aria-activedescendant={showing && current ? current.id : undefined}
          aria-autocomplete="list"
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          enterKeyHint="go"
          className="cmd-input"
          placeholder={`Search ${apps.length} apps or paste a URL`}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(0);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => { if (!inline) setOpen(false); }}
          onKeyDown={onKeyDown}
        />
        {!inline && (
          <kbd className="kbd hidden sm:inline-grid" aria-hidden="true">
            /
          </kbd>
        )}
      </label>

      {/* Keeping the pointer from taking focus lets a click on a row land before the list closes. */}
      <ul id={`${id}-list`} role="listbox" aria-label="Search results" className="cmd-list" hidden={!showing} onMouseDown={(event) => event.preventDefault()}>
        {showing && (
          <>
            <li role="presentation" className="cmd-label t-micro">
              {result.apps.length ? result.heading : "Not in the library yet."}
            </li>
            {options.map((option, index) => {
              const selected = option === current;
              if (option.kind === "research") {
                return (
                  <li key={option.id} role="presentation">
                    {result.apps.length > 0 && <div className="cmd-sep" />}
                    <Link id={option.id} role="option" aria-selected={selected} href={option.href} className="cmd-opt cmd-opt-agent" onMouseEnter={() => setActive(index)} onClick={onNavigate}>
                      <span className="tone-agent inline-grid h-6 w-6 flex-none place-items-center rounded-md bg-agent-wash">
                        <PromptGlyph />
                      </span>
                      <span className="min-w-0 flex-1 truncate font-semibold">Research {option.label} live with an agent</span>
                      <span className="t-small hidden flex-none text-muted sm:inline">about 2 minutes</span>
                      <ArrowGlyph className="flex-none" />
                    </Link>
                  </li>
                );
              }
              const { app } = option;
              return (
                <li key={option.id} role="presentation">
                  <Link id={option.id} role="option" aria-selected={selected} href={option.href} className="cmd-opt" onMouseEnter={() => setActive(index)} onClick={onNavigate}>
                    <AppIcon name={app.name} path={app.icon} size={24} />
                    <span className="min-w-0 flex-1 truncate font-semibold">{app.name}</span>
                    <GatePill difficulty={app.difficulty} />
                    <span className="t-small hidden w-[44%] min-w-0 flex-none truncate text-muted md:block">{app.timing.text}</span>
                    <kbd className={`kbd hidden flex-none sm:inline-grid ${selected ? "" : "invisible"}`} aria-hidden="true">
                      Enter
                    </kbd>
                  </Link>
                </li>
              );
            })}
          </>
        )}
      </ul>
    </div>
  );
}
