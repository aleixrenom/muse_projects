import type { SeasonId } from "./cycleModel";

/**
 * What Cycle teaches about each season.
 *
 * Written for a partner learning the map, in the spirit of the
 * infographic that inspired the app but in our own words. The tone is
 * deliberate: phases explain tendencies, they never excuse or dismiss.
 * Every "may feel" is a possibility, not a prediction about a person.
 */
export interface PhaseContent {
  /** One-line summary of the season. */
  headline: string;
  /** What the hormones are doing, in plain English. */
  hormones: string;
  /** How she may feel — possibilities, clearly hedged in the UI. */
  mayFeel: string[];
  /** The practical partner guidance for this season. */
  bestApproach: string[];
  /** The trap to avoid. */
  watchOut: string;
}

/** Teaching content for the four seasons. */
export const PHASE_CONTENT: Record<SeasonId, PhaseContent> = {
  winter: {
    headline: "Rest, recover, release.",
    hormones:
      "Estrogen and progesterone are both at their lowest. The womb lining built up last cycle is shed — that's the bleeding — and the body is running on its smallest reserves.",
    mayFeel: [
      "Tired or depleted, like a battery at 20%",
      "Cramps, backache, headache, broken sleep",
      "Quieter, more inward, less appetite for plans",
    ],
    bestApproach: [
      "Care and practical support: warmth, food, painkillers, a hot water bottle",
      "Lower expectations without making a fuss about it",
      "Give space freely — don't make her ask twice",
    ],
    watchOut:
      "Don't demand cheerfulness or read quietness as rejection. She's depleted, not distant.",
  },
  spring: {
    headline: "Coming back online.",
    hormones:
      "Estrogen climbs steadily as a follicle matures in the ovary. Energy, mood and mental clarity usually rise with it — this is the body's spring thaw.",
    mayFeel: [
      "Energy returning, optimism, clearer thinking",
      "More outward, social and open to ideas",
      "Patience and good humour come easier",
    ],
    bestApproach: [
      "Match her pace and say yes more than no",
      "Plan things, connect, have the bigger conversations now",
      "Bring up hard topics here, while there's spare capacity",
    ],
    watchOut:
      "Don't waste the whole season on logistics. This is the easiest time to actually enjoy each other.",
  },
  summer: {
    headline: "Open, playful, present.",
    hormones:
      "Estrogen peaks, triggering a surge of luteinising hormone that releases the egg — ovulation. These are the fertile days, and the body often advertises it.",
    mayFeel: [
      "Confident, attractive, more interested in sex",
      "Playful, present, socially magnetic",
      "Skin, hair and mood often at their best",
    ],
    bestApproach: [
      "Be present and lean in — don't withdraw or drift to your phone",
      "Enjoy the spark; make time for the two of you",
      "Notice her, and say so",
    ],
    watchOut:
      "Fertile doesn't mean guaranteed anything — about desire or conception. Enjoy it, never pressure it.",
  },
  autumn: {
    headline: "Turning inward. Handle with care.",
    hormones:
      "Progesterone rises after ovulation, then falls away in the final days if there's no pregnancy. That late drop is the pre-period window: the body's threat detection gets twitchy and spare capacity shrinks.",
    mayFeel: [
      "Calmer at first, then more sensitive and less tolerant",
      "Focus turns inward; small things land harder",
      "Sleep, appetite and patience all thinner than usual",
    ],
    bestApproach: [
      "Lower the load: fewer demands, more patience, practical help",
      "Validate first, problem-solve later — or not at all",
      "Stay grounded; don't argue with feelings",
    ],
    watchOut:
      "Don't take the bait or keep score. A different state doesn't mean different love.",
  },
};

/** Short hormone-rhythm caption under the chart. */
export const HORMONE_CHART_CAPTION =
  "Estrogen rises to a peak just before ovulation; progesterone only climbs afterwards, then both fall before the next period.";

/** Honest limits, shown at the foot of the app. */
export const CYCLE_CAVEATS: string[] = [
  "Every date here is an estimate. Real cycles vary — stress, illness, travel and age all move ovulation around.",
  "This is a learning map, not medical advice and not contraception. Never use it to judge fertile or safe days.",
  "Hormonal contraception largely flattens this rhythm, so the seasons may not apply.",
  "Phases explain tendencies, never a person. If she says she's fine, or not fine, believe her over the wheel.",
];
