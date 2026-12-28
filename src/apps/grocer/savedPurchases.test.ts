import { describe, expect, it } from "vitest";
import { isManualPurchase, isPdfPurchase } from "./savedPurchases";

describe("kept-file kind", () => {
  it("no kept file means manual entry", () => {
    expect(isManualPurchase({ photoPath: null })).toBe(true);
    expect(isManualPurchase({ photoPath: "owner/id.jpg" })).toBe(false);
    expect(isManualPurchase({ photoPath: "owner/id.pdf" })).toBe(false);
  });

  it("a .pdf kept file is a PDF purchase, not a photo", () => {
    expect(isPdfPurchase({ photoPath: "owner/id.pdf" })).toBe(true);
    expect(isPdfPurchase({ photoPath: "owner/id.PDF" })).toBe(true);
    expect(isPdfPurchase({ photoPath: "owner/id.jpg" })).toBe(false);
    expect(isPdfPurchase({ photoPath: null })).toBe(false);
  });
});
