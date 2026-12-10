import type { ArtifactId } from "@/lib/artifacts";
import { kitKinds, type ActiveGuide } from "@/lib/derive";
import type { Difficulty, Guide, RequirementOwner } from "@/lib/guide-schema";

export const GATE = {
  instant: { label: "Instant", glyph: "ϟ", tone: "instant", value: "No review" },
  "self-serve": { label: "No review", glyph: "✓", tone: "instant", value: "Self-serve" },
  reviewed: { label: "Reviewed", glyph: "◷", tone: "wait", value: "Provider review" },
  audited: { label: "Audited", glyph: "◇", tone: "wall", value: "Review and audit" },
  "partner-gated": { label: "Partner", glyph: "⚿", tone: "wall", value: "Partner program" },
} as const satisfies Record<Difficulty, { label: string; glyph: string; tone: string; value: string }>;

/** Some routes author their decision and stages without overriding the base difficulty. */
export function workbenchDifficulty(active: ActiveGuide): Difficulty {
  const { route, difficulty, production, phases } = active;
  if (!route || route.difficulty || production.reviewRequired === undefined) return difficulty;
  if (!production.reviewRequired) return difficulty === "instant" ? "instant" : "self-serve";
  if (phases.some(({ kind }) => kind === "partner")) return "partner-gated";
  if (phases.some(({ kind }) => kind === "audit")) return "audited";
  return "reviewed";
}

export const OWNERS: Record<RequirementOwner, string> = { dev: "Dev", devops: "DevOps", "legal-pm": "Legal/PM", founder: "Founder" };

export const ARTIFACT_LABELS = {
  "slack-manifest": "Slack Manifest",
  "composio-auth-config": "Composio Auth Config",
  "oauth-auth-url": "OAuth Auth URL",
  "google-limited-use-privacy": "Limited Use Privacy",
  "demo-video-shotlist": "Demo Shot List",
  "scope-justifications": "Scope Justifications",
  "provider-eta-email": "Review Email",
  "teammate-handoff": "Teammate Handoff",
  "coding-agent-handoff": "Coding Agent Handoff",
} as const satisfies Record<ArtifactId, string>;

export const ARTIFACT_IDS = Object.keys(ARTIFACT_LABELS) as ArtifactId[];

export const RENEWAL = {
  recertification: "Annual recertification",
  casa: "CASA reassessment",
  both: "Annual recertification and CASA reassessment",
} as const;

export function stepFiles(step: Guide["steps"][number], slug: string): ArtifactId[] {
  if (step.actor === "human" && !step.agentCan) return [];
  const context = [step.title, step.agentCan].filter(Boolean).join(" ");
  const matches: ArtifactId[] = [];
  if (slug === "slack" && /manifest|create.*app/i.test(context)) matches.push("slack-manifest");
  if (/privacy|limited use/i.test(context)) matches.push("google-limited-use-privacy");
  if (/demo|\bvideo\b/i.test(context)) matches.push("demo-video-shotlist");
  if (/scope|justif/i.test(context)) matches.push("scope-justifications");
  if (/credential|client|redirect|callback|auth config/i.test(context)) matches.push("composio-auth-config", "oauth-auth-url");
  return matches;
}

export function requirementFiles(label: string): ArtifactId[] {
  const kinds = kitKinds(label);
  if (kinds.includes("privacy")) return ["google-limited-use-privacy"];
  if (kinds.includes("video")) return ["demo-video-shotlist"];
  if (/scopes?|justification/i.test(label)) return ["scope-justifications"];
  if (/callback|redirect/i.test(label)) return ["composio-auth-config"];
  return [];
}
