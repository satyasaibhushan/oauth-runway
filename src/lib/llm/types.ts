import type { z } from "zod";

export type ResearchSource = { url: string; title?: string };

export type CompletionRequest = {
  prompt: string;
  schema: z.ZodType;
  signal: AbortSignal;
  researchQueries?: string[];
  onProgress?: (detail: string) => void;
  onSource?: (source: ResearchSource) => void;
};

export type Completion = { value: unknown; model: string };

export interface LlmProvider {
  name: "openai" | "codex" | "claude" | "ollama";
  complete(request: CompletionRequest): Promise<Completion>;
}

export function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

export function parseModelJson(value: string): unknown {
  const output = value.trim().replace(/^```(?:json)?\s*\n([\s\S]+?)\n```$/i, "$1");
  try {
    return JSON.parse(output) as unknown;
  } catch {
    return undefined;
  }
}
