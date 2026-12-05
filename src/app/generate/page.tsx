import type { Metadata } from "next";
import { ResearchPage, type LookupEntry, type Replay, type SampleRun } from "@/components/generate/ResearchPage";
import { appIconPath } from "@/components/runway/icon-path";
import { verdictSentence } from "@/lib/derive";
import { buildReplay } from "@/lib/generate-replay";
import { slugify } from "@/lib/generate/input";
import type { Guide } from "@/lib/guide-schema";
import { getGuide, knownAppKeys, latestGenerated, listGuides } from "@/lib/guides";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Research an app",
  description: "Name an app that is not in the library. An agent reads its developer docs, tries the sign-up flow in a real browser, stops where a person is needed, and writes the guide.",
};

/** Offered in this order. Any that gain a guide are dropped at request time, so a chip always starts a real run. */
const SUGGESTIONS = ["Mixpanel", "Gumroad", "Pinterest", "Strava", "Eventbrite", "Wrike", "Sentry", "Contentful", "Teamwork", "Podio", "Keap", "Toggl"];

/** The saved run the empty page links to as a sample. */
const SAMPLE_SLUG = "pandadoc";

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

function hostOf(url: string): string | null {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
}

/** A live-generated guide with the browser attempt it recorded. Library guides were not made by this page. */
function generatedGuide(slug: string | undefined): Guide | null {
  if (!slug) return null;
  const entry = getGuide(slug);
  return entry?.origin === "generated" ? entry.guide : null;
}

function sampleRun(guide: Guide): SampleRun {
  const shotStep = [...guide.attempt.steps].reverse().find((step) => step.screenshot);
  const domains = [...new Set(guide.sources.map((source) => hostOf(source.url)).filter((host): host is string => Boolean(host)))];
  return {
    slug: guide.slug,
    name: guide.name,
    iconPath: appIconPath(guide),
    verdict: verdictSentence(guide),
    checked: guide.meta.lastChecked,
    sources: guide.sources.length,
    domains,
    stoppedAt: guide.attempt.performed ? (guide.attempt.stoppedAt ?? null) : null,
    shot: shotStep
      ? { src: `/api/attempts/${guide.slug}/${shotStep.screenshot}`, url: shotStep.url ?? guide.developerPortal ?? null, alt: shotStep.result }
      : null,
    steps: guide.steps.length,
  };
}

export default async function GeneratePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const initialQuery = (first(params.app) ?? first(params.q) ?? "").slice(0, 120);

  const guides = listGuides();
  const lookup: LookupEntry[] = guides.map(({ guide, origin }) => ({
    slug: guide.slug,
    name: guide.name,
    provider: guide.provider,
    website: guide.website,
    developerPortal: guide.developerPortal,
    origin,
    checked: guide.meta.lastChecked,
  }));

  const known = knownAppKeys();
  const suggestions = SUGGESTIONS.filter((name) => !known.has(slugify(name))).slice(0, 4);

  const sampleGuide = generatedGuide(SAMPLE_SLUG) ?? latestGenerated();
  const sample = sampleGuide ? sampleRun(sampleGuide) : null;

  const replayGuide = generatedGuide(first(params.replay)?.toLowerCase());
  const speed = Math.min(8, Math.max(1, Number(first(params.speed)) || 1));
  const replay: Replay | null = replayGuide ? { script: buildReplay(replayGuide), speed, iconPath: appIconPath(replayGuide) } : null;

  return (
    <ResearchPage
      initialQuery={initialQuery}
      suggestions={suggestions}
      lookup={lookup}
      sample={sample}
      replay={replay}
      mock={process.env.NEXT_PUBLIC_GENERATE_MOCK === "1"}
    />
  );
}
