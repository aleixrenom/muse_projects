import { requireSupabaseClient } from "../../shared/db/supabaseClient";
import type { CategoryRow } from "../../shared/db/grocerTypes";
import { formatCents } from "./receiptDraft";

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
 * Takeout is food, but has its own display toggle (off by default):
 * while off it is excluded exactly like non-food, row shown muted.
 */

/** One receipt line flattened with its receipt and category. */
export interface SpendingLine {
  /** Receipt the line belongs to; identifies a purchase occasion. */
  receiptId: string;
  /** Receipt purchase timestamp (ISO, as stored). */
  purchasedAt: string;
  /** Canonical product id, or null for uncategorised lines. */
  productId: string | null;
  /** Canonical product name, or null for uncategorised lines. */
  productName: string | null;
  /** Name exactly as printed on the receipt. */
  rawName: string;
  /** Paid amount for the line, integer cents. */
  lineTotalCents: number;
  /** Product category slug, or null when uncategorised. */
  categoryId: string | null;
  /** Loyalty member last four, to tell who paid. */
  memberLast4: string | null;
  /** Optional human payer name, when set. */
  payerLabel: string | null;
  /** Store chain, e.g. "S-market"; null only if the data lacks it. */
  storeChain: string | null;
  /** Store location, e.g. "Kontula", when recorded. */
  storeLocation: string | null;
}

/** Month identifier "YYYY-MM" in local time. */
export type MonthKey = string;

/** Aggregated spend for one month. */
export interface MonthSpending {
  month: MonthKey;
  totalCents: number;
  /** Category slug to cents, only categories with counted spend. */
  byCategory: Map<string, number>;
  /**
   * Category slug to cents left out by a display toggle (non-food,
   * or Takeout while its toggle is off),
   * so the breakdown can mark those rows excluded (with the real
   * amount for screen readers) instead of showing a misleading 0.
   */
  excludedByCategory: Map<string, number>;
  /** Payer display label to cents. */
  byPayer: Map<string, number>;
  /**
   * Store display label ("Chain Location") to cents, grouped
   * case-insensitively so capitalisation variants merge.
   */
  byLocation: Map<string, number>;
}

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

const MONTH_SHORT_NAMES = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

/** Dashboard toggle states, persisted per browser origin. */
export interface DashboardToggles {
  includeNonFood: boolean;
  /** Takeout counted in totals; off by default (deactivated). */
  includeTakeout: boolean;
  showPayerSplit: boolean;
  showLocationSplit: boolean;
}

/** localStorage key for the dashboard toggles. */
export const DASHBOARD_TOGGLES_STORAGE_KEY = "grocer:dashboard-toggles:v1";

/** Toggle defaults: non-food counted in, both splits hidden. */
export const DEFAULT_DASHBOARD_TOGGLES: DashboardToggles = {
  includeNonFood: true,
  includeTakeout: false,
  showPayerSplit: false,
  showLocationSplit: false,
};

/**
 * Validates a stored toggle value. Anything absent or corrupt falls
 * back to the defaults, field by field, so one bad value cannot
 * break the dashboard.
 */
export function parseDashboardToggles(value: unknown): DashboardToggles {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return { ...DEFAULT_DASHBOARD_TOGGLES };
  }
  const record = value as Record<string, unknown>;
  return {
    includeNonFood:
      typeof record.includeNonFood === "boolean"
        ? record.includeNonFood
        : DEFAULT_DASHBOARD_TOGGLES.includeNonFood,
    // Absent in values stored before this toggle existed: default off.
    includeTakeout:
      typeof record.includeTakeout === "boolean"
        ? record.includeTakeout
        : DEFAULT_DASHBOARD_TOGGLES.includeTakeout,
    showPayerSplit:
      typeof record.showPayerSplit === "boolean"
        ? record.showPayerSplit
        : DEFAULT_DASHBOARD_TOGGLES.showPayerSplit,
    // Absent in values stored before this toggle existed: default off.
    showLocationSplit:
      typeof record.showLocationSplit === "boolean"
        ? record.showLocationSplit
        : DEFAULT_DASHBOARD_TOGGLES.showLocationSplit,
  };
}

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

/**
 * Display label for who paid a line: the configured name for its
 * member number when one exists (several numbers can share a name,
 * so their spend aggregates under it), else a stored payer label,
 * else "Member ••1234", else "Unknown payer".
 */
export function payerDisplayLabel(
  line: SpendingLine,
  payerNames?: ReadonlyMap<string, string>,
): string {
  if (line.memberLast4 !== null && line.memberLast4 !== "") {
    const configured = payerNames?.get(line.memberLast4);
    if (configured !== undefined && configured.trim() !== "") {
      return configured.trim();
    }
  }
  if (line.payerLabel !== null && line.payerLabel.trim() !== "") {
    return line.payerLabel.trim();
  }
  if (line.memberLast4 !== null && line.memberLast4 !== "") {
    return `Member ••${line.memberLast4}`;
  }
  return "Unknown payer";
}

/**
 * Whether a category counts toward dashboard totals under the
 * display toggles: non-food needs its toggle, and Takeout (food,
 * but deactivated by default) needs its own.
 */
export function isCategoryCounted(
  category: CategoryRow,
  includeNonFood: boolean,
  includeTakeout: boolean,
): boolean {
  if (category.id === "takeout") return includeTakeout;
  return category.is_food || includeNonFood;
}

/** Trims a store name part and collapses runs of whitespace. */
function normaliseStorePart(value: string | null): string {
  return (value ?? "").trim().replace(/\s+/g, " ");
}

/**
 * Canonical spellings for common Finnish chains, keyed by lowercase
 * name, so an all-caps receipt header ("K-MARKET") displays the way
 * the chain writes itself instead of a guessed title case.
 */
const CANONICAL_CHAIN_NAMES: Record<string, string> = {
  "s-market": "S-market",
  "k-market": "K-Market",
  "k-supermarket": "K-Supermarket",
  "k-citymarket": "K-Citymarket",
  "m-market": "M-Market",
  prisma: "Prisma",
  alepa: "Alepa",
  sale: "Sale",
  lidl: "Lidl",
  tokmanni: "Tokmanni",
  minimani: "Minimani",
  stockmann: "Stockmann",
};

/** True for a word of 2+ letters written entirely in capitals. */
function isAllCapsWord(word: string): boolean {
  const letters = word.replace(/[^\p{L}]/gu, "");
  return (
    letters.length > 1 &&
    letters === letters.toUpperCase() &&
    letters !== letters.toLowerCase()
  );
}

/** "KONTULA" -> "Kontula"; hyphenated parts are titled separately. */
function titleCaseWord(word: string): string {
  return word
    .split("-")
    .map((part) =>
      part === ""
        ? part
        : part.charAt(0).toUpperCase() + part.slice(1).toLowerCase(),
    )
    .join("-");
}

/** Title-cases all-caps words, leaving mixed-case words untouched. */
function tidyAllCapsWords(text: string): string {
  return text
    .split(" ")
    .map((word) => (isAllCapsWord(word) ? titleCaseWord(word) : word))
    .join(" ");
}

/** How many all-caps words a label has; lower reads better. */
function allCapsWordCount(label: string): number {
  return label.split(" ").filter(isAllCapsWord).length;
}

/**
 * Display label for where a line was bought: "S-market Kontula",
 * the chain alone when no location is recorded, or "Unknown store"
 * when neither is. Receipts print store names inconsistently
 * ("KONTULA" vs "Kontula"), so all-caps words are tidied and known
 * chains get their canonical spelling.
 */
export function storeDisplayLabel(line: SpendingLine): string {
  const chain = normaliseStorePart(line.storeChain);
  const location = normaliseStorePart(line.storeLocation);
  const displayChain =
    CANONICAL_CHAIN_NAMES[chain.toLowerCase()] ?? tidyAllCapsWords(chain);
  const displayLocation = tidyAllCapsWords(location);
  if (chain !== "" && location !== "") {
    return `${displayChain} ${displayLocation}`;
  }
  if (chain !== "") return displayChain;
  if (location !== "") return displayLocation;
  return "Unknown store";
}

/**
 * Grouping key for a store: chain and location compared
 * case-insensitively with whitespace collapsed, so "S-market
 * KONTULA" and "S-market Kontula" are one location.
 */
function storeGroupKey(line: SpendingLine): string {
  const chain = normaliseStorePart(line.storeChain).toLowerCase();
  const location = normaliseStorePart(line.storeLocation).toLowerCase();
  return `${chain}\u0000${location}`;
}

/**
 * The category a line belongs to. Uncategorised or unknown-category
 * lines land in Other. Whether it counts toward totals depends on
 * the non-food toggle; callers check `is_food`.
 */
function resolveCategory(
  line: SpendingLine,
  categoryById: Map<string, CategoryRow>,
): CategoryRow {
  const category =
    (line.categoryId !== null
      ? categoryById.get(line.categoryId)
      : undefined) ?? categoryById.get("other");
  return category ?? { id: "other", display_name: "Other", is_food: false, sort_order: 999 };
}

/**
 * Aggregates lines into per-month totals, category breakdowns,
 * payer splits and store totals. Non-food categories
 * (Household/Pet/Other) are left out unless `includeNonFood` is
 * set, and Takeout unless `includeTakeout` is set; payer and store
 * totals follow the same rule so every number on the dashboard
 * agrees. `payerNames` maps member last-four to configured names.
 */
export function aggregateSpending(
  lines: SpendingLine[],
  categories: CategoryRow[],
  includeNonFood: boolean,
  includeTakeout = false,
  payerNames?: ReadonlyMap<string, string>,
): Map<MonthKey, MonthSpending> {
  const categoryById = new Map(categories.map((c) => [c.id, c]));
  const months = new Map<MonthKey, MonthSpending>();
  // Store totals grouped case-insensitively per month, keeping the
  // best-looking label variant; materialised into byLocation below.
  const locationGroups = new Map<
    MonthKey,
    Map<string, { label: string; cents: number }>
  >();

  for (const line of lines) {
    const key = monthKeyOf(line.purchasedAt);
    if (key === null) continue;
    const category = resolveCategory(line, categoryById);
    const categoryId = category.id;

    let month = months.get(key);
    if (month === undefined) {
      month = {
        month: key,
        totalCents: 0,
        byCategory: new Map(),
        excludedByCategory: new Map(),
        byPayer: new Map(),
        byLocation: new Map(),
      };
      months.set(key, month);
    }
    if (!isCategoryCounted(category, includeNonFood, includeTakeout)) {
      // Not counted anywhere, but remembered so the category row can
      // say "excluded" instead of pretending nothing was spent.
      month.excludedByCategory.set(
        categoryId,
        (month.excludedByCategory.get(categoryId) ?? 0) + line.lineTotalCents,
      );
      continue;
    }
    month.totalCents += line.lineTotalCents;
    month.byCategory.set(
      categoryId,
      (month.byCategory.get(categoryId) ?? 0) + line.lineTotalCents,
    );
    const payer = payerDisplayLabel(line, payerNames);
    month.byPayer.set(
      payer,
      (month.byPayer.get(payer) ?? 0) + line.lineTotalCents,
    );
    let groups = locationGroups.get(key);
    if (groups === undefined) {
      groups = new Map();
      locationGroups.set(key, groups);
    }
    const groupKey = storeGroupKey(line);
    const label = storeDisplayLabel(line);
    const group = groups.get(groupKey);
    if (group === undefined) {
      groups.set(groupKey, { label, cents: line.lineTotalCents });
    } else {
      group.cents += line.lineTotalCents;
      // Prefer a non-all-caps variant ("Kontula" over "KONTULA").
      if (allCapsWordCount(label) < allCapsWordCount(group.label)) {
        group.label = label;
      }
    }
  }
  for (const [key, groups] of locationGroups) {
    const month = months.get(key);
    if (month === undefined) continue;
    for (const group of groups.values()) {
      month.byLocation.set(group.label, group.cents);
    }
  }
  return months;
}

/** Inspected month versus the month before it, on a fair basis. */
export interface MonthComparison {
  /** Inspected-month cents in the comparison window. */
  inspectedCents: number;
  /** Previous-month cents in the comparison window. */
  previousCents: number;
  /** What the previous figure covers, e.g. "Nov 1–14" or "October". */
  basisLabel: string;
  /** True when both sides cover the same days of the month. */
  sameDays: boolean;
}

/** Number of days in a month key's month. */
function daysInMonth(key: MonthKey): number {
  const [year, month] = key.split("-").map(Number);
  return new Date(year, month, 0).getDate();
}

/** "October", with the year added when it differs from the inspected month. */
function previousMonthName(inspected: MonthKey, previous: MonthKey): string {
  const [inspectedYear] = inspected.split("-").map(Number);
  const [previousYear, previousMonth] = previous.split("-").map(Number);
  const name = MONTH_NAMES[previousMonth - 1];
  return previousYear === inspectedYear ? name : `${name} ${previousYear}`;
}

/**
 * Compares the inspected month with the month before it. The current
 * month is partial, so it compares month-to-date against the same
 * days last month (capped at that month's last day, e.g. Mar 31
 * compares against Feb 1–28); older months compare in full. The
 * display toggles apply to both sides. The inspected total and
 * category breakdown elsewhere still show the full month's actuals.
 */
export function monthComparison(
  lines: SpendingLine[],
  categories: CategoryRow[],
  includeNonFood: boolean,
  inspectedMonth: MonthKey,
  now: Date,
  includeTakeout = false,
): MonthComparison {
  const previousMonth = addMonths(inspectedMonth, -1);
  const sameDays =
    inspectedMonth === monthKey(now.getFullYear(), now.getMonth());
  const inspectedDayLimit = sameDays ? now.getDate() : Infinity;
  const previousDayLimit = sameDays
    ? Math.min(now.getDate(), daysInMonth(previousMonth))
    : Infinity;
  const categoryById = new Map(categories.map((c) => [c.id, c]));

  let inspectedCents = 0;
  let previousCents = 0;
  for (const line of lines) {
    const date = new Date(line.purchasedAt);
    if (Number.isNaN(date.getTime())) continue;
    const key = monthKey(date.getFullYear(), date.getMonth());
    const day = date.getDate();
    const inInspected = key === inspectedMonth && day <= inspectedDayLimit;
    const inPrevious = key === previousMonth && day <= previousDayLimit;
    if (!inInspected && !inPrevious) continue;
    const category = resolveCategory(line, categoryById);
    if (!isCategoryCounted(category, includeNonFood, includeTakeout)) continue;
    if (inInspected) inspectedCents += line.lineTotalCents;
    if (inPrevious) previousCents += line.lineTotalCents;
  }

  const basisLabel = sameDays
    ? previousDayLimit > 1
      ? `${monthShortLabel(previousMonth)} 1–${previousDayLimit}`
      : `${monthShortLabel(previousMonth)} 1`
    : previousMonthName(inspectedMonth, previousMonth);
  return { inspectedCents, previousCents, basisLabel, sameDays };
}

/** "+12,40 € (+8%) vs Nov 1–14" style change text for a comparison. */
export function comparisonChangeLabel(comparison: MonthComparison): string {
  const { inspectedCents, previousCents, basisLabel } = comparison;
  if (previousCents <= 0) {
    return inspectedCents > 0
      ? `No spending in ${basisLabel}`
      : `Same as ${basisLabel}`;
  }
  const change = inspectedCents - previousCents;
  if (change === 0) return `Same as ${basisLabel}`;
  const sign = change > 0 ? "+" : "−";
  const percent = Math.abs((change / previousCents) * 100);
  return `${sign}${formatCents(Math.abs(change))} (${sign}${percent.toFixed(0)}%) vs ${basisLabel}`;
}

/** One category row of a month breakdown. */
export interface CategorySpend {
  category: CategoryRow;
  /** Counted cents, or the excluded amount when `excluded` is set. */
  cents: number;
  /** Share of the month total, 0–100; 0 for empty/excluded rows. */
  percent: number;
  /** Row left out by a display toggle: shown, but not counted. */
  excluded: boolean;
}

/**
 * Every category as a row, always — the dashboard box keeps one
 * height whichever month is inspected. Counted spend comes first,
 * biggest first; empty categories follow in canonical order; rows
 * excluded by the non-food toggle sit last, also in canonical
 * order, carrying their real amount so the UI can mark them
 * excluded rather than zero. Takeout is excluded the same way
 * while its toggle is off.
 */
export function categoryBreakdown(
  month: MonthSpending | undefined,
  categories: CategoryRow[],
  includeNonFood: boolean,
  includeTakeout = false,
): CategorySpend[] {
  const totalCents = month?.totalCents ?? 0;
  const rows = [...categories]
    .sort((a, b) => a.sort_order - b.sort_order)
    .map((category): CategorySpend => {
      const excluded = !isCategoryCounted(category, includeNonFood, includeTakeout);
      const cents = excluded
        ? (month?.excludedByCategory.get(category.id) ?? 0)
        : (month?.byCategory.get(category.id) ?? 0);
      return {
        category,
        cents,
        percent:
          !excluded && totalCents > 0 && cents > 0
            ? (cents / totalCents) * 100
            : 0,
        excluded,
      };
    });
  const spent = rows
    .filter((row) => !row.excluded && row.cents > 0)
    .sort(
      (a, b) =>
        b.cents - a.cents || a.category.sort_order - b.category.sort_order,
    );
  const empty = rows.filter((row) => !row.excluded && row.cents <= 0);
  const excluded = rows.filter((row) => row.excluded);
  return [...spent, ...empty, ...excluded];
}

/** One labelled row of a split (payer or store), biggest first. */
export interface LabelSpend {
  label: string;
  cents: number;
  /** Share of the month total, 0–100. */
  percent: number;
}

/** Sorted rows from a label-to-cents map for a month. */
function labelBreakdown(
  month: MonthSpending | undefined,
  byLabel: Map<string, number> | undefined,
): LabelSpend[] {
  if (month === undefined || month.totalCents <= 0 || byLabel === undefined) {
    return [];
  }
  return [...byLabel.entries()]
    .filter(([, cents]) => cents > 0)
    .map(([label, cents]) => ({
      label,
      cents,
      percent: (cents / month.totalCents) * 100,
    }))
    .sort((a, b) => b.cents - a.cents);
}

/** Payer rows for a month, biggest first. */
export function payerBreakdown(
  month: MonthSpending | undefined,
): LabelSpend[] {
  return labelBreakdown(month, month?.byPayer);
}

/** Store rows for a month, biggest first. */
export function locationBreakdown(
  month: MonthSpending | undefined,
): LabelSpend[] {
  return labelBreakdown(month, month?.byLocation);
}

/** One top product within a category. */
export interface TopProductItem {
  name: string;
  /** Distinct receipts the item was bought on in the month. */
  purchaseCount: number;
  /** Most recent purchase timestamp (ISO, as stored). */
  lastPurchasedAt: string;
  /**
   * Average paid per purchase occasion, integer cents: the item's
   * line totals in the month divided by its distinct-receipt
   * occasions (full-price plus discounted lines on one receipt sum
   * into that occasion), rounded to the nearest cent.
   */
  averagePriceCents: number;
}

/** Top products for one category, priciest on average first. */
export interface TopProducts {
  category: CategoryRow;
  items: TopProductItem[];
}

/**
 * Top products actually bought in a month, per category: the most
 * expensive on average — ranked by average price paid per purchase
 * occasion descending (occasions are distinct receipts — the same
 * product on two lines of one receipt, e.g. full-price plus
 * discounted, is one occasion, its lines summed), ties broken by
 * most recently purchased, then name. Categories come back in
 * canonical order, only those with items; categories excluded by
 * a display toggle (non-food, or Takeout while off) are omitted,
 * matching what the totals count. Uncategorised lines group under
 * Other by their printed
 * name.
 */
export function topProducts(
  lines: SpendingLine[],
  categories: CategoryRow[],
  includeNonFood: boolean,
  month: MonthKey,
  limit = 5,
  includeTakeout = false,
): TopProducts[] {
  const categoryById = new Map(categories.map((c) => [c.id, c]));
  interface ItemGroup {
    name: string;
    receiptIds: Set<string>;
    lastPurchasedAt: string;
    /** Sum of the item's line totals in the month, integer cents. */
    totalCents: number;
  }
  const groupsByCategory = new Map<string, Map<string, ItemGroup>>();

  for (const line of lines) {
    if (monthKeyOf(line.purchasedAt) !== month) continue;
    const category = resolveCategory(line, categoryById);
    if (!isCategoryCounted(category, includeNonFood, includeTakeout)) continue;
    const name =
      line.productName !== null && line.productName.trim() !== ""
        ? line.productName.trim()
        : line.rawName.trim();
    if (name === "") continue;
    // Canonical products group by id; uncategorised lines have no
    // product, so their printed name (case-insensitively) is the
    // identity.
    const identity =
      line.productId !== null
        ? `product:${line.productId}`
        : `raw:${name.toLowerCase()}`;
    let groups = groupsByCategory.get(category.id);
    if (groups === undefined) {
      groups = new Map();
      groupsByCategory.set(category.id, groups);
    }
    const group = groups.get(identity);
    if (group === undefined) {
      groups.set(identity, {
        name,
        receiptIds: new Set([line.receiptId]),
        lastPurchasedAt: line.purchasedAt,
        totalCents: line.lineTotalCents,
      });
    } else {
      group.receiptIds.add(line.receiptId);
      group.totalCents += line.lineTotalCents;
      if (line.purchasedAt > group.lastPurchasedAt) {
        group.lastPurchasedAt = line.purchasedAt;
      }
    }
  }

  return [...categories]
    .sort((a, b) => a.sort_order - b.sort_order)
    .flatMap((category): TopProducts[] => {
      const groups = groupsByCategory.get(category.id);
      if (groups === undefined || groups.size === 0) return [];
      const items = [...groups.values()]
        .map((group): TopProductItem => ({
          name: group.name,
          purchaseCount: group.receiptIds.size,
          lastPurchasedAt: group.lastPurchasedAt,
          averagePriceCents: Math.round(
            group.totalCents / group.receiptIds.size,
          ),
        }))
        .sort(
          (a, b) =>
            b.averagePriceCents - a.averagePriceCents ||
            b.lastPurchasedAt.localeCompare(a.lastPurchasedAt) ||
            a.name.localeCompare(b.name),
        )
        .slice(0, limit);
      return [{ category, items }];
    });
}

/** Shape of one joined receipt_items row from PostgREST. */
interface SpendingLineRow {
  receipt_id: string;
  raw_name: string;
  line_total_cents: number;
  receipts: {
    purchased_at: string;
    member_last4: string | null;
    payer_label: string | null;
    chain: string | null;
    location: string | null;
  } | null;
  products: {
    id: string;
    display_name: string;
    category_id: string | null;
  } | null;
}

const PAGE_SIZE = 1000;

/**
 * Fetches spending lines for receipts purchased at or after
 * `sinceIso`, joined with receipt date/payer/store and the product
 * (name and category, for the breakdown and top products).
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
        "receipt_id, raw_name, line_total_cents, receipts!inner(purchased_at, member_last4, payer_label, chain, location), products(id, display_name, category_id)",
      )
      .gte("receipts.purchased_at", sinceIso)
      .order("id", { ascending: true })
      .range(from, from + PAGE_SIZE - 1);
    if (error !== null) throw new Error(error.message);
    const rows = (data ?? []) as unknown as SpendingLineRow[];
    for (const row of rows) {
      if (row.receipts === null) continue;
      lines.push({
        receiptId: row.receipt_id,
        purchasedAt: row.receipts.purchased_at,
        productId: row.products?.id ?? null,
        productName: row.products?.display_name ?? null,
        rawName: row.raw_name,
        lineTotalCents: row.line_total_cents,
        categoryId: row.products?.category_id ?? null,
        memberLast4: row.receipts.member_last4,
        payerLabel: row.receipts.payer_label,
        storeChain: row.receipts.chain,
        storeLocation: row.receipts.location,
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
