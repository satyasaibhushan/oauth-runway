import Link from "next/link";

export function SiteFooter() {
  return (
    <footer className="site-footer mt-20 border-t border-line">
      <div className="wrap small muted flex flex-wrap items-start justify-between gap-x-10 gap-y-3 py-7">
        <p className="m-0 max-w-[62ch]">
          OAuth Runway is an independent demo. It cites Composio&apos;s public docs and is not affiliated with Composio. Review times
          change, so check the sources on each guide before you plan a launch around them.
        </p>
        <p className="m-0 flex flex-wrap gap-x-5 gap-y-1">
          <a className="link" href="/walkthrough.mp4">
            3-minute walkthrough
          </a>
          <a className="link" href="https://github.com/satyasaibhushan/oauth-runway">
            Source on GitHub
          </a>
          <Link className="link" href="/for-agents">
            API for agents
          </Link>
          <a className="link" href="/llms.txt">
            llms.txt
          </a>
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- a JSON route handler, not a page */}
          <a className="link" href="/api/guides">
            Guide index (JSON)
          </a>
        </p>
      </div>
    </footer>
  );
}
