/**
 * Server-only data access and aggregation for the Grocer chatbot.
 *
 * Everything runs as the signed-in user: PostgREST is queried with
 * the caller's own JWT, so row-level security scopes every row to
 * them and no service-role key exists anywhere. Tools return small
 * aggregates in euros (never raw row dumps), so the model composes
 * answers from real numbers without the database entering the prompt.
 *
 * Money rule matches the dashboard: a line contributes its
 * `line_total_cents` — what was actually paid, after discount and
 * including deposit. Uncategorised lines count as Other. Store
 * grouping is case-insensitive, like the dashboard's.
 *
 * Dates bucket by the Europe/Helsinki calendar, matching how the
 * dashboard buckets by the browser's local calendar for this user.
 */

const TIME_ZONE = "Europe/Helsinki";

/** Most receipt lines one chat question will aggregate over. */
const MAX_LINES = 5000;
const PAGE_SIZE = 1000;

/** One receipt line flattened with its receipt and product. */
export interface ChatSpendingLine {
  receiptId: string;
  purchasedAt: string;
  productId: string | null;
  productName: string | null;
  rawName: string;
  quantity: number;
  unit: string;
  unitPriceCents: number | null;
  lineTotalCents: number;
  categoryId: string | null;
  memberLast4: string | null;
  payerLabel: string | null;
  storeChain: string | null;
  storeLocation: string | null;
}

/** A category, for names and the food/non-food split. */
export interface ChatCategory {
  id: string;
  displayName: string;
  isFood: boolean;
  sortOrder: number;
}

/** One receipt header, for the recent-receipts tool. */
export interface ChatReceipt {
  purchasedAt: string;
  chain: string;
  location: string | null;
  totalCents: number;
  memberLast4: string | null;
  payerLabel: string | null;
}

/** Everything the chat tools aggregate over, fetched once per question. */
export interface GrocerChatData {
  lines: ChatSpendingLine[];
  categories: ChatCategory[];
  receipts: ChatReceipt[];
  /** Member last-four to configured who-paid name (migration 0006). */
  payerNames: Map<string, string>;
  /** True when older lines exist beyond {@link MAX_LINES}. */
  linesTruncated: boolean;
}

/** The user's context note, or its absence before migration 0004. */
export interface GrocerContextNote {
  context: string;
  /** False when the table does not exist yet (migration not run). */
  available: boolean;
}

/**
 * Fallback categories mirroring the seed after migration 0005, used
 * only if the categories table cannot be read.
 */
const FALLBACK_CATEGORIES: ChatCategory[] = [
  { id: "produce", displayName: "Fruit & veg", isFood: true, sortOrder: 10 },
  { id: "meat-and-fish", displayName: "Meat & fish", isFood: true, sortOrder: 20 },
  { id: "dairy-and-eggs", displayName: "Dairy, eggs & alternatives", isFood: true, sortOrder: 30 },
  { id: "bakery", displayName: "Bakery", isFood: true, sortOrder: 40 },
  { id: "pantry", displayName: "Dry goods & cooking basics", isFood: true, sortOrder: 50 },
  { id: "drinks", displayName: "Drinks", isFood: true, sortOrder: 60 },
  { id: "snacks-and-sweets", displayName: "Sweets & snacks", isFood: true, sortOrder: 70 },
  { id: "ready-meals", displayName: "Ready meals", isFood: true, sortOrder: 80 },
  { id: "takeout", displayName: "Takeout", isFood: true, sortOrder: 85 },
  { id: "household", displayName: "Household", isFood: false, sortOrder: 90 },
  { id: "pet", displayName: "Pet", isFood: false, sortOrder: 100 },
  { id: "other", displayName: "Other", isFood: false, sortOrder: 110 },
];

interface SupabaseRestConfig {
  baseUrl: string;
  anonKey: string;
  accessToken: string;
}

function readRestConfig(accessToken: string): SupabaseRestConfig {
  const baseUrl = process.env.SUPABASE_URL?.replace(/\/$/, "");
  const anonKey = process.env.SUPABASE_ANON_KEY;
  if (!baseUrl || !anonKey) {
    throw new Error("Server is not configured: Supabase env is missing.");
  }
  return { baseUrl, anonKey, accessToken };
}

/** One PostgREST GET as the user; returns status plus parsed JSON. */
async function restGet(
  config: SupabaseRestConfig,
  path: string,
): Promise<{ status: number; body: unknown }> {
  const response = await fetch(`${config.baseUrl}/rest/v1/${path}`, {
    headers: {
      apikey: config.anonKey,
      Authorization: `Bearer ${config.accessToken}`,
      Accept: "application/json",
    },
  });
  const body: unknown = await response.json().catch(() => null);
  return { status: response.status, body };
}

/** Shape of one joined receipt_items row from PostgREST. */
interface SpendingLineRow {
  receipt_id: string;
  raw_name: string;
  quantity: number;
  unit: string;
  unit_price_cents: number | null;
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

/**
 * Fetches the data the tools aggregate over: receipt lines (newest
 * first, capped), categories, and recent receipt headers. A failure
 * to read lines is fatal to the question; categories fall back to
 * the seed list and receipts to an empty list.
 */
export async function fetchGrocerChatData(
  accessToken: string,
): Promise<GrocerChatData> {
  const config = readRestConfig(accessToken);
  const select =
    "receipt_id,raw_name,quantity,unit,unit_price_cents,line_total_cents," +
    "receipts!inner(purchased_at,member_last4,payer_label,chain,location)," +
    "products(id,display_name,category_id)";

  const lines: ChatSpendingLine[] = [];
  let linesTruncated = false;
  for (let offset = 0; offset < MAX_LINES; offset += PAGE_SIZE) {
    const { status, body } = await restGet(
      config,
      `receipt_items?select=${encodeURIComponent(select)}` +
        `&order=created_at.desc&limit=${PAGE_SIZE}&offset=${offset}`,
    );
    if (status !== 200 || !Array.isArray(body)) {
      throw new Error("Could not read your grocery data. Try again.");
    }
    const rows = body as SpendingLineRow[];
    for (const row of rows) {
      if (row.receipts === null) continue;
      lines.push({
        receiptId: row.receipt_id,
        purchasedAt: row.receipts.purchased_at,
        productId: row.products?.id ?? null,
        productName: row.products?.display_name ?? null,
        rawName: row.raw_name,
        quantity: row.quantity,
        unit: row.unit,
        unitPriceCents: row.unit_price_cents,
        lineTotalCents: row.line_total_cents,
        categoryId: row.products?.category_id ?? null,
        memberLast4: row.receipts.member_last4,
        payerLabel: row.receipts.payer_label,
        storeChain: row.receipts.chain,
        storeLocation: row.receipts.location,
      });
    }
    if (rows.length < PAGE_SIZE) break;
    if (offset + PAGE_SIZE >= MAX_LINES) linesTruncated = true;
  }

  const categoriesResult = await restGet(
    config,
    "categories?select=id,display_name,is_food,sort_order&order=sort_order.asc",
  );
  const categories =
    categoriesResult.status === 200 &&
    Array.isArray(categoriesResult.body) &&
    categoriesResult.body.length > 0
      ? (
          categoriesResult.body as Array<{
            id: string;
            display_name: string;
            is_food: boolean;
            sort_order: number;
          }>
        ).map((row) => ({
          id: row.id,
          displayName: row.display_name,
          isFood: row.is_food,
          sortOrder: row.sort_order,
        }))
      : FALLBACK_CATEGORIES;

  const receiptsResult = await restGet(
    config,
    "receipts?select=purchased_at,chain,location,total_cents,member_last4,payer_label" +
      "&order=purchased_at.desc&limit=50",
  );
  const receipts =
    receiptsResult.status === 200 && Array.isArray(receiptsResult.body)
      ? (
          receiptsResult.body as Array<{
            purchased_at: string;
            chain: string;
            location: string | null;
            total_cents: number;
            member_last4: string | null;
            payer_label: string | null;
          }>
        ).map((row) => ({
          purchasedAt: row.purchased_at,
          chain: row.chain,
          location: row.location,
          totalCents: row.total_cents,
          memberLast4: row.member_last4,
          payerLabel: row.payer_label,
        }))
      : [];

  // Who-paid names are optional: before migration 0006 the table
  // is missing and labels fall back to member numbers.
  const payerNamesResult = await restGet(
    config,
    "grocer_payer_names?select=name,member_last4",
  );
  const payerNames = new Map<string, string>();
  if (
    payerNamesResult.status === 200 &&
    Array.isArray(payerNamesResult.body)
  ) {
    for (const row of payerNamesResult.body as Array<{
      name?: unknown;
      member_last4?: unknown;
    }>) {
      if (typeof row.name === "string" && typeof row.member_last4 === "string") {
        payerNames.set(row.member_last4, row.name);
      }
    }
  }

  return { lines, categories, receipts, payerNames, linesTruncated };
}

/**
 * Loads the user's context note. Before migration 0004 runs, the
 * table does not exist: that returns an empty, unavailable note so
 * chat still works and the client can explain the missing step.
 */
export async function fetchGrocerContextNote(
  accessToken: string,
): Promise<GrocerContextNote> {
  const config = readRestConfig(accessToken);
  const { status, body } = await restGet(
    config,
    "grocer_user_context?select=context&limit=1",
  );
  if (status !== 200 || !Array.isArray(body)) {
    return { context: "", available: false };
  }
  const row = body[0] as { context?: unknown } | undefined;
  return {
    context: typeof row?.context === "string" ? row.context : "",
    available: true,
  };
}

// ---------------------------------------------------------------------
// Aggregation helpers shared by the tools.
// ---------------------------------------------------------------------

const helsinkiDateFormat = new Intl.DateTimeFormat("en-CA", {
  timeZone: TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** "YYYY-MM-DD" of a timestamp on the Europe/Helsinki calendar. */
export function helsinkiDate(isoTimestamp: string): string | null {
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) return null;
  return helsinkiDateFormat.format(date);
}

/** "YYYY-MM" of a timestamp on the Europe/Helsinki calendar. */
export function helsinkiMonth(isoTimestamp: string): string | null {
  const date = helsinkiDate(isoTimestamp);
  return date === null ? null : date.slice(0, 7);
}

/** Today's date in Europe/Helsinki, "YYYY-MM-DD". */
export function helsinkiToday(now: Date = new Date()): string {
  return helsinkiDateFormat.format(now);
}

/** Cents to euros, rounded to two decimals for the model. */
export function euros(cents: number): number {
  return Math.round(cents) / 100;
}

/** True for a well-formed month key "YYYY-MM". */
export function isMonthKey(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
}

/** The month key `offset` months from `key` (negative = earlier). */
export function addMonthsToKey(key: string, offset: number): string {
  const [year, month] = key.split("-").map(Number);
  const total = year * 12 + (month - 1) + offset;
  const nextYear = Math.floor(total / 12);
  const nextMonth = (total % 12) + 1;
  return `${nextYear}-${String(nextMonth).padStart(2, "0")}`;
}

/** Category lookup with uncategorised lines resolving to Other. */
function categoryOf(
  line: ChatSpendingLine,
  categoryById: Map<string, ChatCategory>,
): ChatCategory {
  const category =
    (line.categoryId !== null
      ? categoryById.get(line.categoryId)
      : undefined) ?? categoryById.get("other");
  return (
    category ?? { id: "other", displayName: "Other", isFood: false, sortOrder: 999 }
  );
}

function categoryMap(data: GrocerChatData): Map<string, ChatCategory> {
  return new Map(data.categories.map((category) => [category.id, category]));
}

/** Lines counted under the food rule for a tool call. */
function countedLines(
  data: GrocerChatData,
  includeNonFood: boolean,
): ChatSpendingLine[] {
  if (includeNonFood) return data.lines;
  const byId = categoryMap(data);
  return data.lines.filter((line) => categoryOf(line, byId).isFood);
}

/** Display label for who paid, matching the dashboard. */
function payerLabelOf(
  line: Pick<ChatSpendingLine, "memberLast4" | "payerLabel">,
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

function normaliseStorePart(value: string | null): string {
  return (value ?? "").trim().replace(/\s+/g, " ");
}

function isAllCapsWord(word: string): boolean {
  const letters = word.replace(/[^\p{L}]/gu, "");
  return (
    letters.length > 1 &&
    letters === letters.toUpperCase() &&
    letters !== letters.toLowerCase()
  );
}

function tidyAllCapsWords(text: string): string {
  return text
    .split(" ")
    .map((word) =>
      isAllCapsWord(word)
        ? word
            .split("-")
            .map((part) =>
              part === ""
                ? part
                : part.charAt(0).toUpperCase() + part.slice(1).toLowerCase(),
            )
            .join("-")
        : word,
    )
    .join(" ");
}

/** "S-market Kontula" style store label, tidied like the dashboard. */
export function storeLabelOf(
  line: Pick<ChatSpendingLine, "storeChain" | "storeLocation">,
): string {
  const chain = normaliseStorePart(line.storeChain);
  const location = normaliseStorePart(line.storeLocation);
  const displayChain =
    CANONICAL_CHAIN_NAMES[chain.toLowerCase()] ?? tidyAllCapsWords(chain);
  const displayLocation = tidyAllCapsWords(location);
  if (chain !== "" && location !== "") return `${displayChain} ${displayLocation}`;
  if (chain !== "") return displayChain;
  if (location !== "") return displayLocation;
  return "Unknown store";
}

/** Case-insensitive store grouping key (Kontula = KONTULA). */
function storeGroupKey(line: ChatSpendingLine): string {
  return `${normaliseStorePart(line.storeChain).toLowerCase()}\u0000${normaliseStorePart(line.storeLocation).toLowerCase()}`;
}

// ---------------------------------------------------------------------
// The tools. Each takes validated-ish model arguments and returns a
// small aggregate object; bad arguments yield `{ error }` so the
// model can retry with corrected input.
// ---------------------------------------------------------------------

function includeNonFoodArg(args: Record<string, unknown>): boolean {
  return args.include_non_food !== false;
}

function monthArg(
  args: Record<string, unknown>,
  name: string,
  fallback: string,
): string | null {
  const value = args[name];
  if (value === undefined || value === null || value === "") return fallback;
  return isMonthKey(value) ? value : null;
}

/** Monthly totals over a range, with food/non-food split. */
export function spendingSummaryTool(
  data: GrocerChatData,
  args: Record<string, unknown>,
  today: string,
): Record<string, unknown> {
  const currentMonth = today.slice(0, 7);
  const toMonth = monthArg(args, "to_month", currentMonth);
  const fromMonth = monthArg(args, "from_month", addMonthsToKey(currentMonth, -5));
  if (toMonth === null || fromMonth === null) {
    return { error: "Months must be YYYY-MM, e.g. 2026-12." };
  }
  if (fromMonth > toMonth) {
    return { error: "from_month must not be after to_month." };
  }
  // Cap the range at 24 months so results stay small.
  const earliest = addMonthsToKey(toMonth, -23);
  const start = fromMonth < earliest ? earliest : fromMonth;
  const includeNonFood = includeNonFoodArg(args);
  const byId = categoryMap(data);

  const months = new Map<
    string,
    { total: number; food: number; nonFood: number; receipts: Set<string> }
  >();
  for (let key = start; key <= toMonth; key = addMonthsToKey(key, 1)) {
    months.set(key, { total: 0, food: 0, nonFood: 0, receipts: new Set() });
  }
  for (const line of data.lines) {
    const key = helsinkiMonth(line.purchasedAt);
    if (key === null) continue;
    const month = months.get(key);
    if (month === undefined) continue;
    const isFood = categoryOf(line, byId).isFood;
    if (isFood) month.food += line.lineTotalCents;
    else month.nonFood += line.lineTotalCents;
    if (includeNonFood || isFood) {
      month.total += line.lineTotalCents;
      month.receipts.add(line.receiptId);
    }
  }

  return {
    from_month: start,
    to_month: toMonth,
    include_non_food: includeNonFood,
    note: "total_eur follows include_non_food; food_eur and non_food_eur always show both parts.",
    months: [...months.entries()].map(([month, value]) => ({
      month,
      total_eur: euros(value.total),
      food_eur: euros(value.food),
      non_food_eur: euros(value.nonFood),
      receipts: value.receipts.size,
    })),
  };
}

/** Category totals for one month, biggest first. */
export function categoryBreakdownTool(
  data: GrocerChatData,
  args: Record<string, unknown>,
  today: string,
): Record<string, unknown> {
  const month = monthArg(args, "month", today.slice(0, 7));
  if (month === null) return { error: "month must be YYYY-MM, e.g. 2026-12." };
  const includeNonFood = includeNonFoodArg(args);
  const byId = categoryMap(data);

  const totals = new Map<string, number>();
  let totalCents = 0;
  for (const line of countedLines(data, includeNonFood)) {
    if (helsinkiMonth(line.purchasedAt) !== month) continue;
    const category = categoryOf(line, byId);
    totals.set(category.id, (totals.get(category.id) ?? 0) + line.lineTotalCents);
    totalCents += line.lineTotalCents;
  }

  return {
    month,
    include_non_food: includeNonFood,
    total_eur: euros(totalCents),
    categories: [...data.categories]
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((category) => ({
        category: category.displayName,
        slug: category.id,
        is_food: category.isFood,
        total_eur: euros(totals.get(category.id) ?? 0),
        percent:
          totalCents > 0
            ? Math.round(((totals.get(category.id) ?? 0) / totalCents) * 1000) / 10
            : 0,
      }))
      .sort((a, b) => b.total_eur - a.total_eur),
  };
}

/** Lowercase + strip diacritics, so "jogurtti" finds "JOGURTTI". */
function foldForSearch(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

interface ProductGroup {
  name: string;
  category: string;
  occasions: Map<string, { cents: number; date: string; store: string }>;
  unitPrices: Array<{ cents: number; unit: string }>;
  stores: Map<string, { label: string; occasions: Set<string>; cents: number }>;
  firstDate: string;
  lastDate: string;
}

/**
 * Price history for products matching a search term: purchase
 * occasions, average/min/max paid per occasion, unit prices, and
 * per-store averages so "where was it cheapest" is answerable.
 */
export function productPriceHistoryTool(
  data: GrocerChatData,
  args: Record<string, unknown>,
): Record<string, unknown> {
  const query = typeof args.query === "string" ? args.query.trim() : "";
  if (query === "") return { error: "query is required, e.g. \"oat milk\"." };
  const foldedQuery = foldForSearch(query);
  const byId = categoryMap(data);

  const groups = new Map<string, ProductGroup>();
  for (const line of data.lines) {
    const name =
      line.productName !== null && line.productName.trim() !== ""
        ? line.productName.trim()
        : line.rawName.trim();
    if (name === "") continue;
    const matches =
      foldForSearch(name).includes(foldedQuery) ||
      foldForSearch(line.rawName).includes(foldedQuery);
    if (!matches) continue;
    const date = helsinkiDate(line.purchasedAt);
    if (date === null) continue;
    const identity =
      line.productId !== null
        ? `product:${line.productId}`
        : `raw:${name.toLowerCase()}`;
    let group = groups.get(identity);
    if (group === undefined) {
      group = {
        name,
        category: categoryOf(line, byId).displayName,
        occasions: new Map(),
        unitPrices: [],
        stores: new Map(),
        firstDate: date,
        lastDate: date,
      };
      groups.set(identity, group);
    }
    const storeLabel = storeLabelOf(line);
    const occasion = group.occasions.get(line.receiptId);
    if (occasion === undefined) {
      group.occasions.set(line.receiptId, {
        cents: line.lineTotalCents,
        date,
        store: storeLabel,
      });
    } else {
      occasion.cents += line.lineTotalCents;
    }
    if (line.unitPriceCents !== null && line.unitPriceCents > 0) {
      group.unitPrices.push({ cents: line.unitPriceCents, unit: line.unit });
    }
    const storeKey = storeGroupKey(line);
    let store = group.stores.get(storeKey);
    if (store === undefined) {
      store = { label: storeLabel, occasions: new Set(), cents: 0 };
      group.stores.set(storeKey, store);
    }
    if (!store.occasions.has(line.receiptId)) {
      store.occasions.add(line.receiptId);
    }
    store.cents += line.lineTotalCents;
    if (date < group.firstDate) group.firstDate = date;
    if (date > group.lastDate) group.lastDate = date;
  }

  if (groups.size === 0) {
    return { query, matches: [], note: "No purchases match that search." };
  }

  const matches = [...groups.values()]
    .sort((a, b) => b.occasions.size - a.occasions.size)
    .slice(0, 8)
    .map((group) => {
      const occasionCents = [...group.occasions.values()].map((o) => o.cents);
      const totalCents = occasionCents.reduce((sum, cents) => sum + cents, 0);
      const unitPriceByUnit = new Map<string, number[]>();
      for (const unitPrice of group.unitPrices) {
        const list = unitPriceByUnit.get(unitPrice.unit) ?? [];
        list.push(unitPrice.cents);
        unitPriceByUnit.set(unitPrice.unit, list);
      }
      return {
        product: group.name,
        category: group.category,
        purchases: group.occasions.size,
        first_bought: group.firstDate,
        last_bought: group.lastDate,
        average_paid_eur: euros(totalCents / group.occasions.size),
        min_paid_eur: euros(Math.min(...occasionCents)),
        max_paid_eur: euros(Math.max(...occasionCents)),
        average_unit_prices: [...unitPriceByUnit.entries()].map(
          ([unit, prices]) => ({
            unit,
            average_eur: euros(
              prices.reduce((sum, cents) => sum + cents, 0) / prices.length,
            ),
            samples: prices.length,
          }),
        ),
        by_store: [...group.stores.values()]
          .map((store) => ({
            store: store.label,
            purchases: store.occasions.size,
            average_paid_eur: euros(store.cents / store.occasions.size),
          }))
          .sort((a, b) => a.average_paid_eur - b.average_paid_eur),
        recent_purchases: [...group.occasions.values()]
          .sort((a, b) => b.date.localeCompare(a.date))
          .slice(0, 6)
          .map((occasion) => ({
            date: occasion.date,
            store: occasion.store,
            paid_eur: euros(occasion.cents),
          })),
      };
    });

  return { query, matches };
}

/** Most expensive products on average in a month, per category. */
export function topProductsTool(
  data: GrocerChatData,
  args: Record<string, unknown>,
  today: string,
): Record<string, unknown> {
  const month = monthArg(args, "month", today.slice(0, 7));
  if (month === null) return { error: "month must be YYYY-MM, e.g. 2026-12." };
  const includeNonFood = includeNonFoodArg(args);
  const limit =
    typeof args.limit === "number" && Number.isFinite(args.limit)
      ? Math.min(10, Math.max(1, Math.round(args.limit)))
      : 5;
  const categoryFilter =
    typeof args.category === "string" && args.category.trim() !== ""
      ? foldForSearch(args.category.trim())
      : null;
  const byId = categoryMap(data);

  interface ItemGroup {
    name: string;
    receiptIds: Set<string>;
    totalCents: number;
    lastDate: string;
  }
  const groupsByCategory = new Map<string, Map<string, ItemGroup>>();
  for (const line of countedLines(data, includeNonFood)) {
    if (helsinkiMonth(line.purchasedAt) !== month) continue;
    const category = categoryOf(line, byId);
    if (
      categoryFilter !== null &&
      foldForSearch(category.id) !== categoryFilter &&
      foldForSearch(category.displayName) !== categoryFilter
    ) {
      continue;
    }
    const name =
      line.productName !== null && line.productName.trim() !== ""
        ? line.productName.trim()
        : line.rawName.trim();
    if (name === "") continue;
    const date = helsinkiDate(line.purchasedAt) ?? "";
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
        totalCents: line.lineTotalCents,
        lastDate: date,
      });
    } else {
      group.receiptIds.add(line.receiptId);
      group.totalCents += line.lineTotalCents;
      if (date > group.lastDate) group.lastDate = date;
    }
  }

  return {
    month,
    include_non_food: includeNonFood,
    note: "Ranked by average paid per purchase occasion, descending.",
    categories: [...data.categories]
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .flatMap((category) => {
        const groups = groupsByCategory.get(category.id);
        if (groups === undefined || groups.size === 0) return [];
        return [
          {
            category: category.displayName,
            products: [...groups.values()]
              .map((group) => ({
                product: group.name,
                purchases: group.receiptIds.size,
                average_paid_eur: euros(
                  group.totalCents / group.receiptIds.size,
                ),
                last_bought: group.lastDate,
              }))
              .sort(
                (a, b) =>
                  b.average_paid_eur - a.average_paid_eur ||
                  b.last_bought.localeCompare(a.last_bought),
              )
              .slice(0, limit),
          },
        ];
      }),
  };
}

/** Who-paid and by-store splits for one month. */
export function payerLocationSplitTool(
  data: GrocerChatData,
  args: Record<string, unknown>,
  today: string,
): Record<string, unknown> {
  const month = monthArg(args, "month", today.slice(0, 7));
  if (month === null) return { error: "month must be YYYY-MM, e.g. 2026-12." };
  const includeNonFood = includeNonFoodArg(args);

  const byPayer = new Map<string, number>();
  const byStore = new Map<string, { label: string; cents: number }>();
  let totalCents = 0;
  for (const line of countedLines(data, includeNonFood)) {
    if (helsinkiMonth(line.purchasedAt) !== month) continue;
    totalCents += line.lineTotalCents;
    const payer = payerLabelOf(line, data.payerNames);
    byPayer.set(payer, (byPayer.get(payer) ?? 0) + line.lineTotalCents);
    const key = storeGroupKey(line);
    const store = byStore.get(key);
    if (store === undefined) {
      byStore.set(key, { label: storeLabelOf(line), cents: line.lineTotalCents });
    } else {
      store.cents += line.lineTotalCents;
    }
  }

  const rows = (entries: Array<[string, number]>) =>
    entries
      .map(([label, cents]) => ({
        label,
        total_eur: euros(cents),
        percent:
          totalCents > 0 ? Math.round((cents / totalCents) * 1000) / 10 : 0,
      }))
      .sort((a, b) => b.total_eur - a.total_eur);

  return {
    month,
    include_non_food: includeNonFood,
    total_eur: euros(totalCents),
    by_payer: rows([...byPayer.entries()]),
    by_store: rows(
      [...byStore.values()].map((store) => [store.label, store.cents]),
    ),
  };
}

/** Most recent receipt headers, newest first. */
export function recentReceiptsTool(
  data: GrocerChatData,
  args: Record<string, unknown>,
): Record<string, unknown> {
  const limit =
    typeof args.limit === "number" && Number.isFinite(args.limit)
      ? Math.min(20, Math.max(1, Math.round(args.limit)))
      : 10;
  return {
    receipts: data.receipts.slice(0, limit).map((receipt) => ({
      date: helsinkiDate(receipt.purchasedAt),
      store: storeLabelOf({
        storeChain: receipt.chain,
        storeLocation: receipt.location,
      }),
      total_eur: euros(receipt.totalCents),
      payer: payerLabelOf(receipt, data.payerNames),
    })),
  };
}
