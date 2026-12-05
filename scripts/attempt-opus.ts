/* Walks a provider's public developer portal headlessly and records each page
 * until it hits a sign-in, email verification, CAPTCHA or payment wall.
 * Never signs in, never creates accounts, never solves CAPTCHAs.
 *
 * Usage: npx tsx scripts/attempt-opus.ts <slug> <startUrl> [followUrl...]
 * Output: data/attempts/<slug>/NN-name.png plus data/attempts/<slug>/attempt.json
 * Follow URLs are visited in order after the start page, stopping at the first wall. */
import { chromium, type Page } from "playwright";
import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

type Wall = "sign-in" | "email-verification" | "captcha" | "payment";

interface Record {
  n: number;
  requested: string;
  finalUrl: string;
  title: string;
  status: number | null;
  screenshot: string;
  wall: Wall | null;
  wallReason: string | null;
  headings: string[];
  textSample: string;
}

const [slug, startUrl, ...followUrls] = process.argv.slice(2);
if (!slug || !startUrl || !/^[a-z0-9-]+$/.test(slug)) {
  console.error("usage: npx tsx scripts/attempt-opus.ts <slug> <startUrl> [followUrl...]");
  process.exit(2);
}

const outDir = join("data", "attempts", slug);
mkdirSync(outDir, { recursive: true });

// Order matters: a CAPTCHA on a sign-in page is reported as a CAPTCHA.
async function detectWall(page: Page): Promise<{ wall: Wall; reason: string } | null> {
  const url = page.url();
  const text = (await page.locator("body").innerText().catch(() => "")).slice(0, 20000);
  const hasCaptchaFrame = await page
    .locator('iframe[src*="recaptcha"], iframe[src*="hcaptcha"], iframe[src*="arkoselabs"], iframe[src*="challenges.cloudflare"], iframe[src*="octocaptcha"]')
    .count()
    .catch(() => 0);
  if (hasCaptchaFrame > 0 || /verify you are human|i'm not a robot|complete the captcha/i.test(text))
    return { wall: "captcha", reason: "CAPTCHA frame or challenge text on page" };
  if (/check your email|we sent (you )?(a|an) (code|email)|verify your email/i.test(text))
    return { wall: "email-verification", reason: "page asks for an emailed code or link" };
  if (/credit card|billing information|payment method/i.test(text) && (await page.locator('input[autocomplete*="cc-"]').count()) > 0)
    return { wall: "payment", reason: "card fields on page" };
  const passwordInputs = await page.locator('input[type="password"]').count().catch(() => 0);
  const emailInputs = await page.locator('input[type="email"], input[name="identifier"], input[name="login"], input[name="email"]').count().catch(() => 0);
  if (/accounts\.google\.com\/(v3\/)?signin|ServiceLogin/i.test(url))
    return { wall: "sign-in", reason: "redirected to Google sign-in" };
  if (/github\.com\/(login|session)/.test(url)) return { wall: "sign-in", reason: "redirected to GitHub sign-in" };
  if (/slack\.com\/(signin|get-started|workspace-signin)/.test(url)) return { wall: "sign-in", reason: "redirected to Slack sign-in" };
  if (passwordInputs > 0 || emailInputs > 0) return { wall: "sign-in", reason: "sign-in form fields on page" };
  if (/you('ll| will) need to sign in|sign in to continue|please sign in to/i.test(text))
    return { wall: "sign-in", reason: "page says a sign-in is needed to continue" };
  return null;
}

function fileSafe(s: string): string {
  return s.toLowerCase().replace(/^https?:\/\//, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "page";
}

/* The installed playwright package can expect a newer browser build than the
 * shared cache holds. Fall back to the newest cached Chromium instead of
 * downloading one, so concurrent runs on this host do not race an install. */
function cachedChromium(): string | undefined {
  if (process.env.CHROMIUM_PATH) return process.env.CHROMIUM_PATH;
  const cache = join(homedir(), ".cache", "ms-playwright");
  if (!existsSync(cache)) return undefined;
  const builds = readdirSync(cache).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split("-")[1]) - Number(a.split("-")[1]));
  for (const b of builds) {
    const exe = join(cache, b, "chrome-linux64", "chrome");
    if (existsSync(exe)) return exe;
  }
  return undefined;
}

async function launch() {
  try {
    return await chromium.launch({ headless: true });
  } catch (e) {
    const exe = cachedChromium();
    if (!exe || !/Executable doesn't exist/.test((e as Error).message)) throw e;
    console.error(`bundled browser missing, using ${exe}`);
    return chromium.launch({ headless: true, executablePath: exe });
  }
}

async function main() {
  const browser = await launch();
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: "en-US" });
  const page = await context.newPage();
  const records: Record[] = [];
  const queue = [startUrl, ...followUrls];
  let stopped: Record | null = null;

  for (const [i, url] of queue.entries()) {
    const n = i + 1;
    let status: number | null = null;
    try {
      const res = await page.goto(url, { waitUntil: "domcontentloaded", timeout: 45000 });
      status = res?.status() ?? null;
      await page.waitForLoadState("networkidle", { timeout: 10000 }).catch(() => undefined);
    } catch (e) {
      console.error(`navigation to ${url} failed: ${(e as Error).message}`);
    }
    const finalUrl = page.url();
    const name = `${String(n).padStart(2, "0")}-${fileSafe(new URL(finalUrl).hostname + new URL(finalUrl).pathname)}.png`;
    await page.screenshot({ path: join(outDir, name), fullPage: false });
    const wall = await detectWall(page);
    const headings = await page
      .locator("h1, h2")
      .allInnerTexts()
      .then((h) => h.map((x) => x.trim()).filter(Boolean).slice(0, 8))
      .catch(() => []);
    const textSample = (await page.locator("body").innerText().catch(() => "")).replace(/\s+/g, " ").slice(0, 600);
    const rec: Record = {
      n,
      requested: url,
      finalUrl,
      title: await page.title(),
      status,
      screenshot: name,
      wall: wall?.wall ?? null,
      wallReason: wall?.reason ?? null,
      headings,
      textSample,
    };
    records.push(rec);
    console.log(`${name}  ${status ?? "-"}  ${finalUrl}  ${wall ? `WALL: ${wall.wall} (${wall.reason})` : ""}`);
    if (wall) {
      stopped = rec;
      break;
    }
  }

  writeFileSync(
    join(outDir, "attempt.json"),
    JSON.stringify({ slug, date: new Date().toISOString().slice(0, 10), stoppedAt: stopped?.wall ?? null, records }, null, 2),
  );
  await browser.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
