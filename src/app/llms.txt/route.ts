import { GATE_LABEL, knownWait, waitWords } from "@/lib/derive";
import { formatMinutes } from "@/lib/format";
import { composioCatalog, listGuides, requestOrigin } from "@/lib/guides";

export const dynamic = "force-dynamic";

/** Plain-text index for language models, following the llms.txt convention. */
export function GET(request: Request) {
  const origin = requestOrigin(request.headers);
  const guides = listGuides();

  const lines = [
    "# OAuth Runway",
    "",
    "> A launch plan for OAuth approvals. Pick the apps your users need to connect and get one page that says which provider to start with, what to do next, what to do when something blocks you, and what is proven. Setup takes minutes for nearly every provider. The wait for approval is what sets the launch date, and many providers publish no timeline.",
    "",
    `Composio's docs list ${composioCatalog.byo} toolkits where a developer must bring their own OAuth app and ${composioCatalog.managed} where Composio supplies one. Guides say when Composio's own app can serve users while your approval runs.`,
    "",
    "How to read a guide:",
    "- production.days is the end-to-end wait for approval in days. null means no cited source gives a total. It is not zero and it does not mean slow: phases may still publish some review stages, and the wait below sums those (\"then unpublished\" means a later stage has no published time).",
    "- Every step is tagged agent, human or both. Do the agent steps. For both, prepare and stop before the part the developer must do. For human, stop and say exactly what to click. Never sign in, pay, accept terms or solve a CAPTCHA for the developer.",
    "- Claims cite sources by number. Claims marked inferred or uncertain are our reasoning or unconfirmed: treat them as unverified. A tested claim means a page was opened in a real browser and the run stopped before signing in.",
    "- Each blocker carries whatToDo when the guide holds a way around it.",
    "",
    "## API",
    "",
    `- [Guide index](${origin}/api/guides): JSON list of every guide with its wait and gate`,
    `- Full guide as JSON: ${origin}/api/guides/<slug>`,
    `- Full guide as Markdown: ${origin}/api/guides/<slug>.md`,
    `- [Schema, usage notes and the progress link format](${origin}/for-agents)`,
    `- [What the guides have in common](${origin}/findings)`,
    "",
    "## Guides",
    "",
    ...guides.map(
      ({ guide }) =>
        `- [${guide.name}](${origin}/api/guides/${guide.slug}.md): ${GATE_LABEL[guide.difficulty].toLowerCase()}, setup ${formatMinutes(guide.devReady.minutes).toLowerCase()}, wait: ${waitWords(knownWait(guide)).toLowerCase()}`,
    ),
    "",
  ];

  return new Response(lines.join("\n"), { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
}
