import { isIP } from "node:net";
import { GenerationLimit, GenerationQueue } from "@/lib/generate/admission";
import { encodeEvent, type GenerateEvent } from "@/lib/generate/events";
import { AmbiguousQueryError, GenerationError, parseQuery } from "@/lib/generate/input";
import { answerFromSaved, generateGuide, runTimeoutMs } from "@/lib/generate/pipeline";
import { record } from "@/lib/llm/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 250;

const queue = new GenerationQueue();
const limit = new GenerationLimit();
const encoder = new TextEncoder();

async function readBody(request: Request, signal: AbortSignal): Promise<Record<string, unknown>> {
  const reader = request.body?.getReader();
  const invalid = "Send a JSON body with an app name or website and an optional force flag.";
  if (!reader) throw new GenerationError(invalid);
  const decoder = new TextDecoder();
  const cancel = () => { void reader.cancel().catch(() => {}); };
  signal.addEventListener("abort", cancel, { once: true });
  let size = 0;
  let body = "";
  try {
    signal.throwIfAborted();
    while (true) {
      const result = await reader.read();
      signal.throwIfAborted();
      if (result.done) break;
      size += result.value.byteLength;
      if (size > 2048) {
        cancel();
        throw new GenerationError("The request body is too large.");
      }
      body += decoder.decode(result.value, { stream: true });
    }
    return record(JSON.parse(body + decoder.decode()));
  } catch (error) {
    signal.throwIfAborted();
    throw error instanceof GenerationError ? error : new GenerationError(invalid);
  } finally {
    signal.removeEventListener("abort", cancel);
    reader.releaseLock();
  }
}

function clientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",").pop()?.trim();
  if (forwarded && isIP(forwarded)) return forwarded;
  const real = request.headers.get("x-real-ip");
  return real && isIP(real) ? real : "unknown";
}

export function POST(request: Request): Response {
  const disconnected = new AbortController();
  const timeout = AbortSignal.timeout(runTimeoutMs);
  const signal = AbortSignal.any([request.signal, disconnected.signal, timeout]);
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const readable = () => !request.signal.aborted && !disconnected.signal.aborted;
      const emit = (event: GenerateEvent) => {
        if (readable()) controller.enqueue(encoder.encode(encodeEvent(event)));
      };
      const heartbeat = setInterval(() => {
        if (readable()) controller.enqueue(encoder.encode(": keep-alive\n\n"));
      }, 15_000);

      void (async () => {
        try {
          const body = await readBody(request, signal);
          const query = parseQuery(body.query, { keepLookupPath: true });
          if (body.force !== undefined && typeof body.force !== "boolean") {
            throw new GenerationError("The force flag must be a boolean.");
          }
          // Saved guides answer here, outside the run quota and the queue. Only research runs count.
          if (await answerFromSaved(query, body.force === true, emit)) return;
          const refund = limit.admit(clientIp(request));
          let queued = false;
          await queue.run(signal, () => {
            queued = true;
            emit({ type: "step", id: "queued", label: "Queued", status: "running", at: new Date().toISOString() });
          }, async () => {
            if (queued) emit({ type: "step", id: "queued", label: "Queued", status: "ok", at: new Date().toISOString() });
            // Another run may have saved this guide while the request waited in the queue.
            const { reused } = await generateGuide(query, body.force === true, signal, emit);
            if (reused) refund();
          });
        } catch (error) {
          const message = timeout.aborted ? "Generation took more than four minutes."
            : error instanceof GenerationError ? error.message : "Guide generation failed.";
          const candidates = error instanceof AmbiguousQueryError ? error.candidates : undefined;
          emit({ type: "error", message, retryable: timeout.aborted || !(error instanceof GenerationError) || error.retryable, candidates });
        } finally {
          clearInterval(heartbeat);
          if (!disconnected.signal.aborted) controller.close();
        }
      })();
    },
    cancel() {
      disconnected.abort();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}
