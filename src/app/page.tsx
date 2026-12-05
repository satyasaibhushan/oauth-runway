import { Library } from "@/components/Library";
import { listSummaries, plannedApps } from "@/lib/guides";

// Generated guides appear without a rebuild, so the library is read on every request.
export const dynamic = "force-dynamic";

export default function LibraryPage() {
  return <Library guides={listSummaries()} planned={plannedApps} />;
}
