import { describe, expect, it } from "vitest";
import type { CategoryRow } from "../../shared/db/grocerTypes";
import {
  addMonths,
  aggregateSpending,
  categoryBreakdown,
  monthComparison,
  monthKeyOf,
  parseDashboardToggles,
  payerDisplayLabel,
  recentMonthKeys,
  storeDisplayLabel,
  topProducts,
  type SpendingLine,
} from "./spendingData";

/** No categories deactivated: everything counts. */
const ALL_ACTIVE: ReadonlySet<string> = new Set();

/** An inactive-category set, as display options would store it. */
function inactive(...ids: string[]): ReadonlySet<string> {
  return new Set(ids);
}

/** A small category set with the shapes that matter: food, Takeout, non-food. */
const CATEGORIES: CategoryRow[] = [
  { id: "produce", display_name: "Fruit & veg", is_food: true, sort_order: 10 },
  { id: "dairy-and-eggs", display_name: "Dairy, eggs & alternatives", is_food: true, sort_order: 30 },
  { id: "ready-meals", display_name: "Ready meals", is_food: true, sort_order: 80 },
  { id: "takeout", display_name: "Takeout", is_food: true, sort_order: 85 },
  { id: "household", display_name: "Household", is_food: false, sort_order: 90 },
  { id: "other", display_name: "Other", is_food: false, sort_order: 110 },
];

/** A spending line with sensible defaults; override what a test cares about. */
function line(overrides: Partial<SpendingLine> = {}): SpendingLine {
  return {
    receiptId: "receipt-1",
    purchasedAt: "2026-12-10T12:00:00",
    productId: "product-1",
    productName: "Milk",
    rawName: "MAITO",
    lineTotalCents: 100,
    categoryId: "dairy-and-eggs",
    memberLast4: "1234",
    payerLabel: null,
    storeChain: "S-market",
    storeLocation: "Kontula",
    ...overrides,
  };
}

describe("month bucketing", () => {
  it("buckets by the local calendar month, not UTC", () => {
    // Naive local timestamps, as receipts are saved: just after midnight
    // on the 1st is the new month, just before is still the old one.
    expect(monthKeyOf("2026-12-01T00:30:00")).toBe("2026-12");
    expect(monthKeyOf("2026-11-30T23:30:00")).toBe("2026-11");
  });

  it("returns null for an unparseable timestamp", () => {
    expect(monthKeyOf("not a date")).toBeNull();
  });

  it("adds months across year boundaries", () => {
    expect(addMonths("2026-12", 1)).toBe("2027-01");
    expect(addMonths("2026-01", -1)).toBe("2025-12");
    expect(addMonths("2026-12", -13)).toBe("2025-11");
  });

  it("lists recent months ending with the current one", () => {
    expect(recentMonthKeys(new Date(2026, 0, 15), 3)).toEqual([
      "2025-11",
      "2025-12",
      "2026-01",
    ]);
  });
});

describe("dashboard toggle parsing", () => {
  it("defaults fresh users to all categories active, splits hidden", () => {
    expect(parseDashboardToggles(undefined)).toEqual({
      showPayerSplit: false,
      showLocationSplit: false,
      inactiveCategoryIds: [],
    });
  });

  it("preserves explicitly saved values, including deactivated categories", () => {
    const saved = {
      showPayerSplit: true,
      showLocationSplit: true,
      inactiveCategoryIds: ["takeout", "household"],
    };
    expect(parseDashboardToggles(saved)).toEqual(saved);
  });

  it("resets pre-category-toggle values to all active, keeping the splits", () => {
    // Saved before per-category toggles: includeNonFood/includeTakeout
    // are ignored on purpose, even a saved Takeout-off.
    expect(
      parseDashboardToggles({
        includeNonFood: false,
        includeTakeout: false,
        showPayerSplit: true,
        showLocationSplit: false,
      }),
    ).toEqual({
      showPayerSplit: true,
      showLocationSplit: false,
      inactiveCategoryIds: [],
    });
  });

  it("falls back field by field when stored values are corrupt", () => {
    expect(
      parseDashboardToggles({
        inactiveCategoryIds: "takeout",
        showPayerSplit: true,
      }),
    ).toEqual({
      showPayerSplit: true,
      showLocationSplit: false,
      inactiveCategoryIds: [],
    });
    expect(
      parseDashboardToggles({
        inactiveCategoryIds: ["takeout", 42, "", "takeout", null],
      }).inactiveCategoryIds,
    ).toEqual(["takeout"]);
    expect(parseDashboardToggles("garbage").inactiveCategoryIds).toEqual([]);
  });
});

describe("spending aggregation", () => {
  const lines = [
    line({ lineTotalCents: 500 }),
    line({
      receiptId: "receipt-2",
      categoryId: "produce",
      productName: "Apples",
      lineTotalCents: 300,
      storeLocation: "KONTULA",
    }),
    line({ receiptId: "receipt-3", categoryId: "household", lineTotalCents: 200 }),
    line({ receiptId: "receipt-4", categoryId: "takeout", lineTotalCents: 1200 }),
    line({ receiptId: "receipt-5", categoryId: null, productId: null, lineTotalCents: 50 }),
    line({ receiptId: "receipt-6", purchasedAt: "2026-11-20T12:00:00", lineTotalCents: 400 }),
    line({ receiptId: "receipt-7", purchasedAt: "not a date", lineTotalCents: 999 }),
  ];

  it("totals counted lines per month and category, all active by default", () => {
    const months = aggregateSpending(lines, CATEGORIES, ALL_ACTIVE);
    const december = months.get("2026-12");
    // Dairy 500 + produce 300 + household 200 + Takeout 1200
    // + uncategorised (Other) 50.
    expect(december?.totalCents).toBe(2250);
    expect(december?.byCategory.get("dairy-and-eggs")).toBe(500);
    expect(december?.byCategory.get("other")).toBe(50);
    expect(months.get("2026-11")?.totalCents).toBe(400);
  });

  it("excludes a deactivated category, but remembers the amount", () => {
    const december = aggregateSpending(
      lines,
      CATEGORIES,
      inactive("takeout"),
    ).get("2026-12");
    expect(december?.totalCents).toBe(1050);
    expect(december?.byCategory.has("takeout")).toBe(false);
    expect(december?.excludedByCategory.get("takeout")).toBe(1200);
  });

  it("excludes an arbitrary mix, food and non-food alike", () => {
    const december = aggregateSpending(
      lines,
      CATEGORIES,
      inactive("produce", "household", "other"),
    ).get("2026-12");
    // Dairy 500 + Takeout 1200; uncategorised lands in Other, so
    // deactivating Other excludes it too.
    expect(december?.totalCents).toBe(1700);
    expect(december?.excludedByCategory.get("produce")).toBe(300);
    expect(december?.excludedByCategory.get("household")).toBe(200);
    expect(december?.excludedByCategory.get("other")).toBe(50);
    // Payer and location splits follow the same exclusion.
    expect(december?.byPayer.get("Card ••1234")).toBe(1700);
    expect(december?.byLocation.get("S-market Kontula")).toBe(1700);
  });

  it("counts nothing when every category is deactivated", () => {
    const december = aggregateSpending(
      lines,
      CATEGORIES,
      inactive(...CATEGORIES.map((category) => category.id)),
    ).get("2026-12");
    expect(december?.totalCents).toBe(0);
    expect(december?.byCategory.size).toBe(0);
    expect(december?.excludedByCategory.get("takeout")).toBe(1200);
  });

  it("merges store capitalisation variants into one location", () => {
    const december = aggregateSpending(
      lines,
      CATEGORIES,
      inactive("takeout"),
    ).get("2026-12");
    expect(december?.byLocation.get("S-market Kontula")).toBe(1050);
    expect(december?.byLocation.size).toBe(1);
  });

  it("aggregates payer spend under the configured name", () => {
    const december = aggregateSpending(
      lines,
      CATEGORIES,
      inactive("takeout"),
      new Map([["1234", "Sam"]]),
    ).get("2026-12");
    expect(december?.byPayer.get("Sam")).toBe(1050);
  });
});

describe("category breakdown rows", () => {
  it("always shows every category, spent first and excluded last", () => {
    const month = aggregateSpending(
      [
        line({ lineTotalCents: 300 }),
        line({ categoryId: "produce", lineTotalCents: 700 }),
        line({ categoryId: "takeout", lineTotalCents: 1200 }),
      ],
      CATEGORIES,
      inactive("takeout"),
    ).get("2026-12");
    const rows = categoryBreakdown(month, CATEGORIES, inactive("takeout"));

    expect(rows).toHaveLength(CATEGORIES.length);
    expect(rows[0].category.id).toBe("produce");
    expect(rows[0].percent).toBeCloseTo(70);
    expect(rows[1].category.id).toBe("dairy-and-eggs");
    const takeout = rows[rows.length - 1];
    expect(takeout.category.id).toBe("takeout");
    expect(takeout.excluded).toBe(true);
    // The excluded row carries its real amount, not a misleading zero.
    expect(takeout.cents).toBe(1200);
    expect(takeout.percent).toBe(0);
  });

  it("shows all rows muted-empty for a month with no spending", () => {
    const rows = categoryBreakdown(undefined, CATEGORIES, ALL_ACTIVE);
    expect(rows).toHaveLength(CATEGORIES.length);
    expect(rows.every((row) => row.cents === 0 && row.percent === 0)).toBe(true);
  });
});

describe("month comparison", () => {
  it("compares the current month against the same days last month", () => {
    const lines = [
      line({ purchasedAt: "2026-12-10T12:00:00", lineTotalCents: 500 }),
      line({ purchasedAt: "2026-11-10T12:00:00", lineTotalCents: 400 }),
      // After the 14th last month: outside the same-days window.
      line({ purchasedAt: "2026-11-20T12:00:00", lineTotalCents: 900 }),
    ];
    const comparison = monthComparison(
      lines,
      CATEGORIES,
      ALL_ACTIVE,
      "2026-12",
      new Date(2026, 11, 14),
    );
    expect(comparison).toEqual({
      inspectedCents: 500,
      previousCents: 400,
      basisLabel: "Nov 1–14",
      sameDays: true,
    });
  });

  it("compares older months in full, named by month", () => {
    const lines = [
      line({ purchasedAt: "2026-11-28T12:00:00", lineTotalCents: 500 }),
      line({ purchasedAt: "2026-10-28T12:00:00", lineTotalCents: 400 }),
    ];
    const comparison = monthComparison(
      lines,
      CATEGORIES,
      ALL_ACTIVE,
      "2026-11",
      new Date(2026, 11, 14),
    );
    expect(comparison.inspectedCents).toBe(500);
    expect(comparison.previousCents).toBe(400);
    expect(comparison.basisLabel).toBe("October");
    expect(comparison.sameDays).toBe(false);
  });

  it("applies deactivated categories to both sides", () => {
    const lines = [
      line({ categoryId: "takeout", purchasedAt: "2026-12-10T12:00:00", lineTotalCents: 1200 }),
      line({ categoryId: "takeout", purchasedAt: "2026-11-10T12:00:00", lineTotalCents: 1000 }),
    ];
    const now = new Date(2026, 11, 14);
    const excluded = monthComparison(lines, CATEGORIES, inactive("takeout"), "2026-12", now);
    expect(excluded.inspectedCents).toBe(0);
    expect(excluded.previousCents).toBe(0);
    const counted = monthComparison(lines, CATEGORIES, ALL_ACTIVE, "2026-12", now);
    expect(counted.inspectedCents).toBe(1200);
    expect(counted.previousCents).toBe(1000);
  });
});

describe("top products", () => {
  it("ranks by average price per purchase occasion, not per line", () => {
    const lines = [
      // Milk: two lines on one receipt (full price + discounted) is one
      // occasion of 300, plus a second occasion of 200 → average 250.
      line({ receiptId: "r1", lineTotalCents: 200 }),
      line({ receiptId: "r1", lineTotalCents: 100 }),
      line({ receiptId: "r2", purchasedAt: "2026-12-12T12:00:00", lineTotalCents: 200 }),
      // Cheese: one occasion of 400 → priciest on average.
      line({
        receiptId: "r3",
        productId: "product-2",
        productName: "Cheese",
        lineTotalCents: 400,
      }),
    ];
    const [dairy] = topProducts(lines, CATEGORIES, ALL_ACTIVE, "2026-12");
    expect(dairy.category.id).toBe("dairy-and-eggs");
    expect(dairy.items.map((item) => item.name)).toEqual(["Cheese", "Milk"]);
    expect(dairy.items[1].purchaseCount).toBe(2);
    expect(dairy.items[1].averagePriceCents).toBe(250);
  });

  it("omits deactivated categories and includes them when active", () => {
    const lines = [line({ categoryId: "takeout", productName: "Pizza", lineTotalCents: 1200 })];
    expect(topProducts(lines, CATEGORIES, inactive("takeout"), "2026-12")).toEqual([]);
    const counted = topProducts(lines, CATEGORIES, ALL_ACTIVE, "2026-12");
    expect(counted[0].category.id).toBe("takeout");
    expect(counted[0].items[0].name).toBe("Pizza");
  });
});

describe("payer and store labels", () => {
  it("prefers the configured payer name, then a stored label, then the card", () => {
    const names = new Map([["1234", "Sam"]]);
    expect(payerDisplayLabel(line(), names)).toBe("Sam");
    expect(payerDisplayLabel(line({ payerLabel: "Alex" }))).toBe("Alex");
    expect(payerDisplayLabel(line())).toBe("Card ••1234");
    expect(payerDisplayLabel(line({ memberLast4: null }))).toBe("Unknown payer");
  });

  it("tidies all-caps store names and uses canonical chain spellings", () => {
    expect(
      storeDisplayLabel(line({ storeChain: "K-MARKET", storeLocation: "KONTULA" })),
    ).toBe("K-Market Kontula");
    expect(storeDisplayLabel(line({ storeChain: null, storeLocation: null }))).toBe(
      "Unknown store",
    );
  });
});
