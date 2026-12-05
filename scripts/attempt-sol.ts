import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { chromium, type Page } from "playwright";

const entryLinks: Record<string, readonly RegExp[]> = {
  zoom: [/^developers?$/i, /^build (an )?app$/i, /^sign in$/i],
  xero: [/^my apps$/i, /^new app$/i, /^(sign in|log in)$/i],
};

async function detectWall(page: Page): Promise<string | undefined> {
  const pageUrl = new URL(page.url());
  const body = await page.locator("body").innerText();
  if (
    /verify (that )?you are human|complete the CAPTCHA|just a moment\.\.\./i.test(body) ||
    await page.locator('iframe[src*="challenges.cloudflare"]:visible, iframe[title*="challenge" i]:visible').first().isVisible()
  ) {
    return "CAPTCHA or browser verification";
  }
  if (/check your (email|inbox)|enter (the|your) verification code/i.test(body)) {
    return "Email verification";
  }
  if (await page.locator('input[autocomplete^="cc-"]:visible').first().isVisible()) {
    return "Payment";
  }
  if (
    pageUrl.hostname === "login.xero.com" ||
    /\/(signin|sign-in|login)(\/|$)/i.test(pageUrl.pathname) ||
    await page.locator('input[type="password"]:visible').first().isVisible()
  ) {
    return "Sign-in";
  }
}

async function main() {
  const [slug, startUrl, ...extra] = process.argv.slice(2);
  if (!slug || !/^[a-z0-9-]+$/.test(slug) || !Object.hasOwn(entryLinks, slug) || !startUrl || extra.length) {
    throw new Error("Usage: npx tsx scripts/attempt-sol.ts <zoom|xero> <startUrl>");
  }
  const url = new URL(startUrl);
  if (url.protocol !== "https:") throw new Error("The start URL must use HTTPS");

  const outDir = join("data", "attempts", slug);
  await mkdir(outDir, { recursive: true });
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_PATH });
  try {
    const page = await browser.newPage({ locale: "en-US", viewport: { width: 1440, height: 1000 } });
    const response = await page.goto(url.href, { waitUntil: "domcontentloaded" });
    let action = `Open ${url.origin}${url.pathname}`;
    let status = response?.status();
    let stoppedAt: string | undefined;
    const steps: { action: string; result: string; screenshot: string }[] = [];
    const visited = new Set<string>();

    for (let index = 1; index <= 6; index++) {
      await page.waitForLoadState("networkidle", { timeout: 5000 }).catch(() => undefined);
      const finalUrl = new URL(page.url());
      const address = finalUrl.origin + finalUrl.pathname;
      visited.add(address);
      const wall = await detectWall(page);
      const title = await page.title();
      const result = [title, address, status ? `HTTP ${status}` : "", wall].filter(Boolean).join(" | ");
      if (steps.at(-1)?.result !== result) {
        const name = (wall ?? finalUrl.pathname.replace(/\/$/, "").split("/").at(-1) ?? "")
          .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "portal";
        const screenshot = `${String(steps.length + 1).padStart(2, "0")}-${name}.png`;
        await page.screenshot({ path: join(outDir, screenshot), animations: "disabled" });
        steps.push({ action, result, screenshot });
      }
      if (wall || (status && status >= 400)) {
        stoppedAt = wall ?? `HTTP ${status}`;
        break;
      }

      const links = entryLinks[slug].map((name) =>
        page.getByRole("link", { name }).or(page.getByRole("button", { name })).first()
      );
      let followed = false;
      for (const link of links) {
        if (!await link.isVisible()) continue;
        const href = await link.getAttribute("href");
        action = `Open ${(await link.innerText()).trim()} from ${finalUrl.hostname}`;
        if (!href || href === "#") {
          await Promise.all([
            page.waitForURL((nextUrl) => address !== nextUrl.origin + nextUrl.pathname, { waitUntil: "domcontentloaded" }),
            link.click(),
          ]);
          status = undefined;
          followed = true;
          break;
        }

        const target = new URL(href, finalUrl);
        const providerDomain = slug === "zoom" ? "zoom.us" : "xero.com";
        if (target.protocol !== "https:" || !(
          target.hostname === providerDomain || target.hostname.endsWith(`.${providerDomain}`)
        ) || visited.has(target.origin + target.pathname)) continue;
        status = (await page.goto(target.href, { waitUntil: "domcontentloaded" }))?.status();
        followed = true;
        break;
      }
      if (!followed) break;
    }
    console.log(JSON.stringify({ steps, stoppedAt: stoppedAt ?? "No further public portal link" }, null, 2));
    if (!stoppedAt) process.exitCode = 1;
  } finally {
    await browser.close();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
