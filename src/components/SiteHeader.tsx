"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Logo, MoonIcon, SunIcon } from "@/components/icons";

const LINKS = [
  { href: "/", label: "Library", match: (path: string) => path === "/" || path.startsWith("/g/") },
  { href: "/generate", label: "Generate", match: (path: string) => path.startsWith("/generate") },
  { href: "/findings", label: "Findings", match: (path: string) => path.startsWith("/findings") },
  { href: "/for-agents", label: "For agents", match: (path: string) => path.startsWith("/for-agents") },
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

export function SiteHeader() {
  const pathname = usePathname() ?? "/";
  return (
    <header className="site-header on-tarmac">
      <div className="wrap flex flex-wrap items-center gap-x-6 gap-y-1 py-2.5">
        <Link href="/" className="flex items-center gap-2.5 no-underline" aria-label="OAuth Runway, library">
          <Logo />
          <span className="display text-[1.375rem] text-[var(--on-tarmac)]">OAuth Runway</span>
        </Link>
        <button type="button" className="icon-btn order-2 ml-auto sm:order-3 sm:ml-0" onClick={toggleTheme} aria-label="Switch between light and dark theme">
          <SunIcon className="hidden-in-light" />
          <MoonIcon className="hidden-in-dark" />
        </button>
        <nav aria-label="Main" className="order-3 -mx-2.5 flex w-full items-center gap-0.5 sm:order-2 sm:mx-0 sm:ml-auto sm:w-auto sm:gap-1">
          {LINKS.map((link) => (
            <Link key={link.href} href={link.href} className="nav-link" aria-current={link.match(pathname) ? "page" : undefined}>
              {link.label}
            </Link>
          ))}
        </nav>
      </div>
    </header>
  );
}
