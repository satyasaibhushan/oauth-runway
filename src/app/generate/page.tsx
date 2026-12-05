import type { Metadata } from "next";
import { GenerateClient } from "@/components/GenerateClient";
import { slugify } from "@/lib/generate/input";
import { knownAppKeys, latestGenerated } from "@/lib/guides";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Generate a guide",
  description: "Name any app and watch the agent research its OAuth approval path, try the sign-up flow in a sandbox browser, and write a guide.",
};

/**
 * Well-known apps to offer as examples. Any with a guide in the library or
 * from a live run are dropped at request time, so a chip always starts a real run.
 */
const EXAMPLES = [
  "Monday", "Mixpanel", "Gumroad", "Pinterest", "Strava", "Eventbrite", "Wrike", "Sentry",
  "Contentful", "PandaDoc", "ActiveCampaign", "Teamwork", "Podio", "Keap", "Fitbit", "Toggl",
];

export default async function GeneratePage({ searchParams }: { searchParams: Promise<{ app?: string | string[] }> }) {
  const { app } = await searchParams;
  const initialQuery = (Array.isArray(app) ? app[0] : app)?.slice(0, 200) ?? "";
  const known = knownAppKeys();
  const suggestions = EXAMPLES.filter((name) => !known.has(slugify(name))).slice(0, 4);
  const latest = latestGenerated();
  const example = latest && { slug: latest.slug, name: latest.name };

  return <GenerateClient initialQuery={initialQuery} suggestions={suggestions} example={example} mock={process.env.NEXT_PUBLIC_GENERATE_MOCK === "1"} />;
}
