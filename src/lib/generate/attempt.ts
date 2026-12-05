import { randomUUID } from "node:crypto";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { chromium, type Browser, type Page } from "playwright";
import type { Guide } from "../guide-schema";
import type { GenerateEvent } from "./events";
import { publicUrl } from "./input";
import { startBrowserProxy } from "./public-network";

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

async function setupLink(page: Page, seen: Set<string>): Promise<{ url: string; label: string } | undefined> {
  const links = await page.locator("a[href]:visible").evaluateAll((anchors) => anchors.map((anchor) => ({
    href: (anchor as HTMLAnchorElement).href,
    text: anchor.textContent?.trim().replace(/\s+/g, " ") || anchor.getAttribute("aria-label") || "",
  })));
  for (const pattern of [linkPattern, /\b(?:create|register)\b.{0,40}\b(?:app|developer team)\b/i]) {
    for (const link of links) {
      const url = publicUrl(link.href);
      if (url?.protocol === "https:" && !seen.has(url.href) && pattern.test(link.text)
        && !/delete|revoke|logout|sign.out|disconnect/i.test(url.pathname)) {
        return { url: url.href, label: link.text.slice(0, 80) };
      }
    }
  }
}

export async function attemptSetup(
  slug: string,
  developerPortal: string | undefined,
  setupLinks: string[],
  signal: AbortSignal,
  emit: Emit,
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
  if (!developerPortal) return finish("Developer portal unavailable", "Research did not identify a developer portal to try.");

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
    let next: { url: string; label: string } | undefined = { url: developerPortal, label: "Open the developer portal" };

    for (let index = 1; next && index <= 4; index++) {
      attemptSignal.throwIfAborted();
      const target: URL = new URL(next.url);
      target.protocol = "https:";
      seen.add(target.href);
      const response = await page.goto(target.href, { waitUntil: "domcontentloaded", timeout: 8_000 });
      if (!response) break;
      seen.add(page.url());
      attempt.performed = true;
      attempt.date ??= new Date().toISOString().slice(0, 10);
      const status = await wall(page) || (response.status() >= 400 ? `Portal returned HTTP ${response.status()}` : undefined);
      const entry: Attempt["steps"][number] = { action: next.label, result: status || `Opened ${new URL(page.url()).hostname}.` };
      attempt.steps.push(entry);
      const filename = `${String(index).padStart(2, "0")}-${index === 1 ? "portal" : "setup"}-${token}.png`;
      const screenshot = await page.screenshot({ timeout: 2_500, animations: "disabled" }).catch(() => undefined);
      if (screenshot && !attemptSignal.aborted) {
        await writeFile(join(directory, filename), screenshot, { signal: attemptSignal, flag: "wx" });
        entry.screenshot = filename;
        emit({ type: "screenshot", stepId: "attempt", url: `/api/attempts/${slug}/${filename}`, caption: `${entry.action}. ${entry.result}` });
      }
      if (status) return finish(status, `The browser stopped at: ${status}.`);
      sendStep("ok", entry.result, "tested");
      next = await setupLink(page, seen);
      if (!next) {
        const link = setupLinks.find((url) => !seen.has(url));
        if (link) next = { url: link, label: "Open the documented app setup page" };
      }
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
