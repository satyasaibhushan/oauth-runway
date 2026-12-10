import { randomUUID } from "node:crypto";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { chromium, type Browser, type Page } from "playwright";
import type { Guide } from "../guide-schema";
import type { GenerateEvent } from "./events";
import { publicUrl } from "./input";
import { googleOAuthDiscovery, isProviderUrl, providerDomains, registrableDomain } from "./provider-hosts";
import { readPublicProbe, startBrowserProxy, type PublicProbeReader, type PublicProbeResponse } from "./public-network";

type Emit = (event: GenerateEvent) => void;
type Attempt = Guide["attempt"];

async function launchBrowser(proxy: string, signal: AbortSignal): Promise<Browser> {
  const env = { PATH: process.env.PATH, HOME: tmpdir(), LANG: process.env.LANG };
  const options = {
    headless: true,
    timeout: 5_000,
    proxy: { server: proxy, bypass: "<-loopback>" },
    args: ["--disable-quic", "--force-webrtc-ip-handling-policy=disable_non_proxied_udp"],
    env,
  };
  try {
    return await chromium.launch({ ...options, chromiumSandbox: true });
  } catch (error) {
    signal.throwIfAborted();
    if (process.platform !== "linux" || !(error instanceof Error) || !error.message.includes("sandboxing failed")) throw error;
  }

  // Some Linux hosts block Chromium's own user namespace. Isolate the
  // browser filesystem and process tree with bubblewrap on those hosts.
  const directory = await mkdtemp(join(tmpdir(), "runway-browser-"));
  const executable = chromium.executablePath();
  const wrapper = join(directory, "launch");
  try {
    await writeFile(wrapper, `#!/bin/sh
exec bwrap --unshare-all --share-net --die-with-parent --new-session \\
  --ro-bind /usr /usr --ro-bind-try /lib /lib --ro-bind-try /lib64 /lib64 \\
  --ro-bind-try /etc/fonts /etc/fonts --ro-bind-try /etc/ssl /etc/ssl \\
  --ro-bind-try /var/cache/fontconfig /var/cache/fontconfig \\
  --ro-bind "$RUNWAY_BROWSER_DIR" /browser --dev /dev --proc /proc --tmpfs /tmp \\
  --clearenv --setenv HOME /tmp --setenv PATH /usr/bin --chdir /tmp /browser/"$RUNWAY_BROWSER_BIN" "$@"
`, { mode: 0o700 });
    signal.throwIfAborted();
    return await chromium.launch({
      ...options,
      executablePath: wrapper,
      chromiumSandbox: false,
      env: { ...env, RUNWAY_BROWSER_DIR: dirname(executable), RUNWAY_BROWSER_BIN: basename(executable) },
    });
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

async function wall(page: Page): Promise<string | undefined> {
  const pathname = new URL(page.url()).pathname;
  const headings = (await page.locator("h1:visible, h2:visible, [role=heading]:visible").allTextContents()).slice(0, 10).join(" ");
  const text = `${pathname} ${headings} ${await page.title()}`;
  if (await page.locator('iframe[src*="captcha"]:visible, [data-sitekey]:visible').first().isVisible()
    || /captcha|just a moment|verify (that )?you are human|unusual traffic/i.test(text)) return "CAPTCHA or human verification";
  if (/verify your email|check your (email|inbox)|email.verification/i.test(text)) return "Email verification";
  if (await page.locator('input[autocomplete^="cc-"]:visible').first().isVisible()
    || /payment details|billing details|credit card required|\/checkout/i.test(text)) return "Payment details";
  if (await page.locator('input[type=password]:visible, form input[type=email]:visible').first().isVisible()
    || /\/(?:log-in|login|signin|sign-in|signup|sign-up)(?:\/|$)|\b(?:sign in|log in)\b/i.test(text)) {
    return "Sign-in or account registration";
  }
}

const linkPattern = /^(?:\s*)(?:create (?:an? |(?:new|your) )?(?:oauth |developer |test |web )?(?:app(?:lication)?|account|team)|register (?:an? )?(?:oauth |developer )?app(?:lication)?|(?:your|my|manage) (?:developer )?apps|(?:open|go to|visit) (?:the |your )?(?:developer |app )?(?:dashboard|console)|(?:developer|app) (?:dashboard|console)|sign\s?up|sign\s?in|log\s?in)\b/i;

/** The best in-page setup link on a provider host, strongest wording first. */
async function setupLink(page: Page, seen: Set<string>, domains: Set<string>): Promise<Target | undefined> {
  const links = await page.locator("a[href]:visible").evaluateAll((anchors) => anchors.map((anchor) => ({
    href: (anchor as HTMLAnchorElement).href,
    text: anchor.textContent?.trim().replace(/\s+/g, " ") || anchor.getAttribute("aria-label") || "",
  })));
  for (const pattern of [linkPattern, /\b(?:create|register)\b.{0,40}\b(?:app|developer team)\b/i]) {
    for (const link of links) {
      const url = publicUrl(link.href);
      if (url && isProviderUrl(url.href, domains) && !seen.has(url.href) && pattern.test(link.text)
        && !/delete|revoke|logout|sign.out|disconnect/i.test(url.pathname)) {
        return { url: url.href, label: link.text.slice(0, 80), kind: "setup" };
      }
    }
  }
}

type Target = { url: string; label: string; kind: "register" | "portal" | "setup" };

/**
 * Researched registration and console pages come first, then the developer
 * portal. Anything off the provider's own domains (a docs repo on GitHub, say)
 * is dropped, because a sign-in wall there says nothing about the provider.
 */
export function startTargets(developerPortal: string | undefined, setupLinks: string[], domains: Set<string>): Target[] {
  const targets: Target[] = [];
  const add = (value: string | undefined, label: string, kind: Target["kind"]) => {
    const url = value ? publicUrl(value) : undefined;
    if (!url) return;
    url.protocol = "https:";
    if (isProviderUrl(url.href, domains) && !targets.some((target) => target.url === url.href)) targets.push({ url: url.href, label, kind });
  };
  for (const link of setupLinks) add(link, "Open the app registration page", "register");
  add(developerPortal, "Open the developer portal", "portal");
  return targets;
}

export async function attemptSetup(
  slug: string,
  website: string,
  developerPortal: string | undefined,
  setupLinks: string[],
  signal: AbortSignal,
  emit: Emit,
  onPortal?: (observation: PortalObservation) => void,
): Promise<Attempt> {
  const deadline = AbortSignal.timeout(45_000);
  const attemptSignal = AbortSignal.any([signal, deadline]);
  const attempt: Attempt = { performed: false, summary: "", steps: [] };
  const sendStep = (status: "running" | "ok" | "stop", detail: string, tag: "tested" | "handoff") => {
    emit({ type: "step", id: "attempt", label: "Try the developer setup", status, detail, tag, at: new Date().toISOString() });
  };
  const finish = (stoppedAt: string, summary: string): Attempt => {
    attempt.stoppedAt = stoppedAt;
    attempt.summary = summary;
    sendStep("stop", stoppedAt, "handoff");
    return attempt;
  };
  const domains = providerDomains(website, developerPortal, setupLinks);
  const queue = startTargets(developerPortal, setupLinks, domains);
  if (!queue.length) {
    return finish("No provider setup page to try", developerPortal || setupLinks.length
      ? "Research found setup pages only on other sites, so the browser did not open them."
      : "Research did not identify a developer portal to try.");
  }

  sendStep("running", "Opening a fresh browser session.", "tested");
  let browser: Browser | undefined;
  let proxy: Awaited<ReturnType<typeof startBrowserProxy>> | undefined;
  const closeBrowser = () => { void browser?.close().catch(() => {}); };
  attemptSignal.addEventListener("abort", closeBrowser, { once: true });
  try {
    proxy = await startBrowserProxy(attemptSignal);
    browser = await launchBrowser(proxy.url, attemptSignal);
    attemptSignal.throwIfAborted();
    const context = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      serviceWorkers: "block",
      acceptDownloads: false,
    });
    await context.route("**/*", (route) => {
      const request = route.request();
      if (!publicUrl(request.url()) || !["GET", "HEAD"].includes(request.method())) return route.abort();
      return route.continue();
    });
    await context.routeWebSocket("**/*", (socket) => socket.close());
    const page = await context.newPage();
    page.setDefaultTimeout(3_000);
    const directory = join("data", "attempts", slug);
    await mkdir(directory, { recursive: true });
    const token = randomUUID().slice(0, 8);
    const seen = new Set<string>();
    let next: Target | undefined = queue.shift();

    for (let index = 1; next && index <= 4; index++) {
      attemptSignal.throwIfAborted();
      seen.add(next.url);
      const response = await page.goto(next.url, { waitUntil: "domcontentloaded", timeout: 8_000 });
      if (!response) break;
      const landed = publicUrl(page.url());
      if (landed) seen.add(landed.href);
      if (developerPortal && publicUrl(developerPortal)?.href === next.url && response.status() >= 100 && response.status() <= 599) {
        const firstParty = new Set([registrableDomain(new URL(website).hostname)]);
        const portalFinalUrl = portalAddress(response.url(), (value) => isProviderUrl(value, firstParty));
        if (portalFinalUrl) onPortal?.({
          portalHttpStatus: response.status(), portalFinalUrl, probedAt: new Date().toISOString(),
        });
      }
      attempt.performed = true;
      attempt.date ??= new Date().toISOString().slice(0, 10);
      const status = await wall(page) || (response.status() >= 400 ? `Portal returned HTTP ${response.status()}` : undefined);
      const entry: Attempt["steps"][number] = {
        action: next.label,
        result: status || `Opened ${landed?.hostname ?? new URL(next.url).hostname}.`,
        url: landed?.href,
      };
      attempt.steps.push(entry);
      const filename = `${String(index).padStart(2, "0")}-${next.kind}-${token}.png`;
      // Single-page dashboards paint after domcontentloaded; capturing earlier saves a blank white frame.
      await page.waitForLoadState("load", { timeout: 3_000 }).catch(() => undefined);
      await page
        .waitForFunction(() => (document.body?.innerText.trim().length ?? 0) > 40, undefined, { timeout: 3_000 })
        .catch(() => undefined);
      const screenshot = await page.screenshot({ timeout: 2_500, animations: "disabled" }).catch(() => undefined);
      if (screenshot && !attemptSignal.aborted) {
        await writeFile(join(directory, filename), screenshot, { signal: attemptSignal, flag: "wx" });
        entry.screenshot = filename;
        const where = landed ? ` (${landed.hostname}${landed.pathname === "/" ? "" : landed.pathname})` : "";
        emit({ type: "screenshot", stepId: "attempt", url: `/api/attempts/${slug}/${filename}`, caption: `${entry.action}${where}. ${entry.result}` });
      }
      if (status) return finish(status, `The browser stopped at: ${status}.`);
      sendStep("ok", entry.result, "tested");
      do next = queue.shift(); while (next && seen.has(next.url));
      next ??= await setupLink(page, seen, domains);
    }

    return finish("Public app setup ended", attempt.performed
      ? "The browser opened the public pages recorded here. Further setup needs a developer."
      : "The browser could not reach the developer portal.");
  } catch {
    signal.throwIfAborted();
    return finish(deadline.aborted ? "Browser time limit reached" : "Browser attempt interrupted",
      attempt.performed ? "The browser stopped after the public pages recorded here." : "The browser could not open the developer portal.");
  } finally {
    attemptSignal.removeEventListener("abort", closeBrowser);
    proxy?.close();
    await browser?.close().catch(() => {});
  }
}

export type DiscoveryHint = { issuer: string; sourceId: string };
export type ProbeInput = {
  website: string;
  developerPortal?: string;
  setupLinks: string[];
  issuerHints: DiscoveryHint[];
};
export type ProbeResult = { probe?: Guide["oauthProbe"] };
type Observation = NonNullable<Guide["oauthProbe"]>;
type PortalObservation = Pick<Observation, "portalHttpStatus" | "portalFinalUrl" | "probedAt">;
type VerifiedHint = DiscoveryHint & { discoveryUrl?: string };
type ProbeOptions = {
  /** Only URLs verified against actual first-party research pages. */
  verifiedHints?: VerifiedHint[];
  verifiedAuthHosts?: readonly string[];
  portalObservation?: () => PortalObservation | undefined;
  read?: PublicProbeReader;
  timeoutMs?: number;
  now?: () => string;
};

function secureUrl(value: string, issuer = false): URL | undefined {
  if (!/^https:\/\//i.test(value) || /[\s#\\]/u.test(value) || /^https:\/\/[^/?]*@/i.test(value) ||
      (issuer && value.includes("?"))) return;
  const url = publicUrl(value);
  return url?.protocol === "https:" ? url : undefined;
}

function portalAddress(value: string | undefined, allow: (value: string) => boolean): string | undefined {
  if (!value) return;
  const url = publicUrl(value);
  if (url?.protocol !== "https:") return;
  // Keep a locale selector and drop session-specific values.
  for (const key of new Set(url.searchParams.keys())) {
    if (!/^(?:hl|lang|locale)$/.test(key) || !/^[a-z]{2,3}(?:[-_][A-Za-z]{2,8})?$/.test(url.searchParams.get(key) ?? "")) {
      url.searchParams.delete(key);
    }
  }
  return allow(url.href) ? url.href : undefined;
}

function metadataList(value: unknown): string[] | undefined {
  return Array.isArray(value) && value.every((item) => typeof item === "string" && item.trim()) ? [...new Set(value)] : undefined;
}

function discoveryPaths(issuer: string): string[] {
  const url = new URL(issuer);
  const path = url.pathname.replace(/\/$/, "");
  return [`${url.origin}${path}/.well-known/openid-configuration`, `${url.origin}/.well-known/oauth-authorization-server${path}`];
}

/** Keep each recorded observation until that part of the probe is repeated. */
export function mergeOAuthProbe(previous: Observation | undefined, fresh: Observation | undefined): Observation | undefined {
  if (!previous) return fresh;
  if (!fresh) return {
    ...previous,
    notes: [previous.notes, `Previous public observation from ${previous.probedAt}. The refresh did not repeat it.`]
      .filter(Boolean).join(" "),
  };
  const keepDiscovery = Boolean(previous.discoveryUrl && !fresh.discoveryUrl);
  const keepPortal = previous.portalHttpStatus !== undefined && fresh.portalHttpStatus === undefined;
  if (!keepDiscovery && !keepPortal) return fresh;
  const notes = [fresh.notes, keepDiscovery ? `Discovery carried forward from ${previous.probedAt}.` : null,
    keepPortal ? `Portal observation carried forward from ${previous.probedAt}.` : null].filter(Boolean).join(" ");
  return {
    ...fresh,
    ...(keepDiscovery ? {
      discoveryUrl: previous.discoveryUrl,
      issuer: previous.issuer,
      authorizationEndpoint: previous.authorizationEndpoint,
      tokenEndpoint: previous.tokenEndpoint,
      pkceSupported: previous.pkceSupported,
      scopesSupportedCount: previous.scopesSupportedCount,
    } : {}),
    ...(keepPortal ? { portalHttpStatus: previous.portalHttpStatus, portalFinalUrl: previous.portalFinalUrl } : {}),
    notes,
  };
}

export async function probeOAuth(input: ProbeInput, parent: AbortSignal, options: ProbeOptions = {}): Promise<ProbeResult> {
  parent.throwIfAborted();
  const timeout = AbortSignal.timeout(Math.min(8_000, options.timeoutMs ?? 8_000));
  const signal = AbortSignal.any([parent, timeout]);
  const now = options.now ?? (() => new Date().toISOString());
  const read = options.read ?? readPublicProbe;
  const website = secureUrl(input.website);
  const domains = new Set(website ? [registrableDomain(website.hostname)] : []);
  const google = googleOAuthDiscovery(website);
  const aliases = new Set([...(options.verifiedAuthHosts ?? []), ...(google?.hosts ?? [])]);
  const sharedHosting = /(?:^|\.)(?:amazonaws\.com|azurewebsites\.net|cloudfront\.net|github\.io|gitlab\.io|netlify\.app|pages\.dev|vercel\.app|web\.app)$/i;
  const allow = (value: string) => {
    const url = secureUrl(value);
    return Boolean(url && (aliases.has(url.hostname) || (website && (
      url.hostname === website.hostname || (!sharedHosting.test(website.hostname) && isProviderUrl(value, domains))
    ))));
  };
  const declaredPortal = input.developerPortal ? publicUrl(input.developerPortal)?.href : undefined;
  const allowedPortal = declaredPortal && allow(declaredPortal) ? declaredPortal : undefined;
  const candidates = new Map<string, string[]>();
  if (google) candidates.set(google.issuer, [google.url]);
  for (const hint of input.issuerHints) {
    const checked = options.verifiedHints?.find((entry) => entry.issuer === hint.issuer && entry.sourceId === hint.sourceId);
    if (!checked || !secureUrl(hint.issuer, true) || !allow(hint.issuer) || candidates.has(hint.issuer)) continue;
    candidates.set(hint.issuer, [...discoveryPaths(hint.issuer), ...(checked.discoveryUrl ? [checked.discoveryUrl] : [])]);
  }
  for (const origin of [website?.origin, allowedPortal && new URL(allowedPortal).origin]) {
    if (origin && ![...candidates.keys()].some((issuer) => new URL(issuer).origin === origin)) candidates.set(origin, discoveryPaths(origin));
  }
  let remaining = 6;
  let portal = options.portalObservation?.();
  let discovery: Partial<Observation> | undefined;

  const request = async (address: string, kind: "metadata" | "portal", reserve: number) => {
    let url = address;
    let last: (PublicProbeResponse & { url?: string }) | undefined;
    for (let redirects = 0; redirects <= 2; redirects++) {
      if (signal.aborted || remaining <= reserve || !allow(url)) break;
      remaining--;
      try {
        const result = await read(url, signal, kind);
        signal.throwIfAborted();
        const redirected = [301, 302, 303, 307, 308].includes(result.status) && result.location;
        if (!redirected) return { ...result, url };
        last = { status: result.status };
        url = new URL(result.location!, url).href;
      } catch {
        parent.throwIfAborted();
        break;
      }
    }
    return last;
  };

  // Reserve room for the declared portal and two redirects when the browser has not reached it.
  if (allowedPortal && !portal) {
    const result = await request(allowedPortal, "portal", 3);
    if (result && result.status >= 100 && result.status <= 599) {
      portal = { probedAt: now(), portalHttpStatus: result.status, portalFinalUrl: portalAddress(result.url, allow) };
    }
  }

  const seen = new Set<string>();
  outer: for (const [issuer, paths] of candidates) {
    for (const url of paths) {
      if (signal.aborted || !remaining) break outer;
      const key = `${issuer} ${url}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const response = await request(url, "metadata", 0);
      if (!response?.url || response.status < 200 || response.status >= 300 || !response.body ||
          Buffer.byteLength(response.body, "utf8") > 64 * 1024) continue;
      let metadata: unknown;
      try { metadata = JSON.parse(response.body); } catch { continue; }
      if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) continue;
      const { issuer: received, authorization_endpoint, token_endpoint, code_challenge_methods_supported, scopes_supported } =
        metadata as Record<string, unknown>;
      if (received !== issuer || typeof authorization_endpoint !== "string" || typeof token_endpoint !== "string" ||
          !allow(authorization_endpoint) || !allow(token_endpoint)) continue;
      discovery = {
        probedAt: now(),
        discoveryUrl: response.url,
        issuer,
        authorizationEndpoint: authorization_endpoint,
        tokenEndpoint: token_endpoint,
        pkceSupported: metadataList(code_challenge_methods_supported)?.includes("S256"),
        scopesSupportedCount: metadataList(scopes_supported)?.length,
      };
      break outer;
    }
  }
  parent.throwIfAborted();
  portal = options.portalObservation?.() ?? portal;
  if (!portal && !discovery) return {};
  return { probe: { ...portal, ...discovery, probedAt: discovery?.probedAt ?? portal!.probedAt } };
}
