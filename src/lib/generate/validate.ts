import { Guide } from "../guide-schema";
import { isProviderUrl, registrableDomain } from "./provider-hosts";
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

export function validateGuide(raw: unknown, slug: string, options: { liveDraft?: boolean } = {}):
  { guide: Guide; problems: [] } | { guide?: undefined; problems: string[] } {
  const parsed = Guide.safeParse(raw);
  if (!parsed.success) {
    return { problems: parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`) };
  }

  const g = enrichGuide(parsed.data);
  const problems = validateGuideReferences(g, options);
  if (slug !== g.slug) problems.push(`slug "${g.slug}" must match file name`);
  for (const step of g.steps) {
    if (/\b(redirected|showed|opened|returned|loaded|displayed|landed)\b/i.test(step.title)) {
      problems.push(`steps.${step.id}.title: write an instruction and put browser observations in evidence`);
    }
  }
  for (const [index, blocker] of g.blockers.entries()) {
    const pointer = blocker.whatToDoFrom;
    if ((blocker.whatToDo != null || pointer != null) && !resolvesPointer(g, pointer)) {
      problems.push(`blockers.${index}.whatToDoFrom: expected a JSON pointer to an existing item in this guide`);
    }
  }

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
  }

  return problems.length ? { problems } : { guide: g, problems: [] };
}

/** Canonical catalog facts for guides saved before their toolkit was indexed. */
function enrichGuide(guide: Guide): Guide {
  if (guide.slug !== "pandadoc" || guide.composio.managedOAuth !== null) return guide;
  const url = "https://docs.composio.dev/toolkits/pandadoc.md";
  const sources = guide.sources.some((source) => source.url === url) ? guide.sources : [
    ...guide.sources,
    { id: "composio-pandadoc-toolkit", title: "PandaDoc toolkit authentication", url, retrieved: "2026-12-11", kind: "composio-docs" as const },
  ];
  return { ...guide, composio: { ...guide.composio, slug: "PANDADOC", authScheme: "API_KEY" }, sources };
}

export function validateGuideReferences(g: Guide, { liveDraft = false }: { liveDraft?: boolean } = {}): string[] {
  const problems: string[] = [];
  const issue = (path: string, message: string) => problems.push(`${path}: ${message}`);
  const stepIds = new Set(g.steps.map((step) => step.id));
  const sourceById = new Map(g.sources.map((source) => [source.id, source]));
  const domains = new Set([g.website].map((url) => registrableDomain(new URL(url).hostname)));
  const official = (id: string) => {
    const source = sourceById.get(id);
    return source && (source.kind === "official-docs" || source.kind === "policy") && isProviderUrl(source.url, domains);
  };
  const submitStepId = g.production.submitStepId;
  if (typeof submitStepId === "string" && !stepIds.has(submitStepId)) {
    issue("production.submitStepId", "expected an existing step id");
  }
  if (liveDraft && submitStepId === undefined) issue("production.submitStepId", "name the actual submit step or use explicit null");
  const evidence = [
    ...(g.aiPolicy ? [{ where: "aiPolicy.evidence", evidence: g.aiPolicy.evidence }] : []),
    ...(g.rejectionReasons ?? []).flatMap((reason, index) => reason.evidence ? [{ where: `rejectionReasons.${index}.evidence`, evidence: reason.evidence }] : []),
    ...g.steps.map((step) => ({ where: `steps.${step.id}`, evidence: step.evidence })),
    ...(["requirements", "blockers", "nuances", "shortcuts"] as const).flatMap((field) =>
      g[field].map((item, index) => ({ where: `${field}.${index}`, evidence: item.evidence })),
    ),
  ];
  for (const { where, evidence: claim } of evidence) {
    for (const id of claim.sourceIds) {
      if (!sourceById.has(id)) problems.push(`${where}: unknown source id "${id}"`);
    }
    if (claim.status === "sourced" && !claim.sourceIds.length) {
      problems.push(`${where}: "sourced" needs sourceIds`);
    }
    if (claim.status === "tested" && !g.attempt.performed) {
      problems.push(`${where}: "tested" but attempt.performed is false`);
    }
    if (g.meta.generatedBy !== "agent-live" && !where.endsWith(".evidence")) continue;
    if (claim.status === "tested" && g.meta.generatedBy === "agent-live") {
      problems.push(`${where}: live browser observations belong in attempt.steps`);
    }
    if (["inferred", "uncertain"].includes(claim.status) && !claim.note?.trim()) {
      problems.push(`${where}: "${claim.status}" needs an evidence note`);
    }
    if (claim.status === "uncertain" && !g.openQuestions.length) {
      problems.push(`${where}: "uncertain" needs an open question`);
    }
  }

  function unique<T>(values: readonly T[] | undefined, path: string, valid: (value: T) => boolean, message: string) {
    const seen = new Set<T>();
    values?.forEach((value, index) => {
      if (!valid(value)) issue(`${path}.${index}`, message);
      if (seen.has(value)) issue(`${path}.${index}`, "duplicate value");
      seen.add(value);
    });
  }

  function range(value: Guide["production"]["days"] | undefined, path: string) {
    if (value && value.min > value.max) issue(path, "min must be at most max");
  }

  function timing(value: Guide["production"]["timing"], path: string) {
    if (!value) return;
    unique(value.sourceIds, `${path}.sourceIds`, (id) => sourceById.has(id), "unknown source ID");
    if (value.kind !== "unknown" && !value.sourceIds.length) issue(`${path}.sourceIds`, "cite the timing source");
    if (value.kind === "observed" && value.completed === undefined) issue(`${path}.completed`, "state whether the observation completed");
    if (value.kind === "provider-estimate" && !value.sourceIds.some(official)) {
      issue(`${path}.sourceIds`, "cite an official provider estimate");
    }
  }

  function setup(value: Guide["devReady"], path: string) {
    range(value.minutes, `${path}.minutes`);
    range(value.firstCallMinutes, `${path}.firstCallMinutes`);
    if (value.start && value.start !== "immediate" && !value.prerequisite) {
      issue(`${path}.prerequisite`, "name the prerequisite for this start");
    }
    if (value.firstCallMinutes && (value.firstCallMinutes.min < value.minutes.min || value.firstCallMinutes.max < value.minutes.max)) {
      issue(`${path}.firstCallMinutes`, "first-call time includes setup");
    }
    if (value.basis === "measured") {
      const cited = g.sources.some((source) => value.note.includes(source.url) || value.note.includes(`[${source.id}]`));
      const run = g.attempt.performed && g.attempt.steps.some((step) =>
        /\b(?:call|operation|request)\b/i.test(step.action) && /\d\s*(?:seconds?|minutes?|s\b|min\b)/i.test(step.result));
      if (!cited && !run) issue(`${path}.basis`, "cite a timed run or record the operation and timing in the attempt");
    }
  }

  function production(value: Guide["production"], path: string, authored: boolean) {
    range(value.days, `${path}.days`);
    timing(value.timing, `${path}.timing`);
    if (authored && value.reviewRequired === undefined) issue(`${path}.reviewRequired`, "state whether review is required");
    if ((authored || value.reviewRequired !== undefined) && value.submitStepId === undefined) {
      issue(`${path}.submitStepId`, "name the actual submit step or use explicit null");
    }
    if (value.reviewRequired === false && value.submitStepId != null) issue(`${path}.submitStepId`, "a no-review path uses null");
    if (value.reviewRequired === true && value.submitStepId != null && !value.decisionOwner) {
      issue(`${path}.decisionOwner`, "name who decides");
    }
    if ((liveDraft || authored || value.reviewRequired !== undefined) && value.days && value.days.max > 0 &&
        !(value.reviewRequired === false && value.days.max <= 1) && value.timing?.kind !== "provider-estimate") {
      issue(`${path}.timing`, "a comparable production range needs a provider estimate");
    }
  }

  function phases(values: Guide["phases"], path: string) {
    values.forEach((phase, index) => {
      range(phase.days, `${path}.${index}.days`);
      timing(phase.timing, `${path}.${index}.timing`);
    });
  }

  setup(g.devReady, "devReady");
  production(g.production, "production", false);
  phases(g.phases, "phases");
  const scopes = new Set(g.scopes.map((scope) => scope.name));
  if (g.routes) {
    if (stepIds.size !== g.steps.length || g.steps.length > 32) issue("steps", "guides with routes need unique IDs and at most 32 steps");
    const routeIds = new Set<string>();
    let foundDefault = false;
    g.routes.forEach((route, index) => {
      const path = `routes.${index}`;
      if (route.id === "default") issue(`${path}.id`, "reserved route ID");
      if (routeIds.has(route.id)) issue(`${path}.id`, "duplicate route ID");
      routeIds.add(route.id);
      if (route.default && foundDefault) issue(`${path}.default`, "only one route can be the default");
      foundDefault ||= route.default === true;
      for (const key of ["includeStepIds", "excludeStepIds"] as const) {
        unique(route[key], `${path}.${key}`, (id) => stepIds.has(id), "unknown base step ID");
      }
      for (const key of ["includeRequirementIndices", "excludeRequirementIndices"] as const) {
        unique(route[key], `${path}.${key}`, (index) => index < g.requirements.length, "unknown base requirement index");
      }
      unique(route.scopes, `${path}.scopes`, (scope) => scopes.has(scope), "unknown scope name");
      const submit = (route.production ?? g.production).submitStepId;
      if (submit != null && (!stepIds.has(submit) || (route.includeStepIds && !route.includeStepIds.includes(submit)) || route.excludeStepIds?.includes(submit))) {
        issue(`${path}.production.submitStepId`, "submit step must be included in this route");
      }
      if (route.devReady) setup(route.devReady, `${path}.devReady`);
      if (route.production) production(route.production, `${path}.production`, true);
      if (route.phases) phases(route.phases, `${path}.phases`);
    });
  }

  for (const key of ["managedScopes", "customScopes"] as const) {
    const values = g.composio[key];
    if (!values) continue;
    unique(values, `composio.${key}`, (scope) => !/[,\s]/u.test(scope), "use one exact scope without commas or whitespace");
    const toolkit = g.composio.slug?.toLowerCase();
    const cited = toolkit && g.sources.some((source) => {
      const url = new URL(source.url);
      return source.kind === "composio-docs" && ["docs.composio.dev", "next.docs.composio.dev"].includes(url.hostname) &&
        url.pathname.replace(/\.md$|\/$/g, "").endsWith(`/toolkits/${toolkit}`);
    });
    if (!cited) issue(`composio.${key}`, "cite this toolkit's scope documentation");
  }

  if (g.aiPolicy && g.aiPolicy.status !== "check-terms" &&
      !g.aiPolicy.evidence.sourceIds.some((id) => official(id) && sourceById.get(id)?.kind === "policy")) {
    issue("aiPolicy.evidence", "cite first-party policy for a definitive finding");
  }
  const reasonIds = new Set<string>();
  g.rejectionReasons?.forEach((reason, index) => {
    if (reasonIds.has(reason.id)) issue(`rejectionReasons.${index}.id`, "duplicate ID");
    reasonIds.add(reason.id);
    if (reason.stepId && !stepIds.has(reason.stepId)) issue(`rejectionReasons.${index}.stepId`, "unknown base step ID");
    reason.requirementIndexes?.forEach((requirement, position) => {
      if (requirement >= g.requirements.length) issue(`rejectionReasons.${index}.requirementIndexes.${position}`, "unknown requirement index");
    });
  });

  function secure(value: string | undefined, path: string, issuer = false) {
    if (!value) return;
    const url = publicUrl(value);
    if (url?.protocol !== "https:" || /[\s#\\]/u.test(value) || /^https:\/\/[^/?]*@/i.test(value) || (issuer && /\?/.test(value))) {
      issue(path, "expected a public HTTPS URL without credentials or a fragment" + (issuer ? " or query" : ""));
    }
  }
  if (g.oauthProbe) {
    for (const key of ["issuer", "discoveryUrl", "authorizationEndpoint", "tokenEndpoint", "portalFinalUrl"] as const) {
      secure(g.oauthProbe[key], `oauthProbe.${key}`, key === "issuer");
    }
  }
  if (g.reviewContact) {
    const { url, email } = g.reviewContact;
    secure(url, "reviewContact.url");
    if (url && !g.sources.some((source) => official(source.id) && source.url === url)) {
      issue("reviewContact.url", "cite the provider contact page");
    }
    if (email && (!domains.has(registrableDomain(email.split("@")[1])) || !g.sources.some((source) =>
      official(source.id) && (source.url === url || source.title.toLowerCase().includes(email.toLowerCase()))))) {
      issue("reviewContact.email", "use a provider address documented in a cited first-party source");
    }
  }
  return problems;
}
