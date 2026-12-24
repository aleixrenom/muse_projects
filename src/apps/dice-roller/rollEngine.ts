import type { RollDefinition } from "./model";

/**
 * The roll engine: instant rolls with outcome interpretation for the
 * three prototype systems. Pure logic — the random source is injectable
 * so tests can script exact dice.
 */

/** Temporary, next-roll-only modifiers set in play mode. */
export interface TemporaryModifiers {
  /** Advantage/disadvantage/flat for single-d20 total rolls. */
  advantage: "flat" | "advantage" | "disadvantage";
  /** Situational bonus/penalty: added to totals and roll-under targets. */
  situational: number;
  /** Dice added to (or removed from) a pool roll. */
  poolDelta: number;
  /** Bonus/penalty tens die for percentile roll-under rolls. */
  bonusPenalty: "none" | "bonus" | "penalty";
}

/** The neutral temporary modifiers: nothing applied. */
export const NO_TEMPORARY_MODIFIERS: TemporaryModifiers = {
  advantage: "flat",
  situational: 0,
  poolDelta: 0,
  bonusPenalty: "none",
};

/** Whether any temporary modifier is currently armed. */
export function hasTemporaryModifiers(temp: TemporaryModifiers): boolean {
  return (
    temp.advantage !== "flat" ||
    temp.situational !== 0 ||
    temp.poolDelta !== 0 ||
    temp.bonusPenalty !== "none"
  );
}

/** How a result should be coloured. Colour carries crit/fumble alone. */
export type ResultTone = "normal" | "crit" | "fumble" | "success" | "partial" | "fail";

/** The outcome of one roll, ready to render on a line and in the log. */
export interface RollOutcome {
  /** Big number shown in the result box. */
  display: string;
  /** Per-die breakdown, e.g. "14 + 7" or "6 · 4 · 2". */
  breakdown: string;
  /** Outcome words for the log, e.g. "Critical success". */
  verdict: string;
  tone: ResultTone;
  /** Formula as rolled, including temporary modifiers. */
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

/** The human-readable formula for a roll, before temporary modifiers. */
export function formulaFor(roll: RollDefinition): string {
  if (roll.type === "pool") {
    return roll.diceCount === 0 ? "0d6 (roll 2, keep lowest)" : `${roll.diceCount}d6 pool`;
  }
  if (roll.type === "roll-under") return `d100 ≤ ${roll.target}`;
  const keep =
    roll.keep === "all"
      ? ""
      : ` keep ${roll.keep === "highest" ? "highest" : "lowest"} ${roll.keepCount}`;
  return `${roll.diceCount}d${roll.dieFaces}${signed(roll.modifier)}${keep}`;
}

/** Rolls a D&D-style total: dice plus modifier, with keep rules. */
function rollTotal(
  roll: RollDefinition,
  temp: TemporaryModifiers,
  random: () => number,
): RollOutcome {
  const isSingleD20 = roll.diceCount === 1 && roll.dieFaces === 20;
  const useAdvantage = isSingleD20 && temp.advantage !== "flat";
  const diceToRoll = useAdvantage ? 2 : roll.diceCount;
  const dice = Array.from({ length: diceToRoll }, () =>
    rollDie(roll.dieFaces, random),
  );

  const keepCount = useAdvantage
    ? 1
    : roll.keep === "all"
      ? dice.length
      : Math.min(roll.keepCount, dice.length);
  const keepMode = useAdvantage
    ? temp.advantage === "advantage"
      ? "highest"
      : "lowest"
    : roll.keep;
  const ranked = dice
    .map((value, index) => ({ value, index }))
    .sort((a, b) =>
      keepMode === "lowest" ? a.value - b.value : b.value - a.value,
    );
  const keptIndexes = new Set(ranked.slice(0, keepCount).map((d) => d.index));
  const keptSum = dice.reduce(
    (sum, value, index) => (keptIndexes.has(index) ? sum + value : sum),
    0,
  );
  const total = keptSum + roll.modifier + temp.situational;

  const keptDie = isSingleD20 ? dice[[...keptIndexes][0]] : null;
  const tone: ResultTone =
    keptDie === 20 ? "crit" : keptDie === 1 ? "fumble" : "normal";
  const breakdownParts = dice.map((value, index) =>
    keptIndexes.has(index) ? `${value}` : `(${value})`,
  );
  const modifierTotal = roll.modifier + temp.situational;
  if (modifierTotal !== 0) breakdownParts.push(signed(modifierTotal));

  return {
    display: `${total}`,
    breakdown: breakdownParts.join(" "),
    verdict:
      tone === "crit"
        ? "Natural 20"
        : tone === "fumble"
          ? "Natural 1"
          : `Total ${total}`,
    tone,
    formula:
      formulaFor(roll) +
      (useAdvantage ? ` (${temp.advantage})` : "") +
      (temp.situational !== 0 ? ` ${signed(temp.situational)} situational` : ""),
  };
}

/** Rolls a Blades-style pool: d6s, highest die decides, two 6s crit. */
function rollPool(
  roll: RollDefinition,
  temp: TemporaryModifiers,
  random: () => number,
): RollOutcome {
  const poolSize = Math.max(0, roll.diceCount + temp.poolDelta);
  const zeroDice = poolSize === 0;
  const dice = Array.from({ length: zeroDice ? 2 : poolSize }, () =>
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
    formula:
      `${poolSize}d6 pool` +
      (temp.poolDelta !== 0 ? ` (${signed(temp.poolDelta)} die)` : ""),
  };
}

/** Rolls a Call of Cthulhu-style percentile roll-under with bands. */
function rollUnder(
  roll: RollDefinition,
  temp: TemporaryModifiers,
  random: () => number,
): RollOutcome {
  const units = rollDie(10, random) - 1;
  const tensRolls =
    temp.bonusPenalty === "none"
      ? [rollDie(10, random) - 1]
      : [rollDie(10, random) - 1, rollDie(10, random) - 1];
  const values = tensRolls.map((tens) => {
    const value = tens * 10 + units;
    return value === 0 ? 100 : value;
  });
  const result =
    temp.bonusPenalty === "bonus"
      ? Math.min(...values)
      : temp.bonusPenalty === "penalty"
        ? Math.max(...values)
        : values[0];
  const target = Math.min(99, Math.max(1, roll.target + temp.situational));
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
    breakdown:
      values.length > 1
        ? `${values.join(" / ")} vs ${target}`
        : `${result} vs ${target}`,
    verdict,
    tone,
    formula:
      `d100 ≤ ${target}` +
      (temp.bonusPenalty !== "none" ? ` (${temp.bonusPenalty} die)` : "") +
      (temp.situational !== 0 ? ` (${signed(temp.situational)} target)` : ""),
  };
}

/**
 * Rolls a configured roll line with the armed temporary modifiers.
 * The caller clears the modifiers afterwards: they apply once.
 */
export function rollOnce(
  roll: RollDefinition,
  temp: TemporaryModifiers = NO_TEMPORARY_MODIFIERS,
  random: () => number = Math.random,
): RollOutcome {
  if (roll.type === "pool") return rollPool(roll, temp, random);
  if (roll.type === "roll-under") return rollUnder(roll, temp, random);
  return rollTotal(roll, temp, random);
}
