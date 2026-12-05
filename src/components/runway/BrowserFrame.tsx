/** A screenshot in a browser frame whose address bar shows the real URL. */
export function BrowserFrame({ src, url, alt, width }: { src: string; url?: string | null; alt: string; width?: number }) {
  const shown = url ? displayUrl(url) : null;
  return (
    <figure className="browser m-0" style={width ? { width, maxWidth: "100%" } : undefined}>
      <div className="browser-bar">
        <span className="dots" aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
        <span className="mono min-w-0 flex-1 truncate rounded bg-panel px-2 text-[11px] leading-[18px] text-muted">{shown ?? "Screenshot"}</span>
      </div>
      <a href={src} target="_blank" rel="noreferrer" className="block" aria-label={`Open full screenshot: ${alt}`}>
        {/* eslint-disable-next-line @next/next/no-img-element -- served by a route handler, sizes vary */}
        <img src={src} alt={alt} loading="lazy" />
      </a>
    </figure>
  );
}

/** "accounts.google.com/v3/signin" from a full URL, without query or fragment. */
export function displayUrl(url: string): string {
  try {
    const parsed = new URL(url);
    return `${parsed.hostname}${parsed.pathname === "/" ? "" : parsed.pathname}`;
  } catch {
    return url;
  }
}
