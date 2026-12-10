import type { ArtifactId } from "@/lib/artifacts";
import { GATE_LABEL, kitKinds } from "@/lib/derive";
import type { Difficulty, Guide, RequirementOwner } from "@/lib/guide-schema";

/** The five gate names, as Home and Findings use them. The tile shows the name and what it means, never a second word for it. */
export const GATE = {
  instant: { label: GATE_LABEL["instant"], glyph: "ϟ", tone: "instant" },
  "self-serve": { label: GATE_LABEL["self-serve"], glyph: "✓", tone: "instant" },
  reviewed: { label: GATE_LABEL["reviewed"], glyph: "◷", tone: "wait" },
  audited: { label: GATE_LABEL["audited"], glyph: "◇", tone: "wall" },
  "partner-gated": { label: GATE_LABEL["partner-gated"], glyph: "⚿", tone: "wall" },
} as const satisfies Record<Difficulty, { label: string; glyph: string; tone: string }>;

export const OWNERS: Record<RequirementOwner, string> = { dev: "Dev", devops: "DevOps", "legal-pm": "Legal/PM", founder: "Founder" };

/** Short tab names, in sentence case. The full file name is on the file bar. */
export const ARTIFACT_LABELS = {
  "slack-manifest": "Manifest",
  "composio-auth-config": "Auth config",
  "oauth-auth-url": "OAuth URL",
  "google-limited-use-privacy": "Privacy clause",
  "demo-video-shotlist": "Demo video",
  "scope-justifications": "Scope reasons",
  "provider-eta-email": "ETA email",
  "teammate-handoff": "Teammate handoff",
  "coding-agent-handoff": "Agent handoff",
} as const satisfies Record<ArtifactId, string>;

/** A label inside a sentence or a button: "Open auth config", but "Open ETA email" and "Preview OAuth URL". */
export function artifactName(id: ArtifactId): string {
  const label: string = ARTIFACT_LABELS[id];
  return /^[A-Z][a-z]/.test(label) ? label[0].toLowerCase() + label.slice(1) : label;
}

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
