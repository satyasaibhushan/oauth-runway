import { publicUrl } from "./input";

/**
 * Decides which hosts the sandbox browser may open for a provider. Research
 * often cites shared hosts (a docs repo on GitHub, a GitBook space), and a
 * sign-in link there is the host's own wall, not the provider's registration.
 */

/** Second-level labels under which registrations are made, so "co.uk" is a suffix, not a domain. */
const MULTI_PART_SUFFIX = /^(?:co|com|net|org|gov|edu|ac|ne|or|go)\.[a-z]{2}$/;

/** Hosts that serve many companies' content. Never treated as a provider's own unless it is the provider's website. */
const SHARED_DOMAINS = new Set([
  "github.com", "github.io", "githubusercontent.com", "gitlab.com", "gitlab.io", "bitbucket.org",
  "gitbook.io", "readme.io", "readme.com", "notion.site", "notion.so", "medium.com", "stackoverflow.com",
  "postman.com", "getpostman.com", "npmjs.com", "pypi.org", "zendesk.com", "freshdesk.com", "intercom.help",
  "helpscoutdocs.com", "atlassian.net", "swagger.io", "rapidapi.com", "dev.to", "wikipedia.org",
]);

export function registrableDomain(hostname: string): string {
  const labels = hostname.toLowerCase().replace(/\.$/, "").split(".");
  const keep = labels.length >= 3 && MULTI_PART_SUFFIX.test(labels.slice(-2).join(".")) ? 3 : 2;
  return labels.slice(-keep).join(".");
}

function domainOf(value: string | undefined): string | undefined {
  const url = value ? publicUrl(value) : undefined;
  return url && registrableDomain(url.hostname);
}

/**
 * The provider's own domains: its website's, plus any researched portal or
 * setup link on a domain that is not a shared host (the separate auth domain,
 * such as 37signals.com for Basecamp).
 */
export function providerDomains(website: string, developerPortal: string | undefined, setupLinks: string[]): Set<string> {
  const home = domainOf(website);
  const domains = new Set<string>(home ? [home] : []);
  for (const link of [developerPortal, ...setupLinks]) {
    const domain = domainOf(link);
    if (domain && !SHARED_DOMAINS.has(domain)) domains.add(domain);
  }
  return domains;
}

export function isProviderUrl(value: string, domains: Set<string>): boolean {
  const url = publicUrl(value);
  return Boolean(url && url.protocol === "https:" && domains.has(registrableDomain(url.hostname)));
}

/** Google's documented OAuth service is shared by Gmail and Drive. */
export function googleOAuthDiscovery(website: URL | undefined) {
  if (website?.hostname !== "mail.google.com" && website?.hostname !== "drive.google.com") return;
  return {
    issuer: "https://accounts.google.com",
    url: "https://accounts.google.com/.well-known/openid-configuration",
    hosts: ["accounts.google.com", "oauth2.googleapis.com"],
  };
}
