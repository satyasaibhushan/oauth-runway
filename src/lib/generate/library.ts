import { randomUUID } from "node:crypto";
import { mkdir, readFile, readdir, rename, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import apps from "../../../data/apps.json";
import catalog from "../../../data/composio-catalog.json";
import type { Guide } from "../guide-schema";
import { publicUrl, slugify, type AppQuery } from "./input";
import { validateGuide } from "./validate";

const day = 24 * 60 * 60 * 1000;
const freshness = 7 * day;
const folders = ["guides", "generated"] as const;

/** library: the researched data/guides set, never regenerated live. generated: a live run's output. */
export type LibraryEntry = { guide: Guide; fresh: boolean; origin: "library" | "generated" };

export async function findGuide(slug: string): Promise<LibraryEntry | undefined> {
  if (!/^[a-z0-9-]+$/.test(slug)) return;
  for (const folder of folders) {
    const filename = join("data", folder, `${slug}.json`);
    try {
      const [content, info] = await Promise.all([readFile(filename, "utf8"), stat(filename)]);
      const { guide } = validateGuide(JSON.parse(content), slug);
      if (guide) {
        const checkedDate = Date.parse(guide.meta.lastChecked);
        const generatedAt = Number.isFinite(checkedDate) && info.mtimeMs - checkedDate >= day
          ? checkedDate : info.mtimeMs;
        const origin = folder === "guides" ? "library" : "generated";
        return { guide, origin, fresh: origin === "library" || Date.now() - generatedAt < freshness };
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT" && !(error instanceof SyntaxError)) throw error;
    }
  }
}

function host(website: string) {
  return publicUrl(website)?.hostname.replace(/^www\./, "");
}

export async function findExistingGuide(query: AppQuery): Promise<LibraryEntry | undefined> {
  const app = apps.find((item) => item.slug === query.slug || slugify(item.name) === query.slug);
  const known = await findGuide(app?.slug || query.slug);
  const requestedHost = query.website && host(query.website);
  if (!requestedHost || (known && host(known.guide.website) === requestedHost)) return known;

  const matches = new Set<string>();
  for (const folder of folders) {
    const directory = join("data", folder);
    const files = await readdir(directory).catch((error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return [];
      throw error;
    });
    await Promise.all(files.filter((file) => /^[a-z0-9-]+\.json$/.test(file)).map(async (file) => {
      try {
        const guide = JSON.parse(await readFile(join(directory, file), "utf8")) as { website?: unknown };
        if (typeof guide.website === "string" && host(guide.website) === requestedHost) {
          matches.add(file.slice(0, -5));
        }
      } catch (error) {
        if (!((error as NodeJS.ErrnoException).code === "ENOENT" || error instanceof SyntaxError)) throw error;
      }
    }));
  }
  if (matches.size === 1) return findGuide([...matches][0]);
}

export function composioFor(...names: string[]): Guide["composio"] {
  for (const name of names) {
    const slug = slugify(name);
    const app = apps.find((item) => item.slug === slug || slugify(item.name) === slug);
    if (app) return { slug: app.composioSlug, managedOAuth: app.composioManaged };
    for (const [list, managedOAuth] of [[catalog.managed, true], [catalog.byo, false]] as const) {
      const match = list.find(([label, id]) => slugify(label) === slug || slugify(id) === slug);
      if (match) return { slug: match[1], managedOAuth };
    }
  }
  return { managedOAuth: null };
}

export async function saveGuide(guide: Guide, signal: AbortSignal): Promise<void> {
  const directory = join("data", "generated");
  const filename = join(directory, `${guide.slug}.json`);
  const temporary = join(directory, `.${guide.slug}.${randomUUID()}.tmp`);
  await mkdir(directory, { recursive: true });
  signal.throwIfAborted();
  try {
    await writeFile(temporary, `${JSON.stringify(guide, null, 2)}\n`, { signal, flag: "wx" });
    signal.throwIfAborted();
    await rename(temporary, filename);
  } finally {
    await rm(temporary, { force: true });
  }
}
