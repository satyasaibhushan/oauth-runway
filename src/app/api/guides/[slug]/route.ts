import { getGuide, requestOrigin } from "@/lib/guides";
import { guideToMarkdown } from "@/lib/markdown";

export const dynamic = "force-dynamic";

const headers = { "Cache-Control": "no-store", "Access-Control-Allow-Origin": "*" };

/** Full guide. `/api/guides/gmail` and `/api/guides/gmail.json` return JSON, `/api/guides/gmail.md` returns Markdown. */
export async function GET(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug: raw } = await params;
  const match = /^([a-z0-9-]+)(\.json|\.md)?$/.exec(raw);
  const entry = match ? getGuide(match[1]) : null;
  if (!match || !entry) {
    return Response.json({ error: "No guide with this slug. GET /api/guides lists every guide." }, { status: 404, headers });
  }

  if (match[2] === ".md") {
    const requested = new URL(request.url).searchParams.get("route");
    const availableRoutes = ["default", ...(entry.guide.routes ?? []).map(({ id }) => id)];
    if (requested !== null && !availableRoutes.includes(requested)) {
      return Response.json({ error: "Unknown route.", availableRoutes }, { status: 400, headers });
    }
    const permalink = `${requestOrigin(request.headers)}/g/${entry.guide.slug}`;
    return new Response(guideToMarkdown(entry.guide, permalink, requested ?? undefined), {
      headers: { ...headers, "Content-Type": "text/markdown; charset=utf-8" },
    });
  }
  return Response.json(entry.guide, { headers });
}
