import { describe, expect, it } from "vitest";
import {
  ReceiptValidationError,
  trustedPaymentCardLast4,
  validateExtractedReceipt,
} from "./receiptExtraction";

describe("payment-card payer guard", () => {
  it("accepts a masked card pattern with no label (Lidl-style)", () => {
    expect(trustedPaymentCardLast4("1234", "xxxx xxxx xxxx 1234")).toBe("1234");
    expect(trustedPaymentCardLast4("1234", "**** **** **** 1234")).toBe("1234");
  });

  it("accepts an unambiguous payment-card label", () => {
    expect(trustedPaymentCardLast4("1234", "Card")).toBe("1234");
    expect(trustedPaymentCardLast4("1234", "Visa")).toBe("1234");
    expect(trustedPaymentCardLast4("1234", "Maksukortti")).toBe("1234");
  });

  it("rejects loyalty and membership numbers, diacritics or not", () => {
    expect(trustedPaymentCardLast4("1234", "Jäsennumero")).toBeNull();
    expect(trustedPaymentCardLast4("1234", "Jasennumero")).toBeNull();
    expect(trustedPaymentCardLast4("1234", "Plussa")).toBeNull();
    expect(trustedPaymentCardLast4("1234", "S-Etukortti")).toBeNull();
    expect(trustedPaymentCardLast4("1234", "Loyalty card")).toBeNull();
    expect(trustedPaymentCardLast4("1234", "Member number")).toBeNull();
    expect(trustedPaymentCardLast4("1234", "Bonus")).toBeNull();
  });

  it("rejects a loyalty line even when it mentions a card or is masked", () => {
    // The exact S-market trap: "Kortti: plussa-kortti" is loyalty.
    expect(trustedPaymentCardLast4("1234", "Kortti: plussa-kortti")).toBeNull();
    expect(trustedPaymentCardLast4("1234", "Plussa xxxx xxxx 1234")).toBeNull();
  });

  it("discards ambiguous evidence instead of guessing", () => {
    // A bare "Kortti" proves nothing; loyalty lines use that word too.
    expect(trustedPaymentCardLast4("1234", "Kortti")).toBeNull();
    expect(trustedPaymentCardLast4("1234", "")).toBeNull();
    expect(trustedPaymentCardLast4("1234", null)).toBeNull();
    expect(trustedPaymentCardLast4("1234", undefined)).toBeNull();
  });

  it("requires exactly four digits", () => {
    expect(trustedPaymentCardLast4("123", "Card")).toBeNull();
    expect(trustedPaymentCardLast4("12345", "Card")).toBeNull();
    expect(trustedPaymentCardLast4("12a4", "Card")).toBeNull();
    expect(trustedPaymentCardLast4(null, "Card")).toBeNull();
  });
});

/** A minimal usable model response; override what a test cares about. */
function rawReceipt(overrides: Record<string, unknown> = {}): unknown {
  return {
    chain: "S-market",
    location: "Kontula",
    purchasedAt: "2026-12-09T15:04:00",
    totalCents: 1504,
    currency: "eur",
    memberLast4: "1234",
    memberLast4Source: "Card",
    items: [
      {
        rawName: "MAITO 1L",
        productName: "Milk 1L",
        categorySlug: "dairy-and-eggs",
        quantity: 1,
        unit: "pcs",
        unitPriceCents: 129,
        lineTotalCents: 129,
        discountCents: 0,
        depositCents: 0,
        vatRate: 14,
        needsCategory: false,
        confidence: 0.95,
      },
    ],
    ...overrides,
  };
}

describe("extraction sanitising", () => {
  it("keeps a clean receipt, uppercases currency and keeps local time naive", () => {
    const receipt = validateExtractedReceipt(rawReceipt());
    expect(receipt.chain).toBe("S-market");
    expect(receipt.currency).toBe("EUR");
    // Naive local time stays naive: no UTC shift of the printed hour.
    expect(receipt.purchasedAt).toBe("2026-12-09T15:04:00");
    expect(receipt.memberLast4).toBe("1234");
    expect(receipt.items).toHaveLength(1);
    // The evidence source is checked server-side, never sent to the client.
    expect(receipt).not.toHaveProperty("memberLast4Source");
  });

  it("drops a loyalty number posing as the payer", () => {
    const receipt = validateExtractedReceipt(
      rawReceipt({ memberLast4Source: "Jäsennumero" }),
    );
    expect(receipt.memberLast4).toBeNull();
  });

  it("forces needs-category below 0.7 confidence, whatever the model claimed", () => {
    const receipt = validateExtractedReceipt(
      rawReceipt({
        items: [
          {
            rawName: "TONNIKALA MOUSSE",
            productName: "Tuna mousse",
            categorySlug: "pet",
            quantity: 1,
            unit: "pcs",
            unitPriceCents: null,
            lineTotalCents: 89,
            discountCents: 0,
            depositCents: 0,
            vatRate: 14,
            needsCategory: false,
            confidence: 0.5,
          },
        ],
      }),
    );
    expect(receipt.items[0].needsCategory).toBe(true);
    expect(receipt.items[0].confidence).toBe(0.5);
  });

  it("repairs unusable item fields instead of trusting them", () => {
    const receipt = validateExtractedReceipt(
      rawReceipt({
        items: [
          {
            rawName: "  JAUHO  ",
            productName: "",
            categorySlug: "frozen",
            quantity: -2,
            unit: "",
            unitPriceCents: -50,
            lineTotalCents: 199.6,
            discountCents: -10,
            depositCents: "x",
            vatRate: 140,
            needsCategory: false,
            confidence: 1.4,
          },
          { rawName: "", lineTotalCents: 100 },
        ],
      }),
    );
    // The nameless line is dropped; the rest is made safe.
    expect(receipt.items).toHaveLength(1);
    const item = receipt.items[0];
    expect(item.rawName).toBe("JAUHO");
    expect(item.productName).toBe("JAUHO");
    expect(item.categorySlug).toBe("other");
    expect(item.quantity).toBe(1);
    expect(item.unit).toBe("pcs");
    expect(item.unitPriceCents).toBeNull();
    expect(item.lineTotalCents).toBe(200);
    expect(item.discountCents).toBe(0);
    expect(item.depositCents).toBe(0);
    expect(item.vatRate).toBeNull();
    expect(item.confidence).toBe(1);
  });

  it("throws when there is nothing usable to review", () => {
    expect(() => validateExtractedReceipt(rawReceipt({ chain: "" }))).toThrow(
      ReceiptValidationError,
    );
    expect(() => validateExtractedReceipt(rawReceipt({ items: [] }))).toThrow(
      ReceiptValidationError,
    );
    expect(() => validateExtractedReceipt(null)).toThrow(ReceiptValidationError);
  });
});
