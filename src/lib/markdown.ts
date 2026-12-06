import { COST_LABEL, COST_MEANING, DIFFICULTY_META, EVIDENCE_META, TIER_LABEL, composioDocsUrl, formatDays, formatMinutes } from "@/lib/format";
import type { Guide } from "@/lib/guide-schema";
import { knownWait, waitWords } from "@/lib/derive";

type Evidence = Guide["steps"][number]["evidence"];

const ACTOR_LABEL = { agent: "Agent", human: "You", both: "Agent + you" } as const;

/** A guide as plain Markdown: what "Copy as Markdown" puts on the clipboard and what /api/guides/<slug>.md serves. */
export function guideToMarkdown(guide: Guide, permalink?: string): string {
  const sourceNumber = new Map(guide.sources.map((source, index) => [source.id, index + 1]));

  const cite = (evidence: Evidence) => {
    const refs = evidence.sourceIds.map((id) => sourceNumber.get(id)).filter((n): n is number => n !== undefined);
    const label = EVIDENCE_META[evidence.status].label.toLowerCase();
    return refs.length ? `_${label}_ [${refs.join(", ")}]` : `_${label}_`;
  };

  const lines: string[] = [];
  const push = (...chunk: string[]) => lines.push(...chunk);

  push(`# ${guide.name}: OAuth path to production`, "", guide.summary, "");
  push(`- **Difficulty:** ${DIFFICULTY_META[guide.difficulty].label}. ${DIFFICULTY_META[guide.difficulty].meaning}`);
  push(`- **Dev-ready:** ${formatMinutes(guide.devReady.minutes)}. ${guide.devReady.note}`);
  push(`- **Production:** ${waitWords(knownWait(guide))}. ${guide.production.gate}`);
  if (guide.production.note) push(`  - ${guide.production.note}`);
  push(`- **Cost:** ${COST_LABEL[guide.cost.level]} (${COST_MEANING[guide.cost.level].toLowerCase()}). ${guide.cost.note}`);
  if (guide.composio.managedOAuth === true) push(`- **On Composio:** managed OAuth app available, so users can connect without this process.`);
  if (guide.composio.managedOAuth === false) push(`- **On Composio:** bring your own OAuth app. This path is required before users can connect.`);
  if (guide.composio.slug) push(`- **Composio toolkit docs:** ${composioDocsUrl(guide.composio.slug)}`);
  push("");

  if (guide.phases.length) {
    push("## Timeline", "");
    for (const phase of guide.phases) push(`- ${phase.label} (${phase.kind}): ${formatDays(phase.days).toLowerCase()}`);
    push("");
  }

  push("## Steps", "");
  guide.steps.forEach((step, index) => {
    push(`${index + 1}. **[${ACTOR_LABEL[step.actor]}] ${step.title}**${step.duration ? ` (${step.duration})` : ""} ${cite(step.evidence)}`);
    push(`   ${step.detail}`);
    if (step.agentCan) push(`   - Agent can: ${step.agentCan}`);
    if (step.humanMust) push(`   - You must: ${step.humanMust}`);
    if (step.url) push(`   - Link: ${step.url}`);
    if (step.evidence.note) push(`   - Evidence note: ${step.evidence.note}`);
  });
  push("");

  const note = (evidence: Evidence, indent = "  ") => {
    if (evidence.note) push(`${indent}- Evidence note: ${evidence.note}`);
  };

  const items = (title: string, list: Guide["blockers"], blockers = false) => {
    if (!list.length) return;
    push(`## ${title}`, "");
    for (const item of list) {
      push(`- **${item.title}.** ${item.detail} ${cite(item.evidence)}`);
      const fix = item.whatToDo?.trim();
      if (fix) push(`  - What to do: ${fix}`);
      else if (blockers) push(`  - What to do: nothing in the sources gets around this. Ask ${guide.provider}.`);
      note(item.evidence);
    }
    push("");
  };

  items("Shortcuts", guide.shortcuts);
  items("Blockers", guide.blockers, true);

  if (guide.requirements.length) {
    push("## Requirements", "");
    for (const requirement of guide.requirements) {
      push(`- ${requirement.label} (${requirement.when}) ${cite(requirement.evidence)}`);
      note(requirement.evidence);
    }
    push("");
  }

  items("Things that surprise developers", guide.nuances);

  if (guide.scopes.length) {
    push("## Scopes", "");
    for (const scope of guide.scopes) push(`- \`${scope.name}\` (${scope.tier})${scope.note ? `: ${scope.note}` : ""}`);
    push("");
  }

  push("## Who does what", "", "The agent can:");
  for (const line of guide.handoff.agentCan) push(`- ${line}`);
  push("", "Only you can:");
  for (const line of guide.handoff.humanMust) push(`- ${line}`);
  push("");

  if (guide.attempt.performed) {
    push("## Sandbox attempt", "", guide.attempt.summary);
    if (guide.attempt.stoppedAt) push("", `Stopped at: ${guide.attempt.stoppedAt}`);
    push("");
  }

  if (guide.openQuestions.length) {
    push("## Open questions", "");
    for (const question of guide.openQuestions) push(`- ${question}`);
    push("");
  }

  push("## Sources", "");
  guide.sources.forEach((source, index) => push(`${index + 1}. [${source.title}](${source.url}) (${source.kind}, retrieved ${source.retrieved})`));
  push("");

  push(`Last checked ${guide.meta.lastChecked}. Method: ${TIER_LABEL[guide.meta.generatedBy].toLowerCase()}.${permalink ? ` Permalink: ${permalink}` : ""}`);

  return lines.join("\n");
}
