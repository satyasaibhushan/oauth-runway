import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { chromium } from "playwright";

const portals = new Map([
  ["salesforce", "salesforce.com"],
  ["linkedin", "linkedin.com"],
  ["shopify", "shopify.com"],
]);

function isPortalUrl(url: URL, domain: string) {
  return url.protocol === "https:" && (url.hostname === domain || url.hostname.endsWith("." + domain));
}

async function run() {
  const [slug, startUrl] = process.argv.slice(2);
  const domain = portals.get(slug);
  if (!domain || !startUrl || !isPortalUrl(new URL(startUrl), domain)) {
    throw new Error("Usage: tsx scripts/attempt-astra.ts <salesforce|linkedin|shopify> <provider-https-url>");
  }

  const directory = join("data", "attempts", slug);
  await mkdir(directory, { recursive: true });
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
  });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
    const visited = new Set<string>();
    let url = new URL(startUrl);

    while (!visited.has(url.href)) {
      visited.add(url.href);
      const response = await page.goto(url.href, { waitUntil: "load" });
      const destination = new URL(page.url());
      const body = await page.locator("body").innerText();
      const form = page.locator('input[type="password"]:visible, input[type="email"]:visible, iframe[src*="captcha"]:visible');
      const wall = /\/(login|signin)\/?$/.test(destination.pathname)
        || await form.count() > 0
        || /security checkpoint|verify you are human|verify your email|continue with email|payment required/i.test(body);
      const blocked = (response?.status() ?? 0) >= 400;
      const suffix = wall ? "wall" : blocked ? "blocked" : "portal";
      const screenshot = String(visited.size).padStart(2, "0") + "-" + suffix + ".png";
      await page.screenshot({ path: join(directory, screenshot), animations: "disabled" });
      console.log(JSON.stringify({
        screenshot,
        url: destination.origin + destination.pathname,
        title: await page.title(),
        status: response?.status(),
      }));
      if (wall) return;
      if (blocked) throw new Error("The provider blocked the request before a sign-in form.");

      const link = page.getByRole("link", { name: /^(create app|create an app|log in|login|sign in)$/i }).first();
      if (!(await link.isVisible())) throw new Error("No sign-in or app creation link was visible.");
      const href = await link.getAttribute("href");
      if (!href) throw new Error("The portal entry has no link target.");
      url = new URL(href, destination);
      if (!isPortalUrl(url, domain)) throw new Error("The next link leaves the developer portal.");
    }
    throw new Error("The portal returned to an earlier page before a sign-in form.");
  } finally {
    await browser.close();
  }
}

run().catch((error: Error) => {
  console.error(error.message);
  process.exitCode = 1;
});
