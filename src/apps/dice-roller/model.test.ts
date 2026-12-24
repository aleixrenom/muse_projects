import { describe, expect, it } from "vitest";
import { exampleState, parseState } from "./model";

describe("state validation", () => {
  it("accepts the seeded example state round-tripped through JSON", () => {
    const state = exampleState();
    const parsed = parseState(JSON.parse(JSON.stringify(state)));
    expect(parsed).not.toBeNull();
    expect(parsed?.categories.map((c) => c.name)).toEqual([
      "D&D",
      "Blades",
      "Call of Cthulhu",
    ]);
    expect(parsed?.settings).toEqual({
      resultSide: "right",
      density: "comfortable",
    });
  });

  it("rejects wrong versions and non-objects", () => {
    expect(parseState(null)).toBeNull();
    expect(parseState("nope")).toBeNull();
    expect(parseState({ ...exampleState(), version: 2 })).toBeNull();
  });

  it("rejects a roll with an unknown outcome type", () => {
    const state = JSON.parse(JSON.stringify(exampleState()));
    state.categories[0].groups[0].rolls[0].type = "exploding";
    expect(parseState(state)).toBeNull();
  });

  it("rejects out-of-range numbers instead of clamping silently", () => {
    const state = JSON.parse(JSON.stringify(exampleState()));
    state.categories[0].groups[0].rolls[0].diceCount = 5000;
    expect(parseState(state)).toBeNull();
  });

  it("rejects invalid settings", () => {
    const state = JSON.parse(JSON.stringify(exampleState()));
    state.settings.resultSide = "middle";
    expect(parseState(state)).toBeNull();
  });
});
