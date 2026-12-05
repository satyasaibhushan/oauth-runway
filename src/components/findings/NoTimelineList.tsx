import Link from "next/link";
import type { AppRef } from "@/lib/findings";

export type NoTimelineGroup = { difficulty: string; gate: string; meaning: string; apps: AppRef[] };

/** The apps that publish no timeline, grouped by the gate in front of them. Every name opens its guide. */
export function NoTimelineList({ groups }: { groups: NoTimelineGroup[] }) {
  return (
    <div className="panel hairlines overflow-hidden">
      {groups.map((group) => (
        <div key={group.difficulty} className="px-4 py-3.5 sm:px-5">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4">
            <h3 className="t-row m-0">{group.gate}</h3>
            <span className="t-small muted tnum">{group.apps.length} apps</span>
          </div>
          <p className="t-small muted m-0 mt-0.5">{group.meaning}</p>
          <ul className="m-0 mt-2.5 flex list-none flex-wrap gap-x-1 gap-y-1 p-0">
            {group.apps.map((app) => (
              <li key={app.slug}>
                <Link href={`/g/${app.slug}`} className="t-small inline-flex min-h-6 items-center rounded-md border border-line px-2 py-0.5 hover:border-line-strong hover:bg-sunken">
                  {app.name}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}
