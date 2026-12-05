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

export const Guide = z.object({
  slug: z.string().regex(/^[a-z0-9-]+$/),
  name: z.string(),
  provider: z.string(),
  website: z.string().url(),
  developerPortal: z.string().url().optional(),
  category: z.string(),
  composio: z.object({
    slug: z.string().optional(),
    /** true: Composio supplies an OAuth app; false: bring your own; null: not in catalog */
    managedOAuth: z.boolean().nullable(),
  }),
  /** two plain sentences: the verdict a developer reads first */
  summary: z.string(),
  difficulty: Difficulty,
  devReady: z.object({ minutes: Range, label: z.string(), note: z.string() }),
  production: z.object({
    /** null when there is no meaningful upper bound (partner programs, unknown) */
    days: Range.nullable(),
    label: z.string(),
    gate: z.string(),
    note: z.string(),
    /**
     * Id of the step whose completion starts the provider's clock (the actual
     * submission or application). Null when no step does. Absent: derived.
     */
    submitStepId: z.string().nullish(),
  }),
  cost: z.object({ level: z.enum(["free", "$", "$$", "$$$", "unknown"]), note: z.string() }),
  phases: z.array(Phase),
  steps: z.array(Step).min(3),
  requirements: z.array(Requirement),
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
