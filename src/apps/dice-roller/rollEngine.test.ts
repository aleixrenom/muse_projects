import { describe, expect, it } from "vitest";
import { makeRoll } from "./model";
import {
  NO_TEMPORARY_MODIFIERS,
  formulaFor,
  rollOnce,
  type TemporaryModifiers,
} from "./rollEngine";

/** A random source that scripts exact die faces, in order. */
function scriptedRandom(faces: number[], dieFaces: number): () => number {
  let index = 0;
  return () => {
    const face = faces[index++];
    if (face === undefined) throw new Error("scripted dice exhausted");
    return (face - 0.5) / dieFaces;
  };
}

/** Temporary modifiers with only the given fields armed. */
function temp(overrides: Partial<TemporaryModifiers>): TemporaryModifiers {
  return { ...NO_TEMPORARY_MODIFIERS, ...overrides };
}

describe("total rolls", () => {
  it("adds dice and modifier", () => {
    const roll = makeRoll("Longsword attack", "total", { modifier: 7 });
    const outcome = rollOnce(roll, NO_TEMPORARY_MODIFIERS, scriptedRandom([14], 20));
    expect(outcome.display).toBe("21");
    expect(outcome.breakdown).toBe("14 +7");
    expect(outcome.tone).toBe("normal");
  });

  it("colours a natural 20 as crit and a natural 1 as fumble", () => {
    const roll = makeRoll("Attack", "total", { modifier: 7 });
    expect(rollOnce(roll, NO_TEMPORARY_MODIFIERS, scriptedRandom([20], 20)).tone).toBe("crit");
    expect(rollOnce(roll, NO_TEMPORARY_MODIFIERS, scriptedRandom([1], 20)).tone).toBe("fumble");
  });

  it("advantage rolls two d20 and keeps the highest", () => {
    const roll = makeRoll("Stealth", "total", { modifier: 5 });
    const outcome = rollOnce(
      roll,
      temp({ advantage: "advantage" }),
      scriptedRandom([6, 17], 20),
    );
    expect(outcome.display).toBe("22");
    expect(outcome.breakdown).toBe("(6) 17 +5");
  });

  it("disadvantage keeps the lowest and can fumble", () => {
    const roll = makeRoll("Stealth", "total", { modifier: 5 });
    const outcome = rollOnce(
      roll,
      temp({ advantage: "disadvantage" }),
      scriptedRandom([1, 17], 20),
    );
    expect(outcome.display).toBe("6");
    expect(outcome.tone).toBe("fumble");
  });

  it("situational modifier stacks with the configured one", () => {
    const roll = makeRoll("Attack", "total", { modifier: 7 });
    const outcome = rollOnce(
      roll,
      temp({ situational: -2 }),
      scriptedRandom([10], 20),
    );
    expect(outcome.display).toBe("15");
  });

  it("keep-highest totals only the kept dice", () => {
    const roll = makeRoll("Ability score", "total", {
      diceCount: 4,
      dieFaces: 6,
      keep: "highest",
      keepCount: 3,
    });
    const outcome = rollOnce(
      roll,
      NO_TEMPORARY_MODIFIERS,
      scriptedRandom([6, 2, 5, 4], 6),
    );
    expect(outcome.display).toBe("15");
    expect(outcome.breakdown).toBe("6 (2) 5 4");
  });
});

describe("pool rolls", () => {
  it("highest die decides: 6 success, 4-5 partial, 1-3 fail", () => {
    const roll = makeRoll("Prowl", "pool", { diceCount: 2 });
    expect(rollOnce(roll, NO_TEMPORARY_MODIFIERS, scriptedRandom([2, 6], 6)).verdict).toBe("Full success");
    expect(rollOnce(roll, NO_TEMPORARY_MODIFIERS, scriptedRandom([2, 5], 6)).verdict).toBe("Partial success");
    expect(rollOnce(roll, NO_TEMPORARY_MODIFIERS, scriptedRandom([2, 3], 6)).verdict).toBe("Failure");
  });

  it("two 6s are a critical success", () => {
    const roll = makeRoll("Sway", "pool", { diceCount: 3 });
    const outcome = rollOnce(roll, NO_TEMPORARY_MODIFIERS, scriptedRandom([6, 1, 6], 6));
    expect(outcome.verdict).toBe("Critical success");
    expect(outcome.tone).toBe("crit");
  });

  it("a zero-dice pool rolls two and keeps the lowest", () => {
    const roll = makeRoll("Desperate", "pool", { diceCount: 0 });
    const outcome = rollOnce(roll, NO_TEMPORARY_MODIFIERS, scriptedRandom([6, 3], 6));
    expect(outcome.display).toBe("3");
    expect(outcome.verdict).toBe("Failure");
  });

  it("pool delta adds dice for one roll", () => {
    const roll = makeRoll("Hunt", "pool", { diceCount: 1 });
    const outcome = rollOnce(roll, temp({ poolDelta: 1 }), scriptedRandom([2, 6], 6));
    expect(outcome.verdict).toBe("Full success");
    expect(outcome.formula).toContain("+1 die");
  });
});

describe("roll-under rolls", () => {
  it("bands: extreme is a fifth, hard is half, regular is the target", () => {
    const roll = makeRoll("Spot Hidden", "roll-under", { target: 60 });
    // Percentile dice: units die first, then tens (faces 1-10 map to 0-9).
    const extreme = rollOnce(roll, NO_TEMPORARY_MODIFIERS, scriptedRandom([3, 2], 10));
    expect(extreme.display).toBe("12");
    expect(extreme.verdict).toBe("Extreme success");
    const hard = rollOnce(roll, NO_TEMPORARY_MODIFIERS, scriptedRandom([6, 3], 10));
    expect(hard.display).toBe("25");
    expect(hard.verdict).toBe("Hard success");
    const regular = rollOnce(roll, NO_TEMPORARY_MODIFIERS, scriptedRandom([6, 5], 10));
    expect(regular.display).toBe("45");
    expect(regular.verdict).toBe("Regular success");
    const fail = rollOnce(roll, NO_TEMPORARY_MODIFIERS, scriptedRandom([6, 8], 10));
    expect(fail.verdict).toBe("Failure");
  });

  it("01 crits and 96+ fumbles when the target is under 50", () => {
    const roll = makeRoll("Dodge", "roll-under", { target: 35 });
    const crit = rollOnce(roll, NO_TEMPORARY_MODIFIERS, scriptedRandom([2, 1], 10));
    expect(crit.display).toBe("1");
    expect(crit.tone).toBe("crit");
    const fumble = rollOnce(roll, NO_TEMPORARY_MODIFIERS, scriptedRandom([8, 10], 10));
    expect(fumble.display).toBe("97");
    expect(fumble.tone).toBe("fumble");
  });

  it("00 is 100, and a bonus die keeps the lower tens", () => {
    const roll = makeRoll("Sanity", "roll-under", { target: 55 });
    const hundred = rollOnce(roll, NO_TEMPORARY_MODIFIERS, scriptedRandom([1, 1], 10));
    expect(hundred.display).toBe("100");
    const bonus = rollOnce(
      roll,
      temp({ bonusPenalty: "bonus" }),
      scriptedRandom([6, 9, 3], 10),
    );
    expect(bonus.display).toBe("25");
    expect(bonus.breakdown).toBe("85 / 25 vs 55");
  });
});

describe("formulas", () => {
  it("describes each outcome type", () => {
    expect(formulaFor(makeRoll("Attack", "total", { modifier: 7 }))).toBe("1d20+7");
    expect(formulaFor(makeRoll("Fireball", "total", { diceCount: 8, dieFaces: 6 }))).toBe("8d6");
    expect(formulaFor(makeRoll("Prowl", "pool", { diceCount: 2 }))).toBe("2d6 pool");
    expect(formulaFor(makeRoll("Spot Hidden", "roll-under", { target: 60 }))).toBe("d100 ≤ 60");
  });
});
