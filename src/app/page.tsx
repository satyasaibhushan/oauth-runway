import { Hero } from "@/components/home/Hero";
import { HomeBrowse } from "@/components/home/HomeBrowse";
import { SpectrumCards } from "@/components/home/SpectrumCards";
import { spectrumCards } from "@/components/home/flagships";
import { TRY_CANDIDATES, listHomeApps } from "@/components/home/home-data";
import { computeFindings } from "@/lib/findings";
import { listGuides } from "@/lib/guides";
import { homeStats, parseDirectoryQuery, researchSuggestions } from "@/lib/home";

// Generated guides appear without a rebuild, so the library is read on every request.
export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function HomePage({ searchParams }: Props) {
  const guides = listGuides().map((entry) => entry.guide);
  const apps = listHomeApps(guides);
  // Every figure on the page comes from the same findings the Findings page and /llms.txt read.
  const stats = homeStats(computeFindings(guides));

  return (
    <div className="wrap pb-8">
      <Hero apps={apps} tries={researchSuggestions(TRY_CANDIDATES, apps)} />
      <SpectrumCards cards={spectrumCards(guides)} />
      <HomeBrowse apps={apps} stats={stats} initial={parseDirectoryQuery(await searchParams)} />
    </div>
  );
}
