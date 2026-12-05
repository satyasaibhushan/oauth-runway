import type { Metadata } from "next";
import { GenerateClient } from "@/components/GenerateClient";
import { listGuides } from "@/lib/guides";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Generate a guide",
  description: "Name any app and watch the agent research its OAuth approval path, try the sign-up flow in a sandbox browser, and write a guide.",
};

/** Well-known apps to offer as examples. Any that already have a guide are dropped at request time. */
const EXAMPLES = ["Pipedrive", "Typeform", "Webflow", "Intercom", "Monday", "Miro", "Airtable", "Zendesk", "Calendly", "Basecamp", "Mixpanel", "Gumroad"];

export default async function GeneratePage({ searchParams }: { searchParams: Promise<{ app?: string | string[] }> }) {
  const { app } = await searchParams;
  const initialQuery = (Array.isArray(app) ? app[0] : app)?.slice(0, 200) ?? "";
  const known = new Set(listGuides().map(({ guide }) => guide.name.toLowerCase()));
  const suggestions = EXAMPLES.filter((name) => !known.has(name.toLowerCase())).slice(0, 4);

  return <GenerateClient initialQuery={initialQuery} suggestions={suggestions} mock={process.env.NEXT_PUBLIC_GENERATE_MOCK === "1"} />;
}
