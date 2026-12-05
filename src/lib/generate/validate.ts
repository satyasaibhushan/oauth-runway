import { Guide } from "../guide-schema";
import { publicUrl } from "./input";

function resolvesPointer(guide: Guide, pointer: string | null | undefined): boolean {
  if (!pointer?.startsWith("/") || /~(?![01])/.test(pointer)) return false;

  let value: unknown = guide;
  for (const segment of pointer.slice(1).split("/")) {
    const key = segment.replaceAll("~1", "/").replaceAll("~0", "~");
    if (value === null || typeof value !== "object") return false;
    if (Array.isArray(value) && !/^(0|[1-9]\d*)$/.test(key)) return false;
    if (!Object.hasOwn(value, key)) return false;
    value = (value as Record<string, unknown>)[key];
  }
  return value != null;
}

export function validateGuide(raw: unknown, slug: string):
  { guide: Guide; problems: [] } | { guide?: undefined; problems: string[] } {
  const parsed = Guide.safeParse(raw);
  if (!parsed.success) {
    return { problems: parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`) };
  }

  const g = parsed.data;
  const problems: string[] = [];
  if (slug !== g.slug) problems.push(`slug "${g.slug}" must match file name`);
  const submitStepId = g.production.submitStepId;
  if (typeof submitStepId === "string" && !g.steps.some((step) => step.id === submitStepId)) {
    problems.push("production.submitStepId: expected an existing step id");
  }
  for (const step of g.steps) {
    if (/\b(redirected|showed|opened|returned|loaded|displayed|landed)\b/i.test(step.title)) {
      problems.push(`steps.${step.id}.title: write an instruction and put browser observations in evidence`);
    }
  }
  const ids = new Set(g.sources.map((source) => source.id));
  const evidence = [
    ...g.steps.map((step) => ({ where: `steps.${step.id}`, evidence: step.evidence })),
    ...(["requirements", "blockers", "nuances", "shortcuts"] as const).flatMap((field) =>
      g[field].map((item, index) => ({ where: `${field}.${index}`, evidence: item.evidence })),
    ),
  ];
  for (const { where, evidence: claim } of evidence) {
    for (const id of claim.sourceIds) {
      if (!ids.has(id)) problems.push(`${where}: unknown source id "${id}"`);
    }
    if (claim.status === "sourced" && !claim.sourceIds.length) {
      problems.push(`${where}: "sourced" needs sourceIds`);
    }
    if (claim.status === "tested" && !g.attempt.performed) {
      problems.push(`${where}: "tested" but attempt.performed is false`);
    }
    if (g.meta.generatedBy !== "agent-live") continue;
    if (claim.status === "tested") {
      problems.push(`${where}: live browser observations belong in attempt.steps`);
    }
    if (["inferred", "uncertain"].includes(claim.status) && !claim.note?.trim()) {
      problems.push(`${where}: "${claim.status}" needs an evidence note`);
    }
    if (claim.status === "uncertain" && !g.openQuestions.length) {
      problems.push(`${where}: "uncertain" needs an open question`);
    }
  }

  for (const [index, blocker] of g.blockers.entries()) {
    const pointer = blocker.whatToDoFrom;
    if ((blocker.whatToDo != null || pointer != null) && !resolvesPointer(g, pointer)) {
      problems.push(`blockers.${index}.whatToDoFrom: expected a JSON pointer to an existing item in this guide`);
    }
  }

  if (g.devReady.minutes.min > g.devReady.minutes.max) problems.push("devReady.minutes min > max");
  if (g.production.days && g.production.days.min > g.production.days.max) problems.push("production.days min > max");
  if (g.difficulty === "instant" && g.production.days && g.production.days.max > 1) {
    problems.push("instant apps cannot wait more than a day for production");
  }
  if (!g.phases.length) problems.push("phases must not be empty");
  if (g.meta.generatedBy === "agent-live") {
    if (g.steps.length < 4 || g.steps.length > 9) problems.push("steps needs 4 to 9 items");
    if (new Set(g.steps.map((step) => step.id)).size !== g.steps.length) problems.push("steps needs unique ids");
    if (g.steps.some((step) => step.actor === "both" && (!step.agentCan?.trim() || !step.humanMust?.trim()))) {
      problems.push('each step with actor "both" needs agentCan and humanMust');
    }
    if (g.steps.some((step) => step.url && !publicUrl(step.url))) problems.push("step URLs must be public HTTP(S) links");
    if (g.phases.some((phase) => phase.days.min > phase.days.max)) problems.push("phase days min > max");
  }

  return problems.length ? { problems } : { guide: g, problems: [] };
}
