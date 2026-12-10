"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { MoonIcon, SearchIcon, SunIcon } from "@/components/icons";
import { RunwayMark } from "@/components/ui/RunwayMark";
import { SearchDialog, loadSearchApps } from "@/components/ui/SearchDialog";
import { PLAN_EVENT, storedPlanHref, useStoredPlanCount } from "@/lib/use-plan";

const LINKS = [
  { href: "/", label: "Guides", match: (path: string) => path === "/" || path.startsWith("/g/") },
  { href: "/generate", label: "Research an app", match: (path: string) => path.startsWith("/generate") },
  { href: "/findings", label: "Findings", match: (path: string) => path.startsWith("/findings") },
  { href: "/for-agents", label: "API", match: (path: string) => path.startsWith("/for-agents") },
];

/** Page colors behind the browser chrome, kept in step with the tokens in globals.css. */
const THEME_COLOR = { dark: "#13110e", light: "#faf9f7" } as const;

/** Dark unless the visitor picked light. The script in layout.tsx applies a stored choice before first paint. */
function currentTheme(): "dark" | "light" {
  return document.documentElement.dataset.theme === "light" ? "light" : "dark";
}

function applyTheme(theme: "dark" | "light") {
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", THEME_COLOR[theme]);
}

function ThemeButton() {
  // A stored light theme is already on <html>. This only brings the browser chrome in line with it.
  useEffect(() => applyTheme(currentTheme()), []);
  const toggle = () => {
    const next = currentTheme() === "dark" ? "light" : "dark";
    applyTheme(next);
    try {
      localStorage.setItem("theme", next);
    } catch {
      // Private mode: the choice lasts for this page only.
    }
  };
  return (
    <button type="button" className="icon-btn" onClick={toggle} aria-label="Switch between dark and light theme" title="Switch theme">
      <SunIcon className="hidden-in-light" />
      <MoonIcon className="hidden-in-dark" />
    </button>
  );
}

/** The visitor's stack, always one click away. The count follows every plan write in this tab and others. */
function StackLink() {
  const count = useStoredPlanCount();
  const [href, setHref] = useState("/plan");
  const previous = useRef<number | null>(null);
  const [bump, setBump] = useState(0);

  // Progress changes the link without changing the count, so follow every plan write.
  useEffect(() => {
    const sync = () => setHref(storedPlanHref());
    sync();
    window.addEventListener(PLAN_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(PLAN_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  // Bump when an app is added, never for the first read of a stored stack.
  useEffect(() => {
    if (previous.current !== null && count > previous.current) setBump((value) => value + 1);
    previous.current = count;
  }, [count]);

  return (
    <Link href={href} className="btn btn-secondary btn-sm" aria-label={count ? `Your stack, ${count} ${count === 1 ? "app" : "apps"}` : "Your stack, empty"}>
      Stack
      {count > 0 && (
        <span key={bump} className={`tnum ${bump ? "stack-bump" : ""}`}>
          ({count})
        </span>
      )}
    </Link>
  );
}

export function SiteHeader() {
  const pathname = usePathname() ?? "/";
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [searching, setSearching] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setOpen(false);
    setSearching(false);
  }, [pathname]);

  // "/" opens the search from any page. The home page has its own search field, which takes the key there.
  useEffect(() => {
    if (pathname === "/") return;
    const onKey = (event: KeyboardEvent) => {
      const target = event.target;
      const editable = target instanceof HTMLElement && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));
      if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey || editable || document.querySelector("dialog[open]")) return;
      event.preventDefault();
      setSearching(true);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [pathname]);
  const openSearch = () => {
    setOpen(false);
    setSearching(true);
  };
  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent ? event.key === "Escape" : !menuRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  // The hairline under the header shows only once content scrolls beneath it.
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <header className="site-header" data-scrolled={scrolled}>
      <div className="wrap flex h-full items-center gap-4 md:gap-6">
        <Link href="/" className="flex flex-none items-center gap-2 rounded-md text-[15px] font-semibold tracking-[-0.005em] no-underline" aria-label="OAuth Runway, home">
          <RunwayMark />
          OAuth Runway
        </Link>
        <nav aria-label="Main" className="hidden items-center gap-0.5 md:flex">
          {LINKS.map((link) => (
            <Link key={link.href} href={link.href} className="nav-link" aria-current={link.match(pathname) ? "page" : undefined}>
              {link.label}
            </Link>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-1.5">
          <button type="button" className="search-trigger hidden md:inline-flex" aria-haspopup="dialog" aria-keyshortcuts="/" onClick={openSearch}
            onPointerEnter={() => void loadSearchApps().catch(() => undefined)} onFocus={() => void loadSearchApps().catch(() => undefined)}>
            <SearchIcon width={14} height={14} />
            Search
            <kbd className="kbd" aria-hidden="true">/</kbd>
          </button>
          <ThemeButton />
          <StackLink />
          <div ref={menuRef} className="relative md:hidden">
            <button type="button" className="icon-btn" aria-expanded={open} aria-controls="site-menu" aria-label="Menu" onClick={() => setOpen((value) => !value)}>
              <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
                <path d={open ? "M4 4l10 10M14 4L4 14" : "M3 5h12M3 9h12M3 13h12"} stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
              </svg>
            </button>
            {open && (
              <nav id="site-menu" aria-label="Main" className="pop right-0 top-11">
                <button type="button" className="pop-item" aria-haspopup="dialog" onClick={openSearch}>
                  <SearchIcon width={14} height={14} />
                  Search guides
                </button>
                {LINKS.map((link) => (
                  <Link key={link.href} href={link.href} className="pop-item" aria-current={link.match(pathname) ? "page" : undefined}>
                    {link.label}
                  </Link>
                ))}
              </nav>
            )}
          </div>
        </div>
      </div>
      <SearchDialog open={searching} onClose={() => setSearching(false)} />
    </header>
  );
}
