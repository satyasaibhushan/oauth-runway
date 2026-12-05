import { DIFFICULTY_META, formatDays, formatMinutes } from "@/lib/format";
import { listGuides, requestOrigin } from "@/lib/guides";

export const dynamic = "force-dynamic";

/** Index of every guide: the verdict fields plus links to the full JSON, Markdown and HTML. */
export function GET(request: Request) {
  const origin = requestOrigin(request.headers);
  const guides = listGuides().map(({ guide, origin: source }) => ({
    slug: guide.slug,
    name: guide.name,
    provider: guide.provider,
    category: guide.category,
    difficulty: guide.difficulty,
    difficultyMeaning: DIFFICULTY_META[guide.difficulty].meaning,
    devReady: { minutes: guide.devReady.minutes, text: formatMinutes(guide.devReady.minutes) },
    production: { days: guide.production.days, text: formatDays(guide.production.days), gate: guide.production.gate },
    cost: guide.cost.level,
    composioManagedOAuth: guide.composio.managedOAuth,
    reviewed: guide.meta.reviewed,
    lastChecked: guide.meta.lastChecked,
    source,
    links: {
      json: `${origin}/api/guides/${guide.slug}`,
      markdown: `${origin}/api/guides/${guide.slug}.md`,
      html: `${origin}/g/${guide.slug}`,
    },
  }));

  return Response.json(
    { count: guides.length, schema: `${origin}/for-agents#schema`, guides },
    { headers: { "Cache-Control": "no-store", "Access-Control-Allow-Origin": "*" } },
  );
}
