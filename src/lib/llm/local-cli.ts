import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { GenerationError } from "../generate/input";
import { parseModelJson, record, type CompletionRequest, type LlmProvider } from "./types";

async function runCommand(
  command: "codex" | "claude",
  args: string[],
  prompt: string,
  signal: AbortSignal,
  readLine: (line: string) => void,
): Promise<void> {
  signal.throwIfAborted();
  const cwd = await mkdtemp(join(tmpdir(), "runway-"));
  const env = {
    NODE_ENV: process.env.NODE_ENV,
    ...Object.fromEntries(["PATH", "HOME", "USERPROFILE", "SystemRoot", "LANG", "LC_ALL", "TMPDIR", "CODEX_HOME", "CLAUDE_CONFIG_DIR"]
      .map((key) => [key, process.env[key]])),
  };
  try {
    await new Promise<void>((resolve, reject) => {
      signal.throwIfAborted();
      const detached = process.platform !== "win32";
      const child = spawn(command, args, { cwd, env, detached, stdio: ["pipe", "pipe", "ignore"] });
      let size = 0;
      let exceededLimit = false;
      function kill() {
        if (!child.pid) return;
        try {
          if (detached) process.kill(-child.pid, "SIGKILL");
          else child.kill("SIGKILL");
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== "ESRCH") child.kill("SIGKILL");
        }
      }
      signal.addEventListener("abort", kill, { once: true });
      if (signal.aborted) kill();
      const lines = createInterface({ input: child.stdout });
      child.stdout.on("data", (chunk: Buffer) => {
        size += chunk.length;
        if (size > 4 * 1024 * 1024) {
          exceededLimit = true;
          kill();
        }
      });
      lines.on("line", readLine);
      child.stdin.on("error", () => {});
      child.stdin.end(prompt);
      child.once("error", () => {
        reject(new GenerationError(`Could not start ${command}. Check that the CLI is installed.`));
      });
      child.once("close", (code) => {
        signal.removeEventListener("abort", kill);
        if (signal.aborted) reject(signal.reason);
        else if (exceededLimit) reject(new GenerationError(`${command} returned too much output.`, true));
        else if (code === 0) resolve();
        else reject(new GenerationError(`${command} exited with code ${code}. Check CLI sign-in and availability.`, true));
      });
    });
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
}

function jsonPrompt(request: CompletionRequest): string {
  return `${request.prompt}\nReturn a single JSON object with no prose outside it.`;
}

export const codex: LlmProvider = {
  name: "codex",
  async complete(request) {
    const model = "gpt-6.2-sol";
    const args = [
      "exec", "--ignore-user-config", "--ignore-rules", "--ephemeral",
      "--skip-git-repo-check", "--sandbox", "read-only", "--disable", "shell_tool",
      "--disable", "unified_exec", "--disable", "hooks", "-c", 'approval_policy="never"',
      "-c", 'model_reasoning_effort="low"', "-c", request.researchQueries ? 'web_search="live"' : 'web_search="disabled"',
      "--json", "-m", model, "-",
    ];
    let final = "";
    let searches = 0;
    await runCommand("codex", args, jsonPrompt(request), request.signal, (line) => {
      const event = record(parseModelJson(line));
      const item = record(event.item);
      if (event.type === "item.completed" && item.type === "agent_message" && typeof item.text === "string") {
        final = item.text;
      }
      if (event.type !== "item.completed" || item.type !== "web_search") return;
      const action = record(item.action);
      if (action.type === "search") {
        request.onProgress?.(`Completed ${++searches} web ${searches === 1 ? "search" : "searches"}.`);
      }
      if ((action.type === "open_page" || action.type === "find_in_page") && typeof action.url === "string") {
        request.onSource?.({ url: action.url, title: typeof action.title === "string" ? action.title : undefined });
      }
    });
    return { value: parseModelJson(final), model };
  },
};

export const claude: LlmProvider = {
  name: "claude",
  async complete(request) {
    const allowed = request.researchQueries ? "WebSearch,WebFetch" : "";
    const args = [
      "-p", "--output-format", "json", "--safe-mode", "--restricted",
      "--no-session-persistence", "--strict-mcp-config", "--permission-mode", "dontAsk",
      "--tools", allowed, "--allowedTools", allowed,
    ];
    const output: string[] = [];
    await runCommand("claude", args, jsonPrompt(request), request.signal, (line) => output.push(line));
    const result = record(parseModelJson(output.join("\n")));
    if (result.is_error) throw new GenerationError("Claude could not complete the request.", true);
    const model = Object.keys(record(result.modelUsage))[0] || "claude";
    return { value: typeof result.result === "string" ? parseModelJson(result.result) : undefined, model };
  },
};
