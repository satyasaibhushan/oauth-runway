import { COST_LABEL, COST_MEANING, DIFFICULTY_META, EVIDENCE_META, TIER_LABEL, composioDocsUrl, formatDays, formatMinutes } from "@/lib/format";
import type { Guide } from "@/lib/guide-schema";
import { GATE_LABEL, knownWait, managedAvailable, requirementOwner, resolveRoute, waitWords } from "@/lib/derive";

type Evidence = Guide["steps"][number]["evidence"];

const ACTOR_LABEL = { agent: "Agent", human: "You", both: "Agent + you" } as const;

/** A guide as plain Markdown: what "Copy as Markdown" puts on the clipboard and what /api/guides/<slug>.md serves. */
export function guideToMarkdown(guide: Guide, permalink?: string, requested?: string): string {
  const active = resolveRoute(guide, requested);
  if (permalink && requested !== undefined) {
    const url = new URL(permalink, "https://oauth.bhushan.fun");
    url.searchParams.set("v", JSON.stringify([{ slug: guide.slug, route: active.routeId }]));
    permalink = permalink.startsWith("/") ? url.pathname + url.search + url.hash : url.href;
  }
  const sourceNumber = new Map(guide.sources.map((source, index) => [source.id, index + 1]));

  const cite = (evidence: Evidence) => {
    const refs = evidence.sourceIds.map((id) => sourceNumber.get(id)).filter((n): n is number => n !== undefined);
    const label = EVIDENCE_META[evidence.status].label.toLowerCase();
    return refs.length ? `_${label}_ [${refs.join(", ")}]` : `_${label}_`;
  };

  const lines: string[] = [];
  const push = (...chunk: string[]) => lines.push(...chunk);

  push(`# ${guide.name}: OAuth path to production`, "", active.summary, "");
  push(`- **Route:** ${active.route?.label ?? "Base guide"} (${active.routeId})`);
  push(`- **Difficulty:** ${GATE_LABEL[active.difficulty]}. ${DIFFICULTY_META[active.difficulty].meaning}`);
  push(`- **Dev-ready:** ${formatMinutes(active.devReady.minutes)}. ${active.devReady.note}`);
  push(`- **Production:** ${waitWords(knownWait(active))}. ${active.production.gate}`);
  if (active.devReady.prerequisite) push(`  - Before setup: ${active.devReady.prerequisite}`);
  if (active.devReady.firstCallMinutes) push(`  - First test operation: ${formatMinutes(active.devReady.firstCallMinutes)} total.`);
  push(`  - Setup basis: ${active.devReady.basis ?? "estimate"}.`);
  const timing = (value: Guide["production"]["timing"]) => value
    ? `${value.kind} from ${value.startEvent}${value.completed === false ? " (incomplete)" : ""}${
      value.sourceIds.length ? ` [${value.sourceIds.map((id) => sourceNumber.get(id)).join(", ")}]` : ""}` : null;
  if (active.production.timing) push(`  - Timing basis: ${timing(active.production.timing)}.`);
  if (active.production.decisionOwner) push(`  - Decision owner: ${active.production.decisionOwner}.`);
  if (active.production.submitStepId) push(`  - Submission step: \`${active.production.submitStepId}\`.`);
  if (active.route?.testModeWarning) push(`  - ${active.route.testModeWarning.label}: ${active.route.testModeWarning.detail}`);
  if (active.production.note) push(`  - ${active.production.note}`);
  push(`- **Cost:** ${active.cost.level === "free" ? "$0" : COST_LABEL[active.cost.level]} (${COST_MEANING[active.cost.level].toLowerCase()}). ${active.cost.note}`);
  if (managedAvailable(active)) push(`- **On Composio:** managed OAuth is available. ${active.route?.managedBridgeNote ?? "Confirm which scopes and account types it supports."}`);
  if (guide.composio.managedOAuth !== null && !managedAvailable(active)) push("- **On Composio:** this route uses a custom OAuth app.");
  if (guide.composio.slug) push(`- **Composio toolkit docs:** ${composioDocsUrl(guide.composio.slug)}`);
  push("");

  if (guide.aiPolicy) push("## Model data-use policy", "",
    `**${guide.aiPolicy.status}.** ${guide.aiPolicy.summary} ${cite(guide.aiPolicy.evidence)}`,
    "", guide.aiPolicy.detail, "", ...(guide.aiPolicy.evidence.note ? [guide.aiPolicy.evidence.note, ""] : []));
  if (guide.reviewContact) push(`Review contact: ${guide.reviewContact.label}${
    guide.reviewContact.email ? ` (${guide.reviewContact.email})` : ""}${guide.reviewContact.url ? ` ${guide.reviewContact.url}` : ""}`, "");
  if (active.phases.length) {
    push("## Timeline", "");
    for (const phase of active.phases) {
      const basis = timing(phase.timing);
      const duration = phase.kind === "setup" || (phase.timing && phase.timing.kind !== "unknown")
        ? formatDays(phase.days).toLowerCase() : "no applicable published estimate";
      push(`- ${phase.label} (${phase.kind}): ${duration}${basis ? ` (${basis})` : ""}`);
    }
    push("");
  }

  push("## Steps", "");
  active.steps.forEach(({ step, index }) => {
    push(`${index + 1}. **[${ACTOR_LABEL[step.actor]}] ${step.title}** (\`${step.id}\`, \`/steps/${index}\`)${step.duration ? ` (${step.duration})` : ""}${step.lifecycle === "renewal" ? " (renewal)" : ""} ${cite(step.evidence)}`);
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
  const blockers = guide.blockers.filter(({ whatToDoFrom }) => {
    const pointer = /^\/steps\/(\d+)$/.exec(whatToDoFrom ?? "");
    if (!pointer) return true;
    const index = Number(pointer[1]);
    return guide.steps[index]?.lifecycle !== "renewal" || active.steps.some((step) => step.index === index);
  });
  items("Blockers", blockers, true);

  if (active.requirements.length) {
    push("## Requirements", "");
    for (const { index, requirement } of active.requirements) {
      push(`- ${requirement.label} (${requirement.when}) ${cite(requirement.evidence)}`,
        `  - \`/requirements/${index}\`. Owner: ${requirementOwner(requirement)}.${requirement.highRejectionRisk ? " High rejection risk." : ""}`);
      note(requirement.evidence);
    }
    push("");
  }

  const recovery = guide.rejectionReasons?.filter(({ stepId }) => !stepId || active.steps.some(({ step }) => step.id === stepId));
  if (recovery?.length) {
    push("## Review recovery", "");
    for (const reason of recovery) {
      push(`- ${reason.symptom}${reason.evidence ? ` ${cite(reason.evidence)}` : ""}`,
        `  - Cause: ${reason.cause}`, `  - Fix: ${reason.fix}`);
      if (reason.stepId) push(`  - Step: ${reason.stepId}`);
      if (reason.evidence) note(reason.evidence);
    }
    push("");
  }

  items("Things that surprise developers", guide.nuances);

  if (active.scopes.length || active.route?.scopes) {
    push(active.route?.scopes ? "## Selected OAuth scopes" : "## Scope catalog", "");
    if (!active.scopes.length) push("This route requests zero OAuth scopes.");
    for (const scope of active.scopes) push(`- \`${scope.name}\` (${scope.tier})${scope.note ? `: ${scope.note}` : ""}`);
    push("");
  }

  const handoff = active.route ? {
    agentCan: active.steps.flatMap(({ step }) => step.actor === "human" ? [] : [step.agentCan ?? step.title]),
    humanMust: active.steps.flatMap(({ step }) => step.actor === "agent" ? [] : [step.humanMust ?? step.title]),
  } : guide.handoff;
  push("## Who does what", "");
  if (handoff.agentCan.length) push("The agent can:", ...[...new Set(handoff.agentCan)].map((line) => `- ${line}`), "");
  if (handoff.humanMust.length) push("Only you can:", ...[...new Set(handoff.humanMust)].map((line) => `- ${line}`));
  push("");

  if (guide.attempt.performed) {
    push("## Sandbox attempt", "", guide.attempt.summary);
    if (guide.attempt.stoppedAt) push("", `Stopped at: ${guide.attempt.stoppedAt}`);
    push("");
  }

  if (guide.oauthProbe) {
    const probe = guide.oauthProbe;
    push("## Public OAuth metadata", "", `Observed ${probe.probedAt}.`);
    if (probe.discoveryUrl) push(`- Discovery: ${probe.discoveryUrl}`);
    if (probe.issuer) push(`- Issuer: ${probe.issuer}`);
    if (probe.authorizationEndpoint) push(`- Authorization endpoint: ${probe.authorizationEndpoint}`);
    if (probe.tokenEndpoint) push(`- Token endpoint: ${probe.tokenEndpoint}`);
    if (probe.pkceSupported !== undefined) push(`- S256 advertised: ${probe.pkceSupported ? "yes" : "no"}.`);
    if (probe.scopesSupportedCount !== undefined) push(`- Distinct advertised scopes: ${probe.scopesSupportedCount}.`);
    if (probe.portalHttpStatus !== undefined) push(`- Developer portal: HTTP ${probe.portalHttpStatus}${probe.portalFinalUrl ? ` at ${probe.portalFinalUrl}` : ""}.`);
    if (probe.notes) push(probe.notes);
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
