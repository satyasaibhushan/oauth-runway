import { z } from "zod";

/**
 * The guide contract. Every guide in data/guides/*.json, every live-generated
 * guide in data/generated/*.json, and every API response validates against it.
 * Change it only with a matching change to docs/GUIDE_AUTHORING.md.
 */

export const EvidenceStatus = z.enum(["tested", "sourced", "inferred", "uncertain"]);

export const Evidence = z.object({
  status: EvidenceStatus,
  /** ids from guide.sources; required for "sourced" */
  sourceIds: z.array(z.string()).default([]),
  note: z.string().optional(),
});

/**
 * instant: client ID works for any user, no review.
 * self-serve: a few forms (branding, domain, privacy URL) but no human review to go live.
 * reviewed: provider review / marketplace approval before users outside your org can connect.
 * audited: review plus a security assessment or paid third-party audit.
 * partner-gated: needs a partner program, paid API tier, or business approval to get useful scopes.
 */
export const Difficulty = z.enum(["instant", "self-serve", "reviewed", "audited", "partner-gated"]);

export const Range = z.object({ min: z.number().nonnegative(), max: z.number().nonnegative() });

export const Actor = z.enum(["agent", "human", "both"]);

export const Step = z.object({
  id: z.string(),
  title: z.string(),
  detail: z.string(),
  actor: Actor,
  /** what an agent can do in this step (draft, check, fill, explain) */
  agentCan: z.string().optional(),
  /** what only the developer can do (sign in, pay, verify domain, record video) */
  humanMust: z.string().optional(),
  lifecycle: z.enum(["cutover", "renewal"]).optional(),
  duration: z.string().optional(),
  url: z.string().url().optional(),
  evidence: Evidence,
});

export const Phase = z.object({
  label: z.string(),
  kind: z.enum(["setup", "review", "audit", "partner", "wait"]),
  days: Range,
});

export const Item = z.object({ title: z.string(), detail: z.string(), evidence: Evidence });

export const Blocker = Item.extend({
  /** One or two imperative sentences on how to get past this, at most 240 characters. Null when the guide holds no way around it. */
  whatToDo: z.string().max(240).nullish(),
  /** JSON pointer to the item in this guide that supports the fix, such as "/shortcuts/1" or "/nuances/2". */
  whatToDoFrom: z.string().nullish(),
});

export const Requirement = z.object({
  label: z.string(),
  /** when it applies, e.g. "always", "restricted scopes", "public distribution" */
  when: z.string(),
  evidence: Evidence,
});

export const Scope = z.object({
  name: z.string(),
  tier: z.enum(["basic", "sensitive", "restricted", "admin", "unknown"]),
  note: z.string().optional(),
});

export const AttemptStep = z.object({
  action: z.string(),
  result: z.string(),
  /** file name under data/attempts/<slug>/, served at /api/attempts/<slug>/<file> */
  screenshot: z.string().optional(),
  /** the page the browser actually landed on for this step, after redirects */
  url: z.string().url().optional(),
});

export const Attempt = z.object({
  performed: z.boolean(),
  date: z.string().optional(),
  summary: z.string(),
  stoppedAt: z.string().optional(),
  steps: z.array(AttemptStep).default([]),
});

export const Source = z.object({
  id: z.string(),
  title: z.string(),
  url: z.string().url(),
  retrieved: z.string(),
  kind: z.enum(["official-docs", "policy", "composio-docs", "forum", "blog", "other"]),
});

export const DevReady = z.object({ minutes: Range, label: z.string(), note: z.string() });

export const Production = z.object({
  /** null when there is no meaningful upper bound (partner programs, unknown) */
  days: Range.nullable(),
  label: z.string(),
  gate: z.string(),
  note: z.string(),
  /**
   * Id of the step whose completion starts the provider's clock (the actual
   * submission or application). Null when no step does. Legacy guides can omit this field.
   */
  submitStepId: z.string().nullish(),
});

export const Cost = z.object({ level: z.enum(["free", "$", "$$", "$$$", "unknown"]), note: z.string() });

const Composio = z.object({
  slug: z.string().optional(),
  /** true: Composio supplies an OAuth app; false: bring your own; null: not in catalog */
  managedOAuth: z.boolean().nullable(),
});

export const Id = z.string().regex(/^[a-z0-9](?:[a-z0-9-]{0,47})$/);
export const Text = z.string().trim().min(1);
export const Https = z.url({ protocol: /^https$/ });
export const Instant = z.iso.datetime(); // UTC, with trailing Z
export const Index = z.number().int().nonnegative();

export const Timing = z.object({
  kind: z.enum(["provider-estimate", "observed", "proxy", "unknown"]),
  sourceIds: z.array(z.string().min(1)),
  startEvent: Text,
  completed: z.boolean().optional(),
});

export const RequirementOwner = z.enum(["dev", "devops", "legal-pm", "founder"]);
export const RequirementV3 = Requirement.extend({
  owner: RequirementOwner.optional(),
  highRejectionRisk: z.boolean().optional(),
});

export const DevReadyV3 = DevReady.extend({
  start: z.enum(["immediate", "conditional", "unbounded"]).optional(),
  prerequisite: Text.optional(),
  basis: z.enum(["estimate", "measured"]).optional(),
  firstCallMinutes: Range.optional(),
});

export const ProductionV3 = Production.extend({
  timing: Timing.optional(),
  decisionOwner: Text.optional(),
  reviewRequired: z.boolean().optional(),
});

export const PhaseV3 = Phase.extend({ timing: Timing.optional() });

export const TestModeWarning = z.object({
  label: Text,
  expiresAfterDays: z.number().int().positive().max(365).optional(),
  detail: Text,
});

export const RouteOption = z.object({
  id: Id,
  label: Text,
  summary: Text,
  default: z.boolean().optional(),
  difficulty: Difficulty.optional(),
  devReady: DevReadyV3.optional(),
  production: ProductionV3.optional(),
  cost: Cost.optional(),
  phases: z.array(PhaseV3).optional(),
  includeStepIds: z.array(Id).optional(),
  excludeStepIds: z.array(Id).optional(),
  includeRequirementIndices: z.array(Index).optional(),
  excludeRequirementIndices: z.array(Index).optional(),
  scopes: z.array(z.string().regex(/^[\x21\x23-\x5B\x5D-\x7E]+$/)).optional(),
  managedBridgeNote: Text.optional(),
  managedEligible: z.boolean().optional(),
  testModeWarning: TestModeWarning.optional(),
  slackToken: z.enum(["bot", "user"]).optional(),
  renewal: z.enum(["recertification", "casa", "both"]).optional(),
});

export const AiPolicy = z.object({
  status: z.enum(["allowed", "restricted", "prohibited", "check-terms"]),
  summary: Text,
  detail: Text,
  evidence: Evidence,
});

export const RejectionReason = z.object({
  id: Id,
  symptom: Text,
  cause: Text,
  fix: Text,
  stepId: Id.optional(),
  /** Indexes into the guide's requirements that this objection is about. They carry the rejection trap mark. */
  requirementIndexes: z.array(z.number().int().nonnegative()).max(8).optional(),
  evidence: Evidence.optional(),
});

export const OAuthProbe = z.object({
  probedAt: Instant,
  discoveryUrl: Https.optional(),
  issuer: Https.optional(),
  authorizationEndpoint: Https.optional(),
  tokenEndpoint: Https.optional(),
  pkceSupported: z.boolean().optional(), // S256, when advertised
  scopesSupportedCount: Index.optional(),
  portalHttpStatus: z.number().int().min(100).max(599).optional(),
  portalFinalUrl: Https.optional(),
  notes: Text.optional(),
});

export const ReviewContact = z.object({
  label: Text,
  url: Https.optional(),
  email: z.email().optional(),
});

export const ComposioV3 = Composio.extend({
  authScheme: z.enum(["OAUTH2", "API_KEY", "BEARER_TOKEN", "BASIC"]).optional(),
  managedScopes: z.array(z.string().min(1)).optional(),
  customScopes: z.array(z.string().min(1)).optional(),
});

export const Guide = z.object({
  slug: z.string().regex(/^[a-z0-9-]+$/),
  name: z.string(),
  provider: z.string(),
  website: z.string().url(),
  developerPortal: z.string().url().optional(),
  category: z.string(),
  composio: ComposioV3,
  /** two plain sentences: the verdict a developer reads first */
  summary: z.string(),
  difficulty: Difficulty,
  devReady: DevReadyV3,
  production: ProductionV3,
  cost: Cost,
  phases: z.array(PhaseV3),
  steps: z.array(Step).min(3),
  requirements: z.array(RequirementV3),
  routes: z.array(RouteOption).min(1).max(16).optional(),
  aiPolicy: AiPolicy.optional(),
  rejectionReasons: z.array(RejectionReason).max(24).optional(),
  oauthProbe: OAuthProbe.optional(),
  reviewContact: ReviewContact.optional(),
  blockers: z.array(Blocker),
  nuances: z.array(Item),
  shortcuts: z.array(Item).default([]),
  scopes: z.array(Scope).default([]),
  handoff: z.object({ agentCan: z.array(z.string()), humanMust: z.array(z.string()) }),
  attempt: Attempt,
  sources: z.array(Source).min(1),
  openQuestions: z.array(z.string()).default([]),
  meta: z.object({
    generatedBy: z.enum(["agent-batch", "agent-live", "hand-reviewed"]),
    model: z.string(),
    lastChecked: z.string(),
    reviewed: z.boolean(),
  }),
});

export type Guide = z.infer<typeof Guide>;
export type Difficulty = z.infer<typeof Difficulty>;
export type EvidenceStatus = z.infer<typeof EvidenceStatus>;
export type DevReady = z.infer<typeof DevReady>;
export type Production = z.infer<typeof Production>;
export type Cost = z.infer<typeof Cost>;
export type Timing = z.infer<typeof Timing>;
export type RequirementOwner = z.infer<typeof RequirementOwner>;
export type RequirementV3 = z.infer<typeof RequirementV3>;
export type DevReadyV3 = z.infer<typeof DevReadyV3>;
export type ProductionV3 = z.infer<typeof ProductionV3>;
export type PhaseV3 = z.infer<typeof PhaseV3>;
export type TestModeWarning = z.infer<typeof TestModeWarning>;
export type RouteOption = z.infer<typeof RouteOption>;
export type AiPolicy = z.infer<typeof AiPolicy>;
export type RejectionReason = z.infer<typeof RejectionReason>;
export type OAuthProbe = z.infer<typeof OAuthProbe>;
export type ReviewContact = z.infer<typeof ReviewContact>;
export type ComposioV3 = z.infer<typeof ComposioV3>;
