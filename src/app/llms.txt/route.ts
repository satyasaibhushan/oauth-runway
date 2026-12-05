import { DIFFICULTY_META, formatDays, formatMinutes } from "@/lib/format";
import { listGuides, requestOrigin } from "@/lib/guides";

export const dynamic = "force-dynamic";

/** Plain-text index for language models, following the llms.txt convention. */
export function GET(request: Request) {
  const origin = requestOrigin(request.headers);
  const guides = listGuides();

  const lines = [
    "# OAuth Runway",
    "",
    "> How long until a developer's real users can connect an app through OAuth, and what blocks it. Each guide rates a provider on two clocks: minutes to a working dev app, and days until any user outside the developer's org can connect.",
    "",
    "Every claim in a guide is tagged tested, sourced, inferred or uncertain, and cites its sources. Every step is tagged agent, human or both. Treat inferred and uncertain claims as unverified.",
    "",
    "Difficulty levels:",
    ...Object.entries(DIFFICULTY_META).map(([level, meta]) => `- ${level}: ${meta.meaning}`),
    "",
    "## API",
    "",
    `- [Guide index](${origin}/api/guides): JSON list of every guide with both clocks`,
    `- Full guide as JSON: ${origin}/api/guides/<slug>`,
    `- Full guide as Markdown: ${origin}/api/guides/<slug>.md`,
    `- [Schema and usage notes](${origin}/for-agents)`,
    "",
    "## Guides",
    "",
    ...guides.map(
      ({ guide }) =>
        `- [${guide.name}](${origin}/api/guides/${guide.slug}.md): ${guide.difficulty}, dev-ready in ${formatMinutes(guide.devReady.minutes).toLowerCase()}, production: ${formatDays(guide.production.days).toLowerCase()}`,
    ),
    "",
  ];

  return new Response(lines.join("\n"), { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
}
