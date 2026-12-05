"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, type FormEvent } from "react";
import { DifficultyMap } from "@/components/DifficultyMap";
import { GuideCard } from "@/components/GuideCard";
import { SearchIcon } from "@/components/icons";
import { DifficultyTag } from "@/components/tags";
import { DIFFICULTIES, DIFFICULTY_META, formatDays, formatMinutes, midpoint, type GuideSummary } from "@/lib/format";
import type { Difficulty } from "@/lib/guide-schema";

type Ownership = "all" | "managed" | "byo";
type Sort = "fastest" | "az";

/** Reduces "https://www.pipedrive.com/en" to "pipedrive" so a pasted website finds the app. */
function needles(query: string): string[] {
  const text = query.trim().toLowerCase();
  if (!text) return [];
  const host = text.replace(/^https?:\/\//, "").replace(/^www\./, "").split(/[/?#]/)[0];
  const labels = host.split(".");
  return host.includes(".") && labels.length >= 2 ? [labels[labels.length - 2]] : text.split(/\s+/);
}

const matches = (guide: GuideSummary, terms: string[]) => {
  const haystack = `${guide.name} ${guide.provider} ${guide.category} ${guide.slug}`.toLowerCase();
  return terms.every((term) => haystack.includes(term));
};

const fastest = (a: GuideSummary, b: GuideSummary) =>
  (a.prodDays?.max ?? Infinity) - (b.prodDays?.max ?? Infinity) ||
  (a.prodDays?.min ?? Infinity) - (b.prodDays?.min ?? Infinity) ||
  DIFFICULTIES.indexOf(a.difficulty) - DIFFICULTIES.indexOf(b.difficulty) ||
  midpoint(a.devMinutes) - midpoint(b.devMinutes) ||
  a.name.localeCompare(b.name);

export function Library({ guides, planned }: { guides: GuideSummary[]; planned: number }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [level, setLevel] = useState<Difficulty | "all">("all");
  const [ownership, setOwnership] = useState<Ownership>("all");
  const [sort, setSort] = useState<Sort>("fastest");
  const [focused, setFocused] = useState(false);

  const terms = useMemo(() => needles(query), [query]);
  const trimmed = query.trim();

  const searched = useMemo(() => guides.filter((guide) => matches(guide, terms)), [guides, terms]);
  const owned = useMemo(
    () => searched.filter((guide) => ownership === "all" || (ownership === "managed" ? guide.managed === true : guide.managed === false)),
    [searched, ownership],
  );
  const visible = useMemo(
    () => owned.filter((guide) => level === "all" || guide.difficulty === level).sort(sort === "fastest" ? fastest : (a, b) => a.name.localeCompare(b.name)),
    [owned, level, sort],
  );
  const active = useMemo(() => new Set(visible.map((guide) => guide.slug)), [visible]);
  const suggestions = useMemo(() => [...searched].sort((a, b) => a.name.length - b.name.length).slice(0, 5), [searched]);

  const generateHref = trimmed ? `/generate?app=${encodeURIComponent(trimmed)}` : "/generate";
  const filtered = level !== "all" || ownership !== "all";

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!trimmed) return;
    router.push(suggestions.length ? `/g/${suggestions[0].slug}` : generateHref);
  };

  const reset = () => {
    setQuery("");
    setLevel("all");
    setOwnership("all");
  };

  return (
    <>
      <section className="hero on-tarmac">
        <div className="wrap pb-0 pt-10 sm:pt-16">
          <div className="grid items-end gap-x-14 gap-y-8 lg:grid-cols-[minmax(0,1fr)_320px]">
            <div>
              <h1 className="display hero-title m-0">How long until your users can connect?</h1>
              <p className="lead m-0 mt-6">
                Every OAuth provider hands you a client ID in minutes. The real wait is the review, audit or partner approval before people
                outside your team can connect. <strong>{guides.length} providers, each rated on both clocks.</strong>
              </p>
            </div>
            <dl className="m-0 grid gap-4 sm:grid-cols-2 lg:grid-cols-1">
              <div className="clock-def">
                <dt>Dev-ready, in minutes</dt>
                <dd>From nothing to a client ID that you and your test users can authorize.</dd>
              </div>
              <div className="clock-def">
                <dt>Production, in days</dt>
                <dd>Until any user outside your org can connect with no warning screen and no user cap.</dd>
              </div>
            </dl>
          </div>

          <form className="relative mt-9 flex flex-col gap-2.5 sm:flex-row" role="search" onSubmit={submit}>
            <label className="relative flex-1">
              <span className="sr-only">Search an app or paste a website</span>
              <SearchIcon className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[var(--on-tarmac-muted)]" width={18} height={18} />
              <input
                className="field !min-h-[56px] !pl-11 !text-[1.0625rem]"
                type="search"
                name="q"
                autoComplete="off"
                spellCheck={false}
                placeholder="Search an app, or paste a website to generate a new guide"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                onFocus={() => setFocused(true)}
                onBlur={() => window.setTimeout(() => setFocused(false), 150)}
              />
            </label>
            <Link href={generateHref} className="btn btn-signal !min-h-[56px] !px-6 !text-base">
              Generate guide
            </Link>

            {trimmed && focused && (
              <div className="panel absolute left-0 right-0 top-full z-20 mt-1.5 overflow-hidden text-ink shadow-[0_12px_32px_rgb(0_0_0/0.28)]">
                {suggestions.map((guide) => (
                  <Link key={guide.slug} href={`/g/${guide.slug}`} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-5 gap-y-0.5 border-b border-line px-4 py-3 no-underline hover:bg-wash sm:grid-cols-[minmax(0,1fr)_8rem_6.5rem_9rem]">
                    <span className="truncate font-semibold">{guide.name}</span>
                    <DifficultyTag level={guide.difficulty} />
                    <span className="small muted">
                      Dev <strong className="text-ink">{formatMinutes(guide.devMinutes)}</strong>
                    </span>
                    <span className="small muted text-right sm:text-left">
                      Prod <strong className="text-ink">{formatDays(guide.prodDays)}</strong>
                    </span>
                  </Link>
                ))}
                <Link href={generateHref} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 bg-wash px-4 py-3 no-underline hover:bg-soft">
                  <span>
                    {suggestions.length ? "Not the app you meant? " : `No guide for "${trimmed}" yet. `}
                    <strong>Generate a guide for {trimmed}</strong>
                  </span>
                  <span className="small muted">The agent researches it live, in about two minutes</span>
                </Link>
              </div>
            )}
          </form>

          <div className="threshold mt-10" aria-hidden />
        </div>
      </section>

      <div className="wrap pt-7">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by difficulty">
            <button type="button" className="chip" aria-pressed={level === "all"} onClick={() => setLevel("all")}>
              All <span className="count">{owned.length}</span>
            </button>
            {DIFFICULTIES.map((value) => (
              <button
                key={value}
                type="button"
                className="chip"
                aria-pressed={level === value}
                title={DIFFICULTY_META[value].meaning}
                onClick={() => setLevel(level === value ? "all" : value)}
              >
                <span className="dot" style={{ background: DIFFICULTY_META[value].color }} />
                {DIFFICULTY_META[value].label}
                <span className="count">{owned.filter((guide) => guide.difficulty === value).length}</span>
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by who supplies the OAuth app">
            <button type="button" className="chip" aria-pressed={ownership === "managed"} onClick={() => setOwnership(ownership === "managed" ? "all" : "managed")}>
              Composio-managed
            </button>
            <button type="button" className="chip" aria-pressed={ownership === "byo"} onClick={() => setOwnership(ownership === "byo" ? "all" : "byo")}>
              Bring your own app
            </button>
          </div>
        </div>

        <section className="panel mt-5 p-4 sm:p-6" aria-labelledby="map-title">
          <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-8 gap-y-1">
            <h2 id="map-title" className="h-section m-0">
              Difficulty map
            </h2>
            <p className="small muted m-0 max-w-[64ch]">
              One dot per provider. Further right means a longer wait before real users can connect. Higher means more hands-on setup.
            </p>
          </div>
          <DifficultyMap guides={guides} active={active} />
        </section>

        <div className="mt-9 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
          <div>
            <h2 className="h-section m-0">
              {visible.length} {visible.length === 1 ? "guide" : "guides"}
              {trimmed ? ` matching "${trimmed}"` : ""}
            </h2>
            <p className="small muted m-0 mt-1">
              {guides.length < planned ? `${guides.length} of ${planned} planned providers are written so far. ` : ""}
              The bar on each card shares one scale, from no wait to six months.
            </p>
          </div>
          <label className="small flex items-center gap-2">
            <span className="muted">Sort by</span>
            <select className="chip !pr-2" value={sort} onChange={(event) => setSort(event.target.value as Sort)}>
              <option value="fastest">Fastest to production</option>
              <option value="az">A to Z</option>
            </select>
          </label>
        </div>

        {visible.length > 0 ? (
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {visible.map((guide) => (
              <GuideCard key={guide.slug} guide={guide} />
            ))}
          </div>
        ) : (
          <div className="panel mt-4 p-7 sm:p-10">
            <h3 className="h-section m-0">{trimmed ? `No guide for "${trimmed}" yet` : "No guides match these filters"}</h3>
            <p className="muted m-0 mt-2 max-w-[60ch]">
              {trimmed
                ? "The agent can research this provider now: it reads the developer docs, tries the sign-up flow in a sandbox browser, and writes a guide you can share."
                : "Clear the filters to see the whole library."}
            </p>
            <div className="mt-5 flex flex-wrap gap-2">
              {trimmed && (
                <Link href={generateHref} className="btn">
                  Generate a guide for {trimmed}
                </Link>
              )}
              {(filtered || trimmed) && (
                <button type="button" className="btn btn-ghost" onClick={reset}>
                  Clear search and filters
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </>
  );
}
