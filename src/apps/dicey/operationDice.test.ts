import { describe, expect, it } from "vitest";
import {
  isLegalOperation,
  maxAnswerDigitsFor,
  rollOperation,
  timerSecondsFor,
  type DieFaces,
} from "./operationDice";

/** A random source returning the given values in order, then repeating the last. */
function sequenceRandom(values: number[]): () => number {
  let index = 0;
  return () => values[Math.min(index++, values.length - 1)];
}

describe("legal operations", () => {
  it("accepts 2–5 known dice", () => {
    expect(isLegalOperation([20, 10])).toBe(true);
    expect(isLegalOperation([4, 6, 8, 10, 12])).toBe(true);
  });

  it("rejects too few, too many, or unknown dice", () => {
    expect(isLegalOperation([20])).toBe(false);
    expect(isLegalOperation([4, 6, 8, 10, 12, 20])).toBe(false);
    expect(isLegalOperation([7, 10] as DieFaces[])).toBe(false);
  });
});

describe("timer and answer size", () => {
  it("allows one second more than the number of dice", () => {
    expect(timerSecondsFor([20, 10])).toBe(3);
    expect(timerSecondsFor([4, 6, 8, 10, 12])).toBe(6);
  });

  it("sizes the answer field for the largest possible total", () => {
    expect(maxAnswerDigitsFor([20, 10])).toBe(2);
    expect(maxAnswerDigitsFor([20, 20, 20, 20, 20])).toBe(3);
    expect(maxAnswerDigitsFor([4, 4])).toBe(1);
  });
});

describe("rolling", () => {
  it("rolls each die within its faces", () => {
    expect(rollOperation([20, 10], null, () => 0)).toEqual([1, 1]);
    expect(rollOperation([20, 10], null, () => 0.999)).toEqual([20, 10]);
    expect(rollOperation([6], null, () => 0.5)).toEqual([4]);
  });

  it("sums to a total the answer field can hold", () => {
    const rolls = rollOperation([20, 20, 20, 20, 20], null, () => 0.999);
    const total = rolls.reduce((sum, roll) => sum + roll, 0);
    expect(total).toBe(100);
    expect(String(total)).toHaveLength(maxAnswerDigitsFor([20, 20, 20, 20, 20]));
  });

  it("re-rolls an exact repeat of the previous operation", () => {
    // First attempt repeats [1, 1]; the re-roll lands on [11, 6].
    const random = sequenceRandom([0, 0, 0.5, 0.5]);
    expect(rollOperation([20, 10], [1, 1], random)).toEqual([11, 6]);
  });

  it("gives up re-rolling after bounded attempts instead of looping forever", () => {
    // A stuck random source can only ever repeat; the cap ends the loop.
    expect(rollOperation([20, 10], [1, 1], () => 0)).toEqual([1, 1]);
  });
});
