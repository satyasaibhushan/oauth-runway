import { deadlineRange, knownWait, managedAvailable, resolveRoute, waitWords } from "@/lib/derive";
import { DIFFICULTY_META, formatMinutes } from "@/lib/format";
import { listGuides, requestOrigin } from "@/lib/guides";

export const dynamic = "force-dynamic";

/** Index of every guide: the verdict fields plus links to the full JSON, Markdown and HTML. */
export function GET(request: Request) {
  const origin = requestOrigin(request.headers);
  const guides = listGuides().map(({ guide, origin: source }) => {
    const active = resolveRoute(guide);
    const wait = knownWait(active);
    return {
      slug: guide.slug,
      name: guide.name,
      provider: guide.provider,
      category: guide.category,
      difficulty: active.difficulty,
      difficultyMeaning: DIFFICULTY_META[active.difficulty].meaning,
      devReady: { minutes: active.devReady.minutes, text: formatMinutes(active.devReady.minutes) },
      production: { days: deadlineRange(wait), text: waitWords(wait), gate: active.production.gate, timing: wait.kind },
      cost: active.cost.level,
      composioManagedOAuth: guide.composio.managedOAuth === null ? null : managedAvailable(active),
      reviewed: guide.meta.reviewed,
      lastChecked: guide.meta.lastChecked,
      source,
      links: {
        json: `${origin}/api/guides/${guide.slug}`,
        markdown: `${origin}/api/guides/${guide.slug}.md`,
        html: `${origin}/g/${guide.slug}`,
      },
    };
  });

  return Response.json(
    { count: guides.length, schema: `${origin}/for-agents#schema`, guides },
    { headers: { "Cache-Control": "no-store", "Access-Control-Allow-Origin": "*" } },
  );
}
