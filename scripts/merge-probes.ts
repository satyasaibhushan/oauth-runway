/* Re-probes public OAuth metadata for saved guides and writes `oauthProbe`.
 *
 * The checked batch in docs/oauth-probes.json records only a probe date, so it
 * cannot be published at timestamp precision. Each guide is probed again
 * through probeOAuth, the same bounded public reader the generator uses. A
 * batch issuer only seeds a discovery hint, and only when it is a clean HTTPS
 * issuer on a host this guide's own first-party portal or official sources
 * establish. The probe still requires an exact metadata issuer match and
 * first-party endpoints; a root discovery URL that returned a different issuer
 * is never reused as an alias.
 *
 * Usage: npx tsx scripts/merge-probes.ts [--dry-run] [slug ...]
 * Writes only the oauthProbe block of each file, leaving the rest of the text as is. */
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { probeOAuth, type DiscoveryHint } from "../src/lib/generate/attempt";
import { providerDomains, registrableDomain } from "../src/lib/generate/provider-hosts";
import { validateGuide } from "../src/lib/generate/validate";
import { Guide, OAuthProbe } from "../src/lib/guide-schema";

type BatchRecord = { slug: string; issuer?: unknown; probedAt?: unknown };

const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const only = new Set(args.filter((arg) => !arg.startsWith("--")));
const batch = JSON.parse(readFileSync("docs/oauth-probes.json", "utf8")) as Record<string, BatchRecord>;
const files = ["data/guides", "data/generated"].flatMap((directory) =>
  readdirSync(directory).filter((file) => file.endsWith(".json")).map((file) => join(directory, file)));

function cleanIssuer(value: unknown): URL | undefined {
  if (typeof value !== "string" || !/^https:\/\//.test(value) || /[\s#?\\@]/u.test(value)) return;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.port ? url : undefined;
  } catch {
    return;
  }
}

/** A hint needs a first-party source on the issuer's own domain to cite. */
function issuerHint(guide: Guide, record: BatchRecord): { hint: DiscoveryHint; host: string } | undefined {
  const issuer = cleanIssuer(record.issuer);
  if (!issuer) return;
  const official = guide.sources.filter((source) => source.kind === "official-docs" || source.kind === "policy");
  const domains = providerDomains(guide.website, guide.developerPortal, official.map((source) => source.url));
  const domain = registrableDomain(issuer.hostname);
  if (!domains.has(domain)) return;
  const source = official.find((entry) => registrableDomain(new URL(entry.url).hostname) === domain);
  if (!source) return;
  return { hint: { issuer: record.issuer as string, sourceId: source.id }, host: issuer.hostname };
}

const DISCOVERY_KEYS = ["discoveryUrl", "issuer", "authorizationEndpoint", "tokenEndpoint", "pkceSupported", "scopesSupportedCount"] as const;

/**
 * Provider-owned metadata can describe a different service than the flow a
 * guide documents. Recording it would put the wrong endpoint in the
 * authorization URL preview.
 */
const OTHER_SERVICE: Record<string, string> = {
  slack: "describes Sign in with Slack, while app installs use oauth/v2/authorize",
  square: "advertises a users/authorize endpoint rather than the documented seller OAuth endpoint, connect.squareup.com/oauth2/authorize",
  spotify: "advertises a different endpoint from the documented Web API authorize endpoint",
};

function otherService(slug: string, authorizationEndpoint: string): string | undefined {
  const url = new URL(authorizationEndpoint);
  if (/(?:^|\.)mcp\./.test(url.hostname) || /(?:^|\/)_?mcp(?:\/|$)/.test(url.pathname)) return "belongs to an MCP server";
  if (/\/episerver\//i.test(url.pathname)) return "belongs to the marketing site's sign-in";
  return OTHER_SERVICE[slug];
}

/** Replace or insert the top-level oauthProbe block without reformatting the rest of the file. */
function writeProbe(text: string, probe: OAuthProbe): string {
  const block = `  "oauthProbe": ${JSON.stringify(probe, null, 2).replaceAll("\n", "\n  ")},\n`;
  const existing = /^ {2}"oauthProbe": \{\n[\s\S]*?\n {2}\},\n/m;
  if (existing.test(text)) return text.replace(existing, block);
  const anchor = /^ {2}"(?:reviewContact|blockers)": /m.exec(text);
  if (!anchor) throw new Error("no reviewContact or blockers key to insert before");
  return text.slice(0, anchor.index) + block + text.slice(anchor.index);
}

async function probeFile(file: string): Promise<string> {
  const slug = basename(file, ".json");
  const text = readFileSync(file, "utf8");
  const guide = Guide.parse(JSON.parse(text));
  const record = batch[slug];
  if (!record) return `skip ${slug}: no batch record`;
  const seeded = issuerHint(guide, record);
  const { probe } = await probeOAuth({
    website: guide.website,
    developerPortal: guide.developerPortal,
    setupLinks: [],
    issuerHints: seeded ? [seeded.hint] : [],
  }, AbortSignal.timeout(20_000), {
    verifiedHints: seeded ? [seeded.hint] : [],
    verifiedAuthHosts: seeded ? [seeded.host] : [],
  });
  if (!probe) return `skip ${slug}: no fresh observation`;
  const batchDate = typeof record.probedAt === "string" && /^\d{4}-\d{2}-\d{2}$/.test(record.probedAt) ? record.probedAt : null;
  const notes = [`Public metadata re-probed.${batchDate ? ` The batch record dated ${batchDate} only seeded issuer hints.` : ""} It is a protocol observation, not an OAuth client test.`];
  const other = probe.authorizationEndpoint && otherService(slug, probe.authorizationEndpoint);
  if (other) {
    notes.push(`Discovery metadata from ${probe.issuer} was not recorded because it ${other}.`);
    for (const key of DISCOVERY_KEYS) delete probe[key];
    if (probe.portalHttpStatus === undefined) return `skip ${slug}: only metadata for a different service`;
  }
  const fresh = OAuthProbe.parse({ ...probe, notes: notes.join(" ") });
  const next = writeProbe(text, fresh);
  const { problems } = validateGuide(JSON.parse(next), slug);
  if (problems.length) return `FAIL ${slug}: ${problems.join("; ")}`;
  if (!dryRun) writeFileSync(file, next);
  const parts = [fresh.discoveryUrl ? `discovery ${fresh.issuer}` : null,
    fresh.portalHttpStatus !== undefined ? `portal ${fresh.portalHttpStatus}` : null].filter(Boolean);
  return `ok   ${slug}: ${parts.join(", ")}`;
}

async function main() {
  const queue = files.filter((file) => !only.size || only.has(basename(file, ".json")));
  const results: string[] = [];
  await Promise.all(Array.from({ length: 8 }, async () => {
    for (let file = queue.shift(); file; file = queue.shift()) {
      const slug = basename(file, ".json");
      results.push(await probeFile(file).catch((error: Error) => `FAIL ${slug}: ${error.message}`));
    }
  }));
  results.sort((a, b) => a.slice(5).localeCompare(b.slice(5)));
  for (const line of results) console.log(line);
  const written = results.filter((line) => line.startsWith("ok")).length;
  console.log(`\n${written}/${results.length} ${dryRun ? "would be written" : "written"}`);
  process.exitCode = results.some((line) => line.startsWith("FAIL")) ? 1 : 0;
}

void main();
