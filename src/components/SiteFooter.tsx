import Link from "next/link";
import { RunwayMark } from "@/components/ui/RunwayMark";

const LINKS: Array<{ href: string; label: string; internal?: boolean }> = [
  { href: "https://github.com/satyasaibhushan/oauth-runway", label: "Source on GitHub" },
  { href: "/for-agents", label: "API", internal: true },
  { href: "/llms.txt", label: "llms.txt" },
  { href: "/walkthrough.mp4", label: "Demo video" },
];

export function SiteFooter() {
  return (
    <footer className="site-footer mt-24 border-t border-line">
      <div className="wrap t-small flex flex-col gap-6 py-8 text-muted md:flex-row md:items-start md:justify-between md:gap-12">
        <div className="max-w-[60ch]">
          <p className="m-0 flex items-center gap-2 font-semibold text-ink">
            <RunwayMark size={16} />
            OAuth Runway
          </p>
          <p className="m-0 mt-2">
            An independent project. It is not affiliated with Composio or endorsed by it, and what it says about Composio comes from Composio&apos;s public
            docs. Review times change, so check the sources on each guide before you plan a launch around them.
          </p>
        </div>
        <nav aria-label="Footer" className="flex flex-none flex-wrap gap-x-5 gap-y-1">
          {LINKS.map((link) =>
            link.internal ? (
              <Link key={link.href} className="link-quiet" href={link.href}>
                {link.label}
              </Link>
            ) : (
              <a key={link.href} className="link-quiet" href={link.href}>
                {link.label}
              </a>
            ),
          )}
        </nav>
      </div>
    </footer>
  );
}
