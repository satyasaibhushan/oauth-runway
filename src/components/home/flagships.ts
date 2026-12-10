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

const FLAGSHIPS: Array<{ slug: string; route: string; chips: Chip[] }> = [
  { slug: "github", route: "personal-oauth", chips: [{ label: "Personal OAuth", route: "personal-oauth" }, { label: "Org owner approval", route: "org-restricted" }] },
  { slug: "linear", route: "user-actor", chips: [{ label: "Act as the user", route: "user-actor" }, { label: "actor=app", route: "app-actor" }] },
  { slug: "hubspot", route: "marketplace-listing", chips: [{ label: "Unlisted", route: "unlisted" }, { label: "Marketplace review", route: "marketplace-listing" }] },
  { slug: "slack", route: "commercial-marketplace", chips: [{ label: "Internal bot", route: "internal-bot" }, { label: "Marketplace review", route: "commercial-marketplace" }] },
  { slug: "gmail", route: "restricted-server", chips: [{ label: "Send-only", route: "send-only" }, { label: "Restricted + CASA", route: "restricted-server" }] },
  { slug: "spotify", route: "extended-quota", chips: [{ label: "Development Mode", route: "dev-mode" }, { policy: true }] },
];

export type SpectrumCard = {
  slug: string;
  name: string;
  icon: HomeApp["icon"];
  difficulty: Difficulty;
  /** The wait on the route that carries the app's gate: a range, or that none is published. */
  figure: string;
  /** False when the provider publishes no end-to-end time for that route. */
  published: boolean;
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
    const chips = flagship.chips.flatMap((chip): SpectrumCard["chips"] => {
      if ("policy" in chip) {
        const policy = guide.aiPolicy && POLICY_CHIP[guide.aiPolicy.status];
        return policy ? [{ ...policy, href: `/g/${guide.slug}` }] : [];
      }
      return has(chip.route) ? [{ label: chip.label, href: `/g/${guide.slug}?route=${chip.route}` }] : [];
    });
    return [{
      slug: guide.slug,
      name: guide.name,
      icon: app.icon,
      difficulty: active.difficulty,
      figure: waitFigure(wait),
      published: wait.kind === "same-day" || wait.kind === "bounded",
      // With no wait, the label would repeat the figure, so the gate says why there is none.
      reason: withoutPeriod(wait.kind === "same-day" ? firstSentence(active.production.gate) : active.production.label),
      chips,
      managed: app.managed === true,
    }];
  });
}
