import { isIP } from "node:net";
import { resolveLookup, type LookupGuide } from "../lookup";

export class GenerationError extends Error {
  constructor(message: string, readonly retryable = false) {
    super(message);
  }
}

export class AmbiguousQueryError extends GenerationError {
  constructor(readonly candidates: string[]) {
    super("Several guides match. Enter the exact app name or its product website.");
  }
}

export type AppQuery = { value: string; slug: string; website?: string; lookupPath?: string };

export function resolveAppQuery(query: AppQuery, guides: readonly LookupGuide[]) {
  const input = query.website ? query.website + (query.lookupPath ?? "") : query.value;
  return resolveLookup(input, guides);
}

export function slugify(value: string): string {
  return value.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").slice(0, 80).replace(/^-+|-+$/g, "");
}

export function publicUrl(value: string): URL | undefined {
  try {
    const url = new URL(value);
    if (!["https:", "http:"].includes(url.protocol) || url.port || url.username || url.password) return;
    const host = url.hostname.toLowerCase();
    if (isIP(host) || host.startsWith("[") || !/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,63}$/.test(host)) return;
    if (/(?:^|\.)(localhost|local|internal|test|invalid|example|onion)$/.test(host)) return;
    url.hash = "";
    return url;
  } catch {
    return;
  }
}

export function parseQuery(raw: unknown, { keepLookupPath = false } = {}): AppQuery {
  const invalid = "Enter an app name or public website up to 120 characters.";
  if (typeof raw !== "string" || !raw.trim() || raw.length > 120 || /[\p{C}]/u.test(raw)) {
    throw new GenerationError(invalid);
  }
  const value = raw.normalize("NFKC").trim();
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(value) || /^[^\s/]+\.[a-z]{2,}(?:[:/?#]|$)/i.test(value)) {
    const url = publicUrl(/^[a-z][a-z0-9+.-]*:\/\//i.test(value) ? value : `https://${value}`);
    if (!url) throw new GenerationError(invalid);
    const host = url.hostname.replace(/^www\./, "");
    const slug = slugify(host.split(".")[0]);
    if (!slug) throw new GenerationError(invalid);
    // The product path can disambiguate a stored guide. Research still receives only the origin.
    const lookupPath = keepLookupPath && url.pathname !== "/" ? { lookupPath: url.pathname } : {};
    return { value: host, website: url.origin, slug, ...lookupPath };
  }
  if (!/^[\p{L}\p{N}\p{M} .&+'’_-]+$/u.test(value)) throw new GenerationError(invalid);
  const slug = slugify(value);
  if (!slug) throw new GenerationError(invalid);
  return { value: value.replace(/\s+/g, " "), slug };
}
