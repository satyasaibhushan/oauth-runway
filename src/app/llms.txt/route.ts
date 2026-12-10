import { GATE_LABEL, knownWait, resolveRoute, waitWords } from "@/lib/derive";
import { computeFindings } from "@/lib/findings";
import { formatMinutes } from "@/lib/format";
import { composioCatalog, listGuides, requestOrigin } from "@/lib/guides";

export const dynamic = "force-dynamic";

/** Plain-text index for language models, following the llms.txt convention. */
export function GET(request: Request) {
  const origin = requestOrigin(request.headers);
  const guides = listGuides();
  const findings = computeFindings(guides.map(({ guide }) => guide));
  const { setup, timing, attempts, probes, managed } = findings;

  const lines = [
    "# OAuth Runway",
    "",
    "> A launch plan for OAuth approvals. Pick the apps your users need to connect and get one page that says which provider to start with, what to do next, what to do when something blocks you, and what is proven.",
    "",
    `Composio's docs list ${composioCatalog.byo} toolkits where a developer must bring their own OAuth app and ${composioCatalog.managed} where Composio supplies one. Guides say when Composio's own app can serve users while your approval runs.`,
    "",
    `${findings.total} guides including saved live research. ${setup.withinHour} guides can start immediately and estimate an hour or less of setup. ${setup.conditional + setup.unbounded} have a conditional or unbounded start.`,
    `- Production timing: ${timing.sameDay} same-day paths, ${timing.published} end-to-end provider estimates, ${timing.partial} partial estimates and ${timing.unknown} without a published bound.`,
    `- ${managed.all} default routes offer managed authorization. ${attempts.performed} guides record public browser attempts and ${probes.observed} record public protocol or portal observations.`,
    "",
    "How to read a guide:",
    "- Read production.timing for the basis and start event. Only an applicable provider estimate sets an end-to-end bound. Partial estimates describe individual stages. Observed and proxy times are context.",
    "- A guide can offer routes with different scopes, review steps, or eligibility. Markdown defaults to the authored route. Use ?route=<id> to select one, or ?route=default for the base guide.",
    "- aiPolicy and reviewContact cite relevant provider material. oauthProbe records public metadata and portal status separately from browser attempts.",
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
    ...guides.map(({ guide }) => {
      const active = resolveRoute(guide);
      const prerequisite = active.devReady.prerequisite ? ` after ${active.devReady.prerequisite}` : "";
      return `- [${guide.name}](${origin}/api/guides/${guide.slug}.md): ${GATE_LABEL[active.difficulty].toLowerCase()}, setup ${formatMinutes(active.devReady.minutes).toLowerCase()}${prerequisite}, wait: ${waitWords(knownWait(active)).toLowerCase()}`;
    }),
    "",
  ];

  return new Response(lines.join("\n"), { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
}
