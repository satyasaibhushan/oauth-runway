import { GuideTable } from "@/components/home/GuideTable";
import { HomeHero } from "@/components/home/HomeHero";
import { examplePlan, listPickerApps } from "@/components/home/picker-apps";
import { waitGroup, type PickerApp } from "@/components/home/apps";

// Generated guides appear without a rebuild, so the library is read on every request.
export const dynamic = "force-dynamic";

/** The three facts under the hero, counted from the guides on every request. */
function facts(apps: PickerApp[]) {
  const total = apps.length;
  const withinHour = apps.filter((app) => app.devMinutes.max <= 60).length;
  const waiting = apps.filter((app) => waitGroup(app.prodDays) === "wait").length;
  const unknown = apps.filter((app) => waitGroup(app.prodDays) === "unknown").length;
  const managed = apps.filter((app) => app.managed === true).length;
  return [
    { lead: "Setup is never the slow part.", text: `${withinHour} of ${total} apps give you a working test app within an hour.` },
    { lead: "The wait is.", text: `${waiting} apps make you wait days or weeks. ${unknown} publish no timeline.` },
    { lead: "You can often launch anyway.", text: `Composio runs its own OAuth app for ${managed} of these.` },
  ];
}

export default function HomePage() {
  const apps = listPickerApps();
  return (
    <div className="wrap pb-8 pt-10 sm:pt-14">
      <HomeHero apps={apps} example={examplePlan(apps)} />

      <ul className="m-0 mt-12 grid list-none gap-x-8 gap-y-4 border-y border-line p-0 py-6 md:grid-cols-3 md:divide-x md:divide-line">
        {facts(apps).map((fact, index) => (
          <li key={fact.lead} className={`measure ${index > 0 ? "md:pl-8" : ""}`}>
            <span className="font-semibold">{fact.lead}</span> <span className="muted">{fact.text}</span>
          </li>
        ))}
      </ul>

      <div className="mt-12">
        <GuideTable apps={apps} />
      </div>
    </div>
  );
}
