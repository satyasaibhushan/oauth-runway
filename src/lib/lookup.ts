export type LookupGuide = {
  slug: string;
  name: string;
  provider?: string;
  website?: string;
  developerPortal?: string;
  knownHosts?: readonly string[];
  aliases?: readonly string[];
};

export type LookupResult =
  | { kind: "match"; slug: string }
  | { kind: "ambiguous"; candidates: string[] }
  | { kind: "none"; query: string };

const knownApps = new Map<string, Pick<LookupGuide, "aliases" | "knownHosts">>([
  ["gmail", { aliases: ["Google Mail"] }],
  ["outlook", {
    aliases: ["Microsoft Outlook"],
    knownHosts: ["outlook.office.com", "outlook.office365.com", "outlook.live.com"],
  }],
]);

function nameKey(value: string): string {
  return value.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, " ").trim();
}

function address(value: string): { host: string; path: string } | undefined {
  try {
    const url = new URL(value.includes("://") ? value : `https://${value}`);
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.port) return;
    const host = url.hostname.replace(/^www\./, "").replace(/\.$/, "");
    if (!host.includes(".")) return;
    return { host, path: url.pathname.replace(/\/+$/, "") };
  } catch {
    return;
  }
}

function result(slugs: Iterable<string>, query: string): LookupResult {
  const candidates = [...new Set(slugs)].sort();
  if (candidates.length === 1) return { kind: "match", slug: candidates[0] };
  if (candidates.length > 1) return { kind: "ambiguous", candidates };
  return { kind: "none", query };
}

function aliases(guide: LookupGuide): string[] {
  return [guide.name, guide.slug, ...(guide.aliases ?? []), ...(knownApps.get(guide.slug)?.aliases ?? [])].map(nameKey);
}

function completes(key: string, name: string): boolean {
  const padded = ` ${name} `;
  const lastWordLength = key.length - key.lastIndexOf(" ") - 1;
  return padded.includes(` ${key} `) || (lastWordLength >= 3 && padded.includes(` ${key}`));
}

export function resolveLookup(input: string, guides: readonly LookupGuide[]): LookupResult {
  const query = input.normalize("NFKC").trim().replace(/\s+/g, " ");
  if (query.includes("://") || /^[^\s/]+\.[a-z]{2,}\.?(?:[:/?#]|$)/i.test(query)) {
    const requested = address(query);
    if (!requested) return { kind: "none", query };
    const hostMatches = new Set<string>();
    const pathMatches = new Set<string>();
    let longestPath = -1;
    for (const guide of guides) {
      const urls = [
        guide.website, guide.developerPortal,
        ...(guide.knownHosts ?? []), ...(knownApps.get(guide.slug)?.knownHosts ?? []),
      ];
      for (const url of urls) {
        const stored = url && address(url);
        if (!stored || stored.host !== requested.host) continue;
        hostMatches.add(guide.slug);
        if (stored.path !== requested.path && (!stored.path || !requested.path.startsWith(`${stored.path}/`))) continue;
        if (stored.path.length < longestPath) continue;
        if (stored.path.length > longestPath) pathMatches.clear();
        longestPath = stored.path.length;
        pathMatches.add(guide.slug);
      }
    }
    // A shared host with no matching product path is ambiguous.
    return result(pathMatches.size ? pathMatches : hostMatches, query);
  }

  const key = nameKey(query);
  if (!key) return { kind: "none", query };
  const exact = guides.filter((guide) => aliases(guide).includes(key));
  if (exact.length) return result(exact.map((guide) => guide.slug), query);

  // Only complete a final word after three letters. A missing product word
  // cannot be inferred from a provider name or a similar sibling product.
  const fuzzy = guides.filter((guide) => aliases(guide).some((name) => completes(key, name)));
  const only = fuzzy.length === 1 ? fuzzy[0] : undefined;
  if (only?.provider && completes(key, nameKey(only.provider))) {
    return { kind: "none", query };
  }
  return result(fuzzy.map((guide) => guide.slug), query);
}
