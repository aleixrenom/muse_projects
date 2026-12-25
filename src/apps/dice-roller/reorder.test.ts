import { describe, expect, it } from "vitest";
import { dragTargetIndex, moveItemToIndex, siblingShift } from "./reorder";

describe("moveItemToIndex", () => {
  it("moves an item down within the list", () => {
    expect(moveItemToIndex(["a", "b", "c", "d"], 0, 2)).toEqual(["b", "c", "a", "d"]);
  });

  it("moves an item up within the list", () => {
    expect(moveItemToIndex(["a", "b", "c", "d"], 3, 1)).toEqual(["a", "d", "b", "c"]);
  });

  it("returns the same list for a no-op or invalid origin", () => {
    const items = ["a", "b"];
    expect(moveItemToIndex(items, 1, 1)).toBe(items);
    expect(moveItemToIndex(items, 5, 0)).toBe(items);
  });

  it("clamps the target to the list bounds", () => {
    expect(moveItemToIndex(["a", "b", "c"], 0, 99)).toEqual(["b", "c", "a"]);
    expect(moveItemToIndex(["a", "b", "c"], 2, -4)).toEqual(["c", "a", "b"]);
  });
});

describe("dragTargetIndex", () => {
  it("rounds pointer travel to the nearest slot", () => {
    expect(dragTargetIndex(1, 0, 50, 5)).toBe(1);
    expect(dragTargetIndex(1, 24, 50, 5)).toBe(1);
    expect(dragTargetIndex(1, 26, 50, 5)).toBe(2);
    expect(dragTargetIndex(1, -26, 50, 5)).toBe(0);
  });

  it("clamps to the group at both ends", () => {
    expect(dragTargetIndex(0, -500, 50, 4)).toBe(0);
    expect(dragTargetIndex(3, 500, 50, 4)).toBe(3);
  });
});

describe("siblingShift", () => {
  it("shifts lines between origin and target up when dragging down", () => {
    expect(siblingShift(1, 0, 2, 50)).toBe(-50);
    expect(siblingShift(2, 0, 2, 50)).toBe(-50);
    expect(siblingShift(3, 0, 2, 50)).toBe(0);
    expect(siblingShift(0, 0, 2, 50)).toBe(0);
  });

  it("shifts lines between target and origin down when dragging up", () => {
    expect(siblingShift(1, 3, 1, 50)).toBe(50);
    expect(siblingShift(2, 3, 1, 50)).toBe(50);
    expect(siblingShift(0, 3, 1, 50)).toBe(0);
  });

  it("shifts nothing when the target is the origin", () => {
    expect(siblingShift(1, 1, 1, 50)).toBe(0);
  });
});
