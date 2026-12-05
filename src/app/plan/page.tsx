import type { Metadata } from "next";
import { headers } from "next/headers";
import { listPickerApps } from "@/components/home/picker-apps";
import { PlanClient } from "@/components/plan/PlanClient";
import { getGuide, requestOrigin } from "@/lib/guides";
import { decodePlan, todayFrom } from "@/lib/plan-state";

// The plan lives in the URL and in the visitor's browser, so every request renders fresh.
export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

function toParams(raw: Record<string, string | string[] | undefined>): URLSearchParams {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(raw)) {
    if (typeof value === "string") params.set(key, value);
    else if (Array.isArray(value) && value[0] !== undefined) params.set(key, value[0]);
  }
  return params;
}

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const state = decodePlan(toParams(await searchParams));
  const names = state.apps.map((app) => getGuide(app.slug)?.guide.name).filter(Boolean) as string[];
  const title = names.length === 0 ? "Start a launch plan" : names.length > 4 ? `Launch plan for ${names.length} apps` : `Launch plan for ${names.join(", ")}`;
  return { title, robots: { index: false }, alternates: { canonical: "/plan" } };
}

export default async function PlanPage({ searchParams }: Props) {
  const params = toParams(await searchParams);
  const initialState = decodePlan(params);
  const initialGuides = initialState.apps.map((app) => getGuide(app.slug)?.guide).filter((guide) => guide !== undefined);
  const demoDate = params.get("demoDate");

  return (
    <div className="wrap pb-12 pt-8">
      <PlanClient
        // A navigation to a different plan link starts over from that link's state.
        key={params.toString()}
        apps={listPickerApps()}
        initialGuides={initialGuides}
        initialState={initialState}
        initialToday={todayFrom(params)}
        demoDate={demoDate && /^\d{4}-\d{2}-\d{2}$/.test(demoDate) ? demoDate : null}
        origin={requestOrigin(await headers())}
      />
    </div>
  );
}
