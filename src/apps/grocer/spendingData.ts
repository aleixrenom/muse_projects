import { requireSupabaseClient } from "../../shared/db/supabaseClient";
import type { CategoryRow } from "../../shared/db/grocerTypes";

/**
 * Spending aggregation for the Grocer dashboard (phase 2 graphs).
 *
 * Money rule: a line contributes its `line_total_cents` — what was
 * actually paid for the line, after discount and including any bottle
 * deposit. Discount and deposit are stored separately for price
 * history, but the paid total already accounts for both, and line
 * totals sum to the receipt total, so dashboard totals reconcile
 * with receipts. Lines without a product/category count as "Other"
 * (a non-food bucket, so the non-food toggle hides them too).
 */

/** One receipt line flattened with its receipt and category. */
export interface SpendingLine {
  /** Receipt purchase timestamp (ISO, as stored). */
  purchasedAt: string;
  /** Paid amount for the line, integer cents. */
  lineTotalCents: number;
  /** Product category slug, or null when uncategorised. */
  categoryId: string | null;
  /** Loyalty member last four, to tell who paid. */
  memberLast4: string | null;
  /** Optional human payer name, when set. */
  payerLabel: string | null;
}

/** Month identifier "YYYY-MM" in local time. */
export type MonthKey = string;

/** Aggregated spend for one month. */
export interface MonthSpending {
  month: MonthKey;
  totalCents: number;
  /** Category slug to cents, only categories with spend. */
  byCategory: Map<string, number>;
  /** Payer display label to cents. */
  byPayer: Map<string, number>;
}

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

const MONTH_SHORT_NAMES = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

/**
 * Local month key for a timestamp. Receipts are saved from a local
 * date-time, so bucketing by the browser's local calendar recovers
 * the month the purchase was made in (no UTC month-boundary shift).
 */
export function monthKeyOf(isoTimestamp: string): MonthKey | null {
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) return null;
  return monthKey(date.getFullYear(), date.getMonth());
}

/** Month key from a year and zero-based month index. */
export function monthKey(year: number, monthIndex: number): MonthKey {
  return `${year}-${String(monthIndex + 1).padStart(2, "0")}`;
}

/** The month key `offset` months from `key` (negative = earlier). */
export function addMonths(key: MonthKey, offset: number): MonthKey {
  const [year, month] = key.split("-").map(Number);
  const total = year * 12 + (month - 1) + offset;
  return monthKey(Math.floor(total / 12), total % 12);
}

/** The last `count` month keys ending with the current month. */
export function recentMonthKeys(now: Date, count: number): MonthKey[] {
  const current = monthKey(now.getFullYear(), now.getMonth());
  return Array.from({ length: count }, (_, index) =>
    addMonths(current, index - (count - 1)),
  );
}

/** "December 2026" for a month key. */
export function monthLabel(key: MonthKey): string {
  const [year, month] = key.split("-").map(Number);
  return `${MONTH_NAMES[month - 1]} ${year}`;
}

/** "Dec" for a month key (chart axis). */
export function monthShortLabel(key: MonthKey): string {
  const month = Number(key.split("-")[1]);
  return MONTH_SHORT_NAMES[month - 1];
}

/** Display label for who paid a line. */
export function payerDisplayLabel(line: SpendingLine): string {
  if (line.payerLabel !== null && line.payerLabel.trim() !== "") {
    return line.payerLabel.trim();
  }
  if (line.memberLast4 !== null && line.memberLast4 !== "") {
    return `Member ••${line.memberLast4}`;
  }
  return "Unknown payer";
}

/**
 * Aggregates lines into per-month totals, category breakdowns and
 * payer splits. Non-food categories (Household/Pet/Other) are left
 * out unless `includeNonFood` is set; payer totals follow the same
 * rule so every number on the dashboard agrees.
 */
export function aggregateSpending(
  lines: SpendingLine[],
  categories: CategoryRow[],
  includeNonFood: boolean,
): Map<MonthKey, MonthSpending> {
  const categoryById = new Map(categories.map((c) => [c.id, c]));
  const months = new Map<MonthKey, MonthSpending>();

  for (const line of lines) {
    const key = monthKeyOf(line.purchasedAt);
    if (key === null) continue;
    // Uncategorised or unknown-category lines land in Other.
    const category =
      (line.categoryId !== null
        ? categoryById.get(line.categoryId)
        : undefined) ?? categoryById.get("other");
    const categoryId = category?.id ?? "other";
    const isFood = category?.is_food ?? false;
    if (!isFood && !includeNonFood) continue;

    let month = months.get(key);
    if (month === undefined) {
      month = {
        month: key,
        totalCents: 0,
        byCategory: new Map(),
        byPayer: new Map(),
      };
      months.set(key, month);
    }
    month.totalCents += line.lineTotalCents;
    month.byCategory.set(
      categoryId,
      (month.byCategory.get(categoryId) ?? 0) + line.lineTotalCents,
    );
    const payer = payerDisplayLabel(line);
    month.byPayer.set(
      payer,
      (month.byPayer.get(payer) ?? 0) + line.lineTotalCents,
    );
  }
  return months;
}

/** One category row of a month breakdown, biggest first. */
export interface CategorySpend {
  category: CategoryRow;
  cents: number;
  /** Share of the month total, 0–100. */
  percent: number;
}

/** Sorted category rows for a month (empty when nothing was spent). */
export function categoryBreakdown(
  month: MonthSpending | undefined,
  categories: CategoryRow[],
): CategorySpend[] {
  if (month === undefined || month.totalCents <= 0) return [];
  const categoryById = new Map(categories.map((c) => [c.id, c]));
  return [...month.byCategory.entries()]
    .filter(([, cents]) => cents > 0)
    .map(([categoryId, cents]) => ({
      category: categoryById.get(categoryId) ?? {
        id: categoryId,
        display_name: "Other",
        is_food: false,
        sort_order: 999,
      },
      cents,
      percent: (cents / month.totalCents) * 100,
    }))
    .sort((a, b) => b.cents - a.cents);
}

/** Payer rows for a month, biggest first. */
export function payerBreakdown(
  month: MonthSpending | undefined,
): Array<{ label: string; cents: number; percent: number }> {
  if (month === undefined || month.totalCents <= 0) return [];
  return [...month.byPayer.entries()]
    .filter(([, cents]) => cents > 0)
    .map(([label, cents]) => ({
      label,
      cents,
      percent: (cents / month.totalCents) * 100,
    }))
    .sort((a, b) => b.cents - a.cents);
}

/** Shape of one joined receipt_items row from PostgREST. */
interface SpendingLineRow {
  line_total_cents: number;
  receipts: {
    purchased_at: string;
    member_last4: string | null;
    payer_label: string | null;
  } | null;
  products: { category_id: string | null } | null;
}

const PAGE_SIZE = 1000;

/**
 * Fetches spending lines for receipts purchased at or after
 * `sinceIso`, joined with receipt date/payer and product category.
 * Pages through PostgREST's row cap instead of silently truncating.
 */
export async function fetchSpendingLines(
  sinceIso: string,
): Promise<SpendingLine[]> {
  const supabase = requireSupabaseClient();
  const lines: SpendingLine[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await supabase
      .from("receipt_items")
      .select(
        "line_total_cents, receipts!inner(purchased_at, member_last4, payer_label), products(category_id)",
      )
      .gte("receipts.purchased_at", sinceIso)
      .order("id", { ascending: true })
      .range(from, from + PAGE_SIZE - 1);
    if (error !== null) throw new Error(error.message);
    const rows = (data ?? []) as unknown as SpendingLineRow[];
    for (const row of rows) {
      if (row.receipts === null) continue;
      lines.push({
        purchasedAt: row.receipts.purchased_at,
        lineTotalCents: row.line_total_cents,
        categoryId: row.products?.category_id ?? null,
        memberLast4: row.receipts.member_last4,
        payerLabel: row.receipts.payer_label,
      });
    }
    if (rows.length < PAGE_SIZE) return lines;
  }
}

/**
 * ISO start of the fetch window: the first day of the month before
 * the oldest chart month, so the oldest month still has a previous
 * month to compare against.
 */
export function spendingWindowStart(now: Date, chartMonths: number): string {
  const start = new Date(
    now.getFullYear(),
    now.getMonth() - chartMonths,
    1,
  );
  return start.toISOString();
}
