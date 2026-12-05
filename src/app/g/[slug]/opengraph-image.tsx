import { ogCard, ogSize } from "@/components/og";
import { DIFFICULTY_META, formatDays, formatMinutes } from "@/lib/format";
import { getGuide } from "@/lib/guides";

export const alt = "OAuth path to production";
export const size = ogSize;
export const contentType = "image/png";
export const dynamic = "force-dynamic";

const ACCENT = { instant: "#36c98b", "self-serve": "#5ba6f6", reviewed: "#f2994a", audited: "#f06c68", "partner-gated": "#a68df8" } as const;

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const guide = getGuide(slug)?.guide;
  if (!guide) return ogCard({ title: "Guide not found", subtitle: "This app is not in the library yet." });

  return ogCard({
    title: guide.name,
    subtitle: `${DIFFICULTY_META[guide.difficulty].label}. ${guide.production.gate}`.slice(0, 150),
    accent: ACCENT[guide.difficulty],
    clocks: [
      { label: "Dev-ready", value: formatMinutes(guide.devReady.minutes) },
      { label: "Production", value: formatDays(guide.production.days) },
    ],
  });
}
