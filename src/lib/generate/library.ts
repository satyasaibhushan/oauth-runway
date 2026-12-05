import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import apps from "../../../data/apps.json";
import catalog from "../../../data/composio-catalog.json";
import type { Guide } from "../guide-schema";
import { listGuides } from "../guides";
import { AmbiguousQueryError, resolveAppQuery, slugify, type AppQuery } from "./input";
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

export async function findExistingGuide(query: AppQuery): Promise<LibraryEntry | undefined> {
  const guides = listGuides().filter(({ origin }) => origin !== "fixture").map(({ guide }) => guide);
  const result = resolveAppQuery(query, guides);
  if (result.kind === "ambiguous") throw new AmbiguousQueryError(result.candidates);
  if (result.kind === "match") return findGuide(result.slug);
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
