import type { GenerateEvent } from "@/lib/generate/events";
import type { Guide } from "@/lib/guide-schema";

/** Browser side of the live generation contract in src/lib/generate/events.ts. */

const EVENT_TYPES = new Set(["resolved", "step", "screenshot", "partial", "done", "error"]);

export type GenerationRun = {
  events: AsyncGenerator<GenerateEvent>;
  retry(): GenerationRun;
  stop(): { slug?: string };
};

export function createGenerationRun(query: string, { force = false, mock = false } = {}): GenerationRun {
  const controller = new AbortController();
  let slug: string | undefined;

  async function* events() {
    const { signal } = controller;
    if (signal.aborted) return;
    try {
      const source = mock ? mockGenerate(query, signal) : streamGenerate(query, signal, force);
      for await (const event of source) {
        if (signal.aborted) return;
        if (event.type === "resolved" || event.type === "done") slug = event.slug;
        else if (event.type === "partial" && event.guide.slug) slug = event.guide.slug;
        yield event;
      }
    } catch (error) {
      if (!signal.aborted) throw error;
    }
  }

  return {
    events: events(),
    retry: () => createGenerationRun(query, { force, mock }),
    stop() {
      controller.abort();
      return slug ? { slug } : {};
    },
  };
}

function parseMessage(block: string): GenerateEvent | null {
  let type = "";
  const data: string[] = [];
  for (const line of block.split(/\r?\n/)) {
    if (line.startsWith("event:")) type = line.slice(6).trim();
    else if (line.startsWith("data:")) data.push(line.slice(5).replace(/^ /, ""));
  }
  if (!data.length) return null;
  try {
    const payload = JSON.parse(data.join("\n")) as Record<string, unknown>;
    const resolved = typeof payload.type === "string" ? payload.type : type;
    return EVENT_TYPES.has(resolved) ? ({ ...payload, type: resolved } as GenerateEvent) : null;
  } catch {
    return null;
  }
}

/**
 * POSTs the query and yields each server-sent event. EventSource cannot POST,
 * so the stream is read by hand: messages are separated by a blank line.
 */
export async function* streamGenerate(query: string, signal: AbortSignal, force = false): AsyncGenerator<GenerateEvent> {
  const response = await fetch("/api/generate", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
    // `force` asks the pipeline to research again even when a fresh guide exists.
    body: JSON.stringify(force ? { query, force: true } : { query }),
    signal,
  });

  if (!response.ok || !response.body) {
    let message = `The generator returned HTTP ${response.status}.`;
    try {
      const body = (await response.json()) as { error?: string; message?: string };
      message = body.error ?? body.message ?? message;
    } catch {
      // Not JSON: keep the status message.
    }
    yield { type: "error", message, retryable: response.status >= 500 || response.status === 429 };
    return;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let finished = false;

  try {
    while (true) {
      const { value, done } = await reader.read();
      buffer += decoder.decode(value ?? new Uint8Array(), { stream: !done });
      const blocks = buffer.split(/\r?\n\r?\n/);
      buffer = done ? "" : (blocks.pop() ?? "");
      for (const block of blocks) {
        const event = parseMessage(block);
        if (!event) continue;
        yield event;
        if (event.type === "done" || event.type === "error") finished = true;
      }
      if (done) break;
    }
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }

  if (!finished) yield { type: "error", message: "The connection closed before the run finished.", retryable: true };
}

const wait = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    signal.throwIfAborted();
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", abort);
      resolve();
    }, ms);
    const abort = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    signal.addEventListener("abort", abort, { once: true });
  });

/**
 * Scripted run for developing the page without the backend. Enabled only when
 * NEXT_PUBLIC_GENERATE_MOCK=1. The content is invented and labelled as a demo.
 */
export async function* mockGenerate(query: string, signal: AbortSignal): AsyncGenerator<GenerateEvent> {
  const host = query.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").split(/[/?#]/)[0];
  const slug = (host.includes(".") ? host.split(".").slice(-2, -1)[0] : host).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "example";
  const name = slug.replace(/(^|-)([a-z])/g, (_, dash: string, letter: string) => (dash ? " " : "") + letter.toUpperCase());
  const website = `https://www.${slug}.com`;
  const today = new Date().toISOString().slice(0, 10);
  const at = () => new Date().toISOString();
  const sourced = { status: "sourced" as const, sourceIds: ["oauth-docs"] };

  const draft: Partial<Guide> = {
    steps: [
      {
        id: "sandbox",
        title: "Create a developer sandbox account",
        detail: "Sign up on the developer portal and confirm the email code. The agent reached this form and stopped at the verification step.",
        actor: "human",
        duration: "5 min",
        url: `${website}/developers`,
        evidence: { status: "tested", sourceIds: [], note: "Reached in the sandbox browser during this run." },
      },
      {
        id: "scopes",
        title: "Pick the narrowest scopes",
        detail: "Map the API calls your product makes to scopes. Read-only scopes skip the extra questions in the review form.",
        actor: "agent",
        duration: "5 min",
        evidence: sourced,
      },
      {
        id: "redirect",
        title: "Register the app and redirect URI",
        detail: "Create the app, paste the callback URL exactly as your server sends it, and copy the client ID and secret.",
        actor: "both",
        agentCan: "Prepare the callback URL and check it matches the code byte for byte.",
        humanMust: "Sign in, create the app and store the client secret.",
        duration: "10 min",
        evidence: sourced,
      },
      {
        id: "submit",
        title: "Submit the app for marketplace review",
        detail: "Public apps are reviewed before accounts outside your own can install them. Reviewers ask for a test account and a short walkthrough.",
        actor: "both",
        agentCan: "Draft the listing copy, the scope justifications and the walkthrough script.",
        humanMust: "Record the walkthrough and submit the form.",
        duration: "5 to 10 business days",
        evidence: { status: "inferred", sourceIds: ["review-policy", "forum"], note: "The policy page gives no time. The range comes from two forum reports." },
      },
    ],
    blockers: [
      {
        title: "Unlisted apps install on your own account only",
        detail: "Until review passes, other companies cannot authorize the app.",
        evidence: { status: "sourced", sourceIds: ["review-policy"] },
        whatToDo: "Submit the app for marketplace review before inviting other companies.",
        whatToDoFrom: "/steps/3",
      },
    ],
    requirements: [
      { label: "Privacy policy URL", when: "public apps", evidence: { status: "sourced", sourceIds: ["review-policy"] } },
      { label: "Test account for reviewers", when: "marketplace review", evidence: { status: "sourced", sourceIds: ["review-policy"] } },
    ],
    sources: [
      { id: "oauth-docs", title: `${name} OAuth 2.0 authorization guide`, url: `${website}/developers/oauth`, retrieved: today, kind: "official-docs" },
      { id: "review-policy", title: `${name} marketplace review policy`, url: `${website}/developers/review`, retrieved: today, kind: "policy" },
      { id: "forum", title: "Developer forum thread on review times", url: `${website}/community/review-times`, retrieved: today, kind: "forum" },
    ],
  };

  const script: Array<[number, GenerateEvent]> = [
    [400, { type: "resolved", slug, name, website, inLibrary: false, provider: name }],
    [200, { type: "step", id: "docs", label: "Finding the developer portal and OAuth docs", status: "running", at: at() }],
    [600, { type: "partial", guide: {}, discoveredSources: (draft.sources ?? []).map(({ url, title }) => ({
      url, title, domain: new URL(url).hostname,
    })) }],
    [1400, { type: "step", id: "docs", label: "Found the developer portal and OAuth docs", status: "ok", detail: "4 pages", tag: "sourced", at: at() }],
    [150, { type: "partial", guide: { slug, name, provider: name, website, category: "CRM", composio: { managedOAuth: false } } }],
    [150, { type: "step", id: "scopes", label: "Reading scopes, redirect rules and token lifetimes", status: "running", at: at() }],
    [1500, { type: "step", id: "scopes", label: "Extracted scopes, redirect rules and token lifetimes", status: "ok", detail: "6 scopes", tag: "sourced", at: at() }],
    [150, { type: "partial", guide: { devReady: { minutes: { min: 10, max: 20 }, label: "10 to 20 min", note: "Sandbox account, then one form for the app." } } }],
    [150, { type: "step", id: "review", label: "Looking for a review or marketplace policy", status: "running", at: at() }],
    [1400, { type: "step", id: "review", label: "Found a marketplace review policy for public apps", status: "ok", tag: "sourced", at: at() }],
    [
      150,
      {
        type: "partial",
        guide: {
          difficulty: "reviewed",
          phases: [
            { label: "Sandbox and app setup", kind: "setup", days: { min: 0, max: 1 } },
            { label: "Marketplace review", kind: "review", days: { min: 5, max: 14 } },
          ],
        },
      },
    ],
    [150, { type: "step", id: "sandbox", label: "Opening the developer sign-up in a sandbox browser", status: "running", at: at() }],
    [1300, { type: "screenshot", stepId: "sandbox", url: "/mock/developer-portal.svg", caption: "Developer portal landing page" }],
    [900, { type: "step", id: "sandbox", label: "Opened the developer sign-up in a sandbox browser", status: "ok", detail: "2 pages", tag: "tested", at: at() }],
    [
      250,
      {
        type: "step",
        id: "wall",
        label: "Stopped: a sandbox account needs email verification. Handed off to you as step 1.",
        status: "stop",
        tag: "handoff",
        at: at(),
      },
    ],
    [300, { type: "screenshot", stepId: "wall", url: "/mock/sign-up-wall.svg", caption: "Sign-up form, where the agent stopped" }],
    [300, { type: "step", id: "forum", label: "Cross-checking review time against developer forum reports", status: "running", at: at() }],
    [1700, { type: "step", id: "forum", label: "Cross-checked review time against developer forum reports", status: "ok", detail: "2 reports", tag: "inferred", at: at() }],
    [
      150,
      {
        type: "partial",
        guide: {
          production: {
            days: { min: 5, max: 14 },
            label: "1 to 2 weeks",
            gate: "Marketplace review before other accounts can install the app.",
            note: "No official review time. Range from forum reports.",
          },
          cost: { level: "free", note: "No fee to register or submit an app." },
          summary: `A ${name} dev app takes 10 to 20 minutes, and other companies can install it 1 to 2 weeks later. The gate is a marketplace review for public apps.`,
        },
      },
    ],
    [200, { type: "step", id: "write", label: "Writing steps and tagging the evidence for each claim", status: "running", at: at() }],
    [1500, { type: "partial", guide: draft }],
    [300, { type: "step", id: "write", label: "Wrote 4 steps and tagged the evidence for each claim", status: "ok", at: at() }],
    [200, { type: "step", id: "validate", label: "Checking the guide against the schema", status: "running", at: at() }],
    [700, { type: "step", id: "validate", label: "Guide passes the schema", status: "ok", at: at() }],
    [300, { type: "done", slug, url: `/g/${slug}`, seconds: 14, model: "scripted-demo" }],
  ];

  for (const [delay, event] of script) {
    await wait(delay, signal);
    yield "at" in event ? { ...event, at: at() } : event;
  }
}
