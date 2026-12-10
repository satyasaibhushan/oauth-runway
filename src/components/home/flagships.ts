import { appIconPath } from "@/components/runway/icon-path";
import { firstSentence, knownWait, resolveRoute } from "@/lib/derive";
import type { Difficulty, Guide } from "@/lib/guide-schema";
import { toHomeApp, waitFigure, type HomeApp, type Tone } from "@/lib/home";

/**
 * Server only. The six guides on the home spectrum, in order of gate
 * severity. Position on the rail is the message, so the order is fixed here
 * and is not alphabetical.
 *
 * Only the route to headline and the chip labels are written by hand. The
 * gate, the wait figure, the reason and the managed mark all come from the
 * guide, so a card can never claim more than its guide does.
 */
type Chip = { label: string; route: string } | { policy: true };

/**
 * A stage headline is the card's figure when the route publishes a stage
 * estimate but no total. `days` is the cited stage's upper bound in the guide:
 * if the guide stops citing that stage, the card falls back to the plain
 * "no published total" figure instead of repeating a stale number.
 */
type Flagship = { slug: string; route: string; chips: Chip[]; stage?: { figure: string; days: number } };

const FLAGSHIPS: Flagship[] = [
  { slug: "github", route: "personal-oauth", chips: [{ label: "Personal OAuth", route: "personal-oauth" }, { label: "Org owner approval", route: "org-restricted" }] },
  { slug: "linear", route: "user-actor", chips: [{ label: "Act as the user", route: "user-actor" }, { label: "actor=app", route: "app-actor" }] },
  {
    slug: "hubspot", route: "marketplace-listing", stage: { figure: "10 business days+", days: 14 },
    chips: [{ label: "Unlisted", route: "unlisted" }, { label: "Marketplace review", route: "marketplace-listing" }],
  },
  { slug: "slack", route: "commercial-marketplace", chips: [{ label: "Internal bot", route: "internal-bot" }, { label: "Marketplace review", route: "commercial-marketplace" }] },
  {
    slug: "gmail", route: "restricted-server", stage: { figure: "6 weeks + CASA", days: 42 },
    chips: [{ label: "Send-only", route: "send-only" }, { label: "Restricted + CASA", route: "restricted-server" }],
  },
  {
    slug: "spotify", route: "extended-quota", stage: { figure: "Partner + 6 weeks", days: 42 },
    chips: [{ label: "Development mode", route: "dev-mode" }, { policy: true }],
  },
];

export type SpectrumCard = {
  slug: string;
  name: string;
  /** The guide on the route the card was computed on, so the gate a visitor clicks is the gate they land on. */
  href: string;
  icon: HomeApp["icon"];
  difficulty: Difficulty;
  /** The wait on the route that carries the app's gate: a range, the longest cited stage, or that none is published. */
  figure: string;
  /** True when the figure is a cited number: an end-to-end time or one review stage. */
  cited: boolean;
  /** One line on what stands between the developer and outside users. */
  reason: string;
  chips: Array<{ label: string; href: string; tone?: Tone }>;
  managed: boolean;
};

const POLICY_CHIP: Partial<Record<NonNullable<Guide["aiPolicy"]>["status"], { label: string; tone: Tone }>> = {
  prohibited: { label: "AI use prohibited", tone: "wall" },
  restricted: { label: "AI use restricted", tone: "wait" },
};

const withoutPeriod = (text: string) => text.trim().replace(/\.$/, "");

/** The spectrum cards for the flagships the library has. A missing guide or route drops out instead of rendering empty. */
export function spectrumCards(guides: Guide[]): SpectrumCard[] {
  const bySlug = new Map(guides.map((guide) => [guide.slug, guide]));
  return FLAGSHIPS.flatMap((flagship) => {
    const guide = bySlug.get(flagship.slug);
    if (!guide) return [];
    const has = (route: string) => guide.routes?.some((item) => item.id === route) ?? false;
    const active = resolveRoute(guide, has(flagship.route) ? flagship.route : undefined);
    const wait = knownWait(active);
    const app = toHomeApp(guide, appIconPath(guide));
    const href = active.route ? `/g/${guide.slug}?route=${active.routeId}` : `/g/${guide.slug}`;
    const stage = wait.kind === "partly" && wait.stages?.some(({ days }) => days.max === flagship.stage?.days) ? flagship.stage : undefined;
    const chips = flagship.chips.flatMap((chip): SpectrumCard["chips"] => {
      if ("policy" in chip) {
        const policy = guide.aiPolicy && POLICY_CHIP[guide.aiPolicy.status];
        return policy ? [{ ...policy, href }] : [];
      }
      return has(chip.route) ? [{ label: chip.label, href: `/g/${guide.slug}?route=${chip.route}` }] : [];
    });
    return [{
      slug: guide.slug,
      name: guide.name,
      href,
      icon: app.icon,
      difficulty: active.difficulty,
      figure: stage?.figure ?? waitFigure(wait),
      cited: Boolean(stage) || wait.kind === "same-day" || wait.kind === "bounded",
      // With no wait, the label would repeat the figure, so the gate says why there is none.
      reason: withoutPeriod(wait.kind === "same-day" ? firstSentence(active.production.gate) : active.production.label),
      chips,
      managed: app.managed === true,
    }];
  });
}
