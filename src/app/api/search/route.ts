import { listHomeApps } from "@/components/home/home-data";
import { listGuides } from "@/lib/guides";

export const dynamic = "force-dynamic";

/**
 * The rows the header search needs, loaded when it first opens so no page
 * carries the whole library in its HTML. Generated guides appear without a
 * rebuild, so this is read on every request.
 */
export function GET() {
  const apps = listHomeApps(listGuides().map((entry) => entry.guide));
  return Response.json({ apps }, { headers: { "Cache-Control": "no-store" } });
}
