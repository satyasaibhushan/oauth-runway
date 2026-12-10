"use client";

import { useEffect, useState } from "react";
import { CommandSearch } from "@/components/ui/CommandSearch";
import type { HomeApp } from "@/lib/home";

/** The headline, one search over the whole library, and suggestions that show what live research does. */
export function Hero({ apps, tries }: { apps: HomeApp[]; tries: string[] }) {
  const [fill, setFill] = useState<{ value: string } | null>(null);

  // The intro plays on the first home view of a session. Clearing the mark keeps it from replaying on a return visit.
  useEffect(() => {
    const timer = window.setTimeout(() => delete document.documentElement.dataset.intro, 1500);
    return () => window.clearTimeout(timer);
  }, []);

  return (
    <section className="pt-10 md:pt-[72px]">
      <h1 className="t-display m-0 max-w-[16ch]">How long until your users can connect?</h1>
      <p className="m-0 mt-4 max-w-[56ch] text-[17px] leading-[26px] text-muted">
        Look up an app to see its OAuth gate, the wait and the cost. Then generate the files its review asks for.
      </p>
      <div className="mt-8">
        <CommandSearch apps={apps} autoFocus fill={fill} />
      </div>
      {tries.length > 0 && (
        <p className="t-small m-0 mt-3 flex flex-wrap items-center gap-x-2 gap-y-1.5 text-muted">
          <span>Try</span>
          {tries.map((value) => (
            <button key={value} type="button" className="tag tag-plain" onClick={() => setFill({ value })}>
              {value}
            </button>
          ))}
        </p>
      )}
    </section>
  );
}
