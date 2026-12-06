import Link from "next/link";

export function SiteFooter() {
  return (
    <footer className="site-footer mt-24 border-t border-line bg-panel">
      <div className="wrap t-small muted flex flex-wrap items-start justify-between gap-x-10 gap-y-3 py-8">
        <p className="m-0 max-w-[62ch]">
          OAuth Runway is an independent demo. It cites Composio&apos;s public docs and is not affiliated with Composio. Review times change, so check
          the sources on each guide before you plan a launch around them.
        </p>
        <p className="m-0 flex flex-wrap gap-x-5 gap-y-1">
          <a className="link-quiet" href="https://github.com/satyasaibhushan/oauth-runway">
            Source on GitHub
          </a>
          <a className="link-quiet" href="/walkthrough.mp4">
            Demo video
          </a>
          <Link className="link-quiet" href="/for-agents">
            API
          </Link>
          <a className="link-quiet" href="/llms.txt">
            llms.txt
          </a>
        </p>
      </div>
    </footer>
  );
}
