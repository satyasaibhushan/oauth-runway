import { publicUrl } from "../generate/input";

export type SearchResult = { title: string; url: string };

function decode(html: string): string {
  const named: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
  return html.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, entity: string) => {
    if (entity[0] !== "#") return named[entity.toLowerCase()] ?? match;
    const hex = entity[1].toLowerCase() === "x";
    const code = Number.parseInt(entity.slice(hex ? 2 : 1), hex ? 16 : 10);
    return code <= 0x10ffff ? String.fromCodePoint(code) : match;
  });
}

export function readableText(html: string): string {
  return decode(html
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<(script|style|noscript|svg)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, "")
    .replace(/<[^>]+>/g, " "))
    .replace(/\s+/g, " ").trim();
}

export function parseDuckDuckGo(html: string): SearchResult[] {
  const hits = new Map<string, SearchResult>();
  for (const match of html.matchAll(/<a\s+([^>]+)>([\s\S]*?)<\/a>/gi)) {
    const attributes = match[1];
    const classes = /\bclass=["']([^"']+)["']/i.exec(attributes)?.[1]?.split(/\s+/);
    if (!classes?.some((name) => name === "result__a" || name === "result-link")) continue;
    const href = /\bhref=["']([^"']+)["']/i.exec(attributes)?.[1];
    if (!href) continue;
    try {
      const link = new URL(decode(href), "https://duckduckgo.com");
      const target = link.hostname === "duckduckgo.com" ? link.searchParams.get("uddg") : link.href;
      const url = target && publicUrl(target);
      const title = readableText(match[2]);
      if (url && title && !hits.has(url.href)) hits.set(url.href, { title, url: url.href });
    } catch {
      continue;
    }
  }
  return [...hits.values()];
}
