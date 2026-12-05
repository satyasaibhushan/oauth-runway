import { readFile } from "node:fs/promises";
import path from "node:path";

export const dynamic = "force-dynamic";

const ATTEMPTS_DIR = path.join(process.cwd(), "data", "attempts");

const TYPES: Record<string, string> = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp" };

/**
 * Serves sandbox screenshots from data/attempts/<slug>/. Both path segments are
 * matched against strict patterns and the resolved path must stay inside the
 * attempts directory, so no request can read another file.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ slug: string; file: string }> }) {
  const { slug, file } = await params;
  const type = TYPES[path.extname(file).toLowerCase()];
  const safe = /^[a-z0-9-]+$/.test(slug) && /^[A-Za-z0-9][A-Za-z0-9._-]{0,180}$/.test(file) && !file.includes("..");
  if (!safe || !type) return new Response("Not found", { status: 404 });

  const target = path.resolve(ATTEMPTS_DIR, slug, file);
  if (!target.startsWith(ATTEMPTS_DIR + path.sep)) return new Response("Not found", { status: 404 });

  try {
    const body = await readFile(target);
    return new Response(new Uint8Array(body), {
      headers: { "Content-Type": type, "Cache-Control": "public, max-age=300", "X-Content-Type-Options": "nosniff" },
    });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
