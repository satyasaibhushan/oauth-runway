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
  const waiting = apps.filter((app) => waitGroup(app) === "wait").length;
  const unknown = apps.filter((app) => waitGroup(app) === "unknown").length;
  const managed = apps.filter((app) => app.managed === true).length;
  return [
    { lead: "Setup is rarely the slow part.", text: `${withinHour} of ${total} apps estimate an hour or less to a working test app.` },
    { lead: "The wait is.", text: `${waiting} apps make you wait days or weeks. ${unknown} publish no timeline at all.` },
    { lead: "You can often launch anyway.", text: `Composio runs its own OAuth app for ${managed} of these.` },
  ];
}

export default function HomePage() {
  const apps = listPickerApps();
  return (
    <div className="wrap pb-8 pt-10 sm:pt-14">
      <HomeHero apps={apps} example={examplePlan(apps)} />

      <ul className="m-0 mt-12 grid list-none gap-y-4 border-y border-line p-0 py-6 md:grid-cols-3 md:gap-x-12">
        {facts(apps).map((fact, index) => (
          <li key={fact.lead} className={`min-w-0 ${index > 0 ? "md:border-l md:border-line md:pl-6" : ""}`}>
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
