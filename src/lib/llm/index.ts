import { accessSync, constants } from "node:fs";
import { delimiter, join } from "node:path";
import { GenerationError } from "../generate/input";
import { claude, codex } from "./local-cli";
import { ollama } from "./ollama";
import { openai } from "./openai";
import type { LlmProvider } from "./types";

const providers = { codex, claude, ollama, openai };

function codexIsInstalled(): boolean {
  return (process.env.PATH || "").split(delimiter).some((directory) => {
    try {
      accessSync(join(directory, "codex"), constants.X_OK);
      return true;
    } catch {
      return false;
    }
  });
}

export function getLlmProvider(): LlmProvider {
  const name = process.env.LLM_PROVIDER?.trim().toLowerCase();
  if (!name) return codexIsInstalled() ? codex : ollama;
  if (!Object.hasOwn(providers, name)) throw new GenerationError("The configured LLM provider is unknown.");
  return providers[name as keyof typeof providers];
}
