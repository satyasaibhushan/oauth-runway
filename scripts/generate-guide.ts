import { parseArgs } from "node:util";
import { encodeEvent } from "../src/lib/generate/events";
import { AmbiguousQueryError, GenerationError, parseQuery } from "../src/lib/generate/input";
import { generateGuide, runTimeoutMs } from "../src/lib/generate/pipeline";

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { force: { type: "boolean" }, help: { type: "boolean" } },
  });
  if (values.help || !positionals.length) {
    console.log("Usage: npx tsx scripts/generate-guide.ts [--force] <app name or public website>");
    return;
  }
  const interrupted = new AbortController();
  process.once("SIGINT", () => interrupted.abort(new GenerationError("Generation interrupted.", true)));
  process.once("SIGTERM", () => interrupted.abort(new GenerationError("Generation interrupted.", true)));
  const timeout = AbortSignal.timeout(runTimeoutMs);
  const signal = AbortSignal.any([interrupted.signal, timeout]);
  try {
    const query = parseQuery(positionals.join(" "), { keepLookupPath: true });
    await generateGuide(query, values.force === true, signal, (event) => {
      process.stdout.write(encodeEvent(event));
    });
  } catch (error) {
    const message = timeout.aborted ? "Generation took more than four minutes."
      : error instanceof GenerationError ? error.message : "Guide generation failed.";
    const candidates = error instanceof AmbiguousQueryError ? error.candidates : undefined;
    process.stdout.write(encodeEvent({ type: "error", message, retryable: timeout.aborted || !(error instanceof GenerationError) || error.retryable, candidates }));
    process.exitCode = 1;
  }
}

void main().catch(() => {
  console.error("Invalid arguments. Run with --help for usage.");
  process.exitCode = 1;
});
