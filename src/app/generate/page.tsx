import type { Metadata } from "next";
import { ResearchPage, type LookupEntry, type Replay, type SampleRun } from "@/components/generate/ResearchPage";
import { appIconPath } from "@/components/runway/icon-path";
import { buildReplay } from "@/lib/generate-replay";
import type { Guide } from "@/lib/guide-schema";
import { getGuide, listGuides } from "@/lib/guides";
import { resolveLookup } from "@/lib/lookup";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Research an app",
  description: "Name any app. An agent reads its developer docs and policies, probes its public OAuth metadata, opens its developer portal in a headless browser, stops where a person is needed, and writes the guide.",
};

/** Offered in this order. Any the library already answers are dropped at request time, so a chip always starts a real run. */
const EXAMPLES = ["cal.com", "attio.com", "mixpanel.com", "gumroad.com", "strava.com", "sentry.io", "contentful.com"];

/** The saved run the start page offers as a replay. */
const SAMPLE_SLUG = "pandadoc";

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/** A live-generated guide with the browser attempt it recorded. Library guides were not made by this page. */
function generatedGuide(slug: string | undefined): Guide | null {
  if (!slug) return null;
  const entry = getGuide(slug);
  return entry?.origin === "generated" ? entry.guide : null;
}

export default async function GeneratePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const initialQuery = (first(params.q) ?? first(params.app) ?? "").slice(0, 120);

  const lookup: LookupEntry[] = listGuides().map(({ guide, origin }) => ({
    slug: guide.slug,
    name: guide.name,
    provider: guide.provider,
    website: guide.website,
    developerPortal: guide.developerPortal,
    origin,
    checked: guide.meta.lastChecked,
  }));
  const examples = EXAMPLES.filter((name) => resolveLookup(name, lookup).kind === "none").slice(0, 3);

  const sampleGuide = generatedGuide(SAMPLE_SLUG);
  const sample: SampleRun | null = sampleGuide ? { slug: sampleGuide.slug, name: sampleGuide.name } : null;

  const replayGuide = generatedGuide(first(params.replay)?.toLowerCase());
  const speed = Math.min(8, Math.max(1, Number(first(params.speed)) || 1));
  const replay: Replay | null = replayGuide ? { script: buildReplay(replayGuide), speed, iconPath: appIconPath(replayGuide) } : null;

  return (
    <ResearchPage
      initialQuery={initialQuery}
      autoRun={first(params.run) === "1"}
      examples={examples}
      lookup={lookup}
      sample={sample}
      replay={replay}
      mock={process.env.NEXT_PUBLIC_GENERATE_MOCK === "1"}
    />
  );
}
