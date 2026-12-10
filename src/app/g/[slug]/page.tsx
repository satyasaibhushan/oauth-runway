import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { GuideWorkbench } from "@/components/guide/GuideWorkbench";
import { appIconPath } from "@/components/runway/icon-path";
import { resolveRoute, titleWait, verdictSentence } from "@/lib/derive";
import { getGuide, requestOrigin } from "@/lib/guides";
import { requestedGuideRoute } from "@/lib/plan-state";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const entry = getGuide((await params).slug);
  if (!entry) return { title: "Guide not found" };
  const { guide } = entry;
  const active = resolveRoute(guide);
  const title = `${guide.name} OAuth app: ${titleWait(active)}`;
  const description = `${verdictSentence({ ...active, name: guide.name, provider: guide.provider })} ${active.production.gate}`;
  return {
    title,
    description,
    alternates: {
      canonical: `/g/${guide.slug}`,
      types: { "application/json": `/api/guides/${guide.slug}`, "text/markdown": `/api/guides/${guide.slug}.md` },
    },
    openGraph: { title, description, type: "article", url: `/g/${guide.slug}` },
  };
}

export default async function GuidePage({ params, searchParams }: Props) {
  const entry = getGuide((await params).slug);
  if (!entry) notFound();
  const { guide, origin: dataOrigin } = entry;
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(await searchParams)) {
    if (typeof value === "string") query.append(key, value);
    else for (const item of value ?? []) query.append(key, item);
  }
  const route = requestedGuideRoute(guide, query);
  return (
    <GuideWorkbench
      key={`${guide.slug}:${route ?? ""}`}
      guide={guide}
      route={route}
      origin={requestOrigin(await headers())}
      icon={appIconPath(guide)}
      fixture={dataOrigin === "fixture"}
    />
  );
}
