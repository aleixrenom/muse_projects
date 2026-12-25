import type { RollDefinition } from "./model";

/**
 * The roll engine: instant rolls with outcome interpretation for the
 * three prototype systems. Pure logic — the random source is injectable
 * so tests can script exact dice. There are deliberately no temporary
 * modifiers: a roll is exactly what its configuration says (advantage,
 * for example, is a configured 2d20 keep-highest roll).
 */

/** How a result should be coloured. Colour carries crit/fumble alone. */
export type ResultTone = "normal" | "crit" | "fumble" | "success" | "partial" | "fail";

/** The outcome of one roll, ready to render on a line and in the log. */
export interface RollOutcome {
  /** Big number shown in the result box. */
  display: string;
  /** Per-die breakdown, e.g. "14 +7" or "6 · 4 · 2". */
  breakdown: string;
  /** Outcome words for the log, e.g. "Critical success". */
  verdict: string;
  tone: ResultTone;
  /** Formula as rolled. */
  formula: string;
}

/** Rolls one die with the given faces using the random source. */
function rollDie(faces: number, random: () => number): number {
  return 1 + Math.floor(random() * faces);
}

/** Formats a signed modifier, e.g. "+7", "-2", or "" for zero. */
function signed(value: number): string {
  if (value === 0) return "";
  return value > 0 ? `+${value}` : `${value}`;
}

/** Whether a total roll is a configured advantage/disadvantage d20. */
function advantageMode(roll: RollDefinition): "advantage" | "disadvantage" | null {
  if (roll.type !== "total" || roll.diceCount !== 2 || roll.dieFaces !== 20) {
    return null;
  }
  if (roll.keep === "highest" && roll.keepCount === 1) return "advantage";
  if (roll.keep === "lowest" && roll.keepCount === 1) return "disadvantage";
  return null;
}

/** The human-readable formula for a roll. */
export function formulaFor(roll: RollDefinition): string {
  if (roll.type === "pool") {
    return roll.diceCount === 0 ? "0d6 (roll 2, keep lowest)" : `${roll.diceCount}d6 pool`;
  }
  if (roll.type === "roll-under") return `d100 ≤ ${roll.target}`;
  const advantage = advantageMode(roll);
  if (advantage) return `1d20${signed(roll.modifier)} ${advantage === "advantage" ? "adv" : "dis"}`;
  const keep =
    roll.keep === "all"
      ? ""
      : ` keep ${roll.keep === "highest" ? "highest" : "lowest"} ${roll.keepCount}`;
  return `${roll.diceCount}d${roll.dieFaces}${signed(roll.modifier)}${keep}`;
}

/** Rolls a D&D-style total: dice plus modifier, with keep rules. */
function rollTotal(roll: RollDefinition, random: () => number): RollOutcome {
  const dice = Array.from({ length: roll.diceCount }, () =>
    rollDie(roll.dieFaces, random),
  );
  const keepCount =
    roll.keep === "all" ? dice.length : Math.min(roll.keepCount, dice.length);
  const ranked = dice
    .map((value, index) => ({ value, index }))
    .sort((a, b) => (roll.keep === "lowest" ? a.value - b.value : b.value - a.value));
  const keptIndexes = new Set(ranked.slice(0, keepCount).map((d) => d.index));
  const keptSum = dice.reduce(
    (sum, value, index) => (keptIndexes.has(index) ? sum + value : sum),
    0,
  );
  const total = keptSum + roll.modifier;

  // Crit/fumble colouring reads the kept die of a d20 roll (a single
  // d20, or the kept die of a configured advantage/disadvantage roll).
  const isD20Roll =
    roll.dieFaces === 20 && (roll.diceCount === 1 || advantageMode(roll) !== null);
  const keptDie = isD20Roll ? dice[[...keptIndexes][0]] : null;
  const tone: ResultTone =
    keptDie === 20 ? "crit" : keptDie === 1 ? "fumble" : "normal";
  const breakdownParts = dice.map((value, index) =>
    keptIndexes.has(index) ? `${value}` : `(${value})`,
  );
  if (roll.modifier !== 0) breakdownParts.push(signed(roll.modifier));

  return {
    display: `${total}`,
    breakdown: breakdownParts.join(" "),
    verdict:
      tone === "crit" ? "Natural 20" : tone === "fumble" ? "Natural 1" : `Total ${total}`,
    tone,
    formula: formulaFor(roll),
  };
}

/** Rolls a Blades-style pool: d6s, highest die decides, two 6s crit. */
function rollPool(roll: RollDefinition, random: () => number): RollOutcome {
  const zeroDice = roll.diceCount === 0;
  const dice = Array.from({ length: zeroDice ? 2 : roll.diceCount }, () =>
    rollDie(6, random),
  );
  const deciding = zeroDice ? Math.min(...dice) : Math.max(...dice);
  const sixes = dice.filter((value) => value === 6).length;

  const { verdict, tone } =
    !zeroDice && sixes >= 2
      ? { verdict: "Critical success", tone: "crit" as ResultTone }
      : deciding === 6
        ? { verdict: "Full success", tone: "success" as ResultTone }
        : deciding >= 4
          ? { verdict: "Partial success", tone: "partial" as ResultTone }
          : { verdict: "Failure", tone: "fail" as ResultTone };

  return {
    display: `${deciding}`,
    breakdown: dice.join(" · ") + (zeroDice ? " (lowest)" : ""),
    verdict,
    tone,
    formula: formulaFor(roll),
  };
}

/** Rolls a Call of Cthulhu-style percentile roll-under with bands. */
function rollUnder(roll: RollDefinition, random: () => number): RollOutcome {
  const units = rollDie(10, random) - 1;
  const tens = rollDie(10, random) - 1;
  const raw = tens * 10 + units;
  const result = raw === 0 ? 100 : raw;
  const target = roll.target;
  const fumbleFrom = target < 50 ? 96 : 100;

  const { verdict, tone } =
    result === 1
      ? { verdict: "Critical success", tone: "crit" as ResultTone }
      : result >= fumbleFrom
        ? { verdict: "Fumble", tone: "fumble" as ResultTone }
        : result <= Math.floor(target / 5)
          ? { verdict: "Extreme success", tone: "success" as ResultTone }
          : result <= Math.floor(target / 2)
            ? { verdict: "Hard success", tone: "success" as ResultTone }
            : result <= target
              ? { verdict: "Regular success", tone: "success" as ResultTone }
              : { verdict: "Failure", tone: "fail" as ResultTone };

  return {
    display: `${result}`,
    breakdown: `${result} vs ${target}`,
    verdict,
    tone,
    formula: formulaFor(roll),
  };
}

/** Rolls a configured roll line exactly as configured. */
export function rollOnce(
  roll: RollDefinition,
  random: () => number = Math.random,
): RollOutcome {
  if (roll.type === "pool") return rollPool(roll, random);
  if (roll.type === "roll-under") return rollUnder(roll, random);
  return rollTotal(roll, random);
}
