"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { MoonIcon, SunIcon } from "@/components/icons";
import { PLAN_EVENT, storedPlanHref, useStoredPlanCount } from "@/lib/use-plan";

const LINKS = [
  { href: "/#guides", label: "Guides", match: (path: string) => path.startsWith("/g/") },
  { href: "/generate", label: "Research an app", match: (path: string) => path.startsWith("/generate") },
  { href: "/findings", label: "What we learned", match: (path: string) => path.startsWith("/findings") },
  { href: "/for-agents", label: "API", match: (path: string) => path.startsWith("/for-agents") },
];

function toggleTheme() {
  const root = document.documentElement;
  const systemDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  const current = root.dataset.theme ?? (systemDark ? "dark" : "light");
  const next = current === "dark" ? "light" : "dark";
  root.dataset.theme = next;
  try {
    localStorage.setItem("theme", next);
  } catch {
    // Private mode: the choice lasts for this page only.
  }
}

/** The mark: an ink hold line, then an amber wait bar. */
export function RunwayMark({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden="true" className="flex-none">
      <rect x="2" y="4" width="2.5" height="12" rx="1" fill="var(--ink)" />
      <rect x="6.5" y="7" width="7" height="6" fill="var(--wait)" stroke="var(--wait-line)" strokeWidth="1" />
      <path d="M13.5 7.5h4v5h-4" fill="var(--wait-wash)" stroke="var(--wait-line)" strokeWidth="1" strokeDasharray="2 1.5" />
    </svg>
  );
}

function ThemeButton() {
  return (
    <button type="button" className="icon-btn" onClick={toggleTheme} aria-label="Switch between light and dark theme">
      <SunIcon className="hidden-in-light" />
      <MoonIcon className="hidden-in-dark" />
    </button>
  );
}

function PlanLink() {
  const count = useStoredPlanCount();
  const [href, setHref] = useState("/plan");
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
  if (!count) return null;
  return (
    <Link href={href} className="btn btn-secondary btn-sm tnum">
      Your plan ({count})
    </Link>
  );
}

export function SiteHeader() {
  const pathname = usePathname() ?? "/";
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => setOpen(false), [pathname]);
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

  return (
    <header className="site-header">
      <div className="wrap flex h-full items-center gap-6">
        <Link href="/" className="flex items-center gap-2 rounded-md text-[15px] font-semibold tracking-[-0.005em] no-underline" aria-label="OAuth Runway, home">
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
        <div className="ml-auto flex items-center gap-2">
          <ThemeButton />
          <PlanLink />
          <div ref={menuRef} className="relative md:hidden">
            <button type="button" className="icon-btn" aria-expanded={open} aria-controls="site-menu" aria-label="Menu" onClick={() => setOpen((value) => !value)}>
              <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
                <path d={open ? "M4 4l10 10M14 4L4 14" : "M3 5h12M3 9h12M3 13h12"} stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
              </svg>
            </button>
            {open && (
              <nav id="site-menu" aria-label="Main" className="pop right-0 top-11">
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
    </header>
  );
}
