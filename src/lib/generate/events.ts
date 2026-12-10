import type { Guide } from "@/lib/guide-schema";

/**
 * Live generation contract between the server pipeline and the /generate UI.
 *
 * POST /api/generate  body: { query: string, force?: boolean }  (app name or website)
 * A saved guide answers without research and without using the hourly run quota.
 * `force` researches a live-generated guide again; library guides are never regenerated.
 * Response: text/event-stream. Each SSE message is `event: <type>\ndata: <json>\n\n`
 * where <json> is the matching payload below. The stream always ends with
 * exactly one `done` or `error`.
 *
 * GET /api/attempts/<slug>/<file> serves screenshots saved to data/attempts/<slug>/.
 * Guides are saved to data/generated/<slug>.json and shown at /g/<slug>.
 */

export type StepStatus = "running" | "ok" | "stop" | "error";

export type DiscoveredSource = { url: string; domain: string; title: string };

export type GenerateEvent =
  /**
   * first event: what the pipeline resolved the query to. inLibrary: a saved guide answers it.
   * refreshable: that saved guide came from a live run, so `force` may research it again.
   */
  | { type: "resolved"; slug: string; name: string; website: string; inLibrary: boolean; provider: string; refreshable?: boolean }
  /** a trace line; the same id is re-sent as its status changes */
  | {
      type: "step";
      id: string;
      label: string;
      status: StepStatus;
      detail?: string;
      tag?: "sourced" | "tested" | "handoff" | "inferred";
      at?: string;
    }
  /** sandbox browser screenshot, url is /api/attempts/<slug>/<file> */
  | { type: "screenshot"; stepId: string; url: string; caption: string }
  /** Guide fields merge shallowly. discoveredSources replaces the run log's discovery list when present. */
  | { type: "partial"; guide: Partial<Guide>; discoveredSources?: DiscoveredSource[] }
  | { type: "done"; slug: string; url: string; seconds?: number; model: string; replay?: true }
  | { type: "error"; message: string; retryable: boolean; candidates?: string[] };

export type GenerateEventType = GenerateEvent["type"];

export function encodeEvent(event: GenerateEvent): string {
  return `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`;
}
