/**
 * The editable receipt draft the review screen works on.
 *
 * Extraction returns numbers; review edits strings (so "0,714" and
 * half-typed prices survive). This module converts between the two
 * and owns the small money/quantity formatting helpers.
 */

/** One extracted line from `/api/extract-receipt` (mirrors the API). */
export interface ExtractedItem {
  rawName: string;
  productName: string;
  /** Existing product picked from autocomplete; exact identity on save. */
  productId: string | null;
  categorySlug: string;
  quantity: number;
  unit: string;
  unitPriceCents: number | null;
  lineTotalCents: number;
  discountCents: number;
  depositCents: number;
  vatRate: number | null;
  needsCategory: boolean;
  confidence: number;
}

/** A whole extracted receipt from `/api/extract-receipt`. */
export interface ExtractedReceipt {
  chain: string;
  location: string | null;
  purchasedAt: string;
  totalCents: number;
  currency: string;
  memberLast4: string | null;
  items: ExtractedItem[];
}

/** One editable line in review. Money/quantity fields are strings. */
export interface DraftItem {
  /** Stable local key for React lists. */
  localId: string;
  rawName: string;
  productName: string;
  /** Existing product picked from autocomplete; exact identity on save. */
  productId: string | null;
  /** Category slug, or "" when it still needs categorising. */
  categoryId: string;
  quantity: string;
  unit: string;
  /** Line total in euros as typed, e.g. "1,42". */
  lineTotal: string;
  unitPriceCents: number | null;
  discountCents: number;
  depositCents: number;
  vatRate: number | null;
  /** True until the user (or a learned alias) settles the category. */
  needsCategory: boolean;
}

/** The editable receipt in review. */
export interface ReceiptDraft {
  chain: string;
  location: string;
  /** `datetime-local` input value, e.g. "2026-12-09T16:35". */
  purchasedAtLocal: string;
  /** Receipt total in euros as typed, e.g. "15,04". */
  total: string;
  currency: string;
  memberLast4: string | null;
  items: DraftItem[];
}

let nextLocalId = 0;

/** A fresh local key for a draft line. */
export function newDraftItemId(): string {
  nextLocalId += 1;
  return `draft-item-${nextLocalId}`;
}

/** Cents to an editable euro string with a decimal comma: 1504 → "15,04". */
export function centsToEuroInput(cents: number): string {
  return (cents / 100).toFixed(2).replace(".", ",");
}

/** An editable euro string back to cents; null when unparseable. */
export function euroInputToCents(value: string): number | null {
  const normalised = value.trim().replace(/\s/g, "").replace(",", ".");
  if (normalised === "") return null;
  const euros = Number(normalised);
  return Number.isFinite(euros) ? Math.round(euros * 100) : null;
}

/** Quantity number to an editable string: 0.714 → "0,714". */
export function quantityToInput(quantity: number): string {
  return String(quantity).replace(".", ",");
}

/** An editable quantity string back to a number; null when invalid. */
export function inputToQuantity(value: string): number | null {
  const normalised = value.trim().replace(",", ".");
  if (normalised === "") return null;
  const quantity = Number(normalised);
  return Number.isFinite(quantity) && quantity > 0 ? quantity : null;
}

/** Formats cents for display: 1504 → "15,04 €". */
export function formatCents(cents: number): string {
  return `${centsToEuroInput(cents)} €`;
}

/** ISO timestamp to a `datetime-local` value in local time. */
export function toLocalInputValue(isoTimestamp: string): string {
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (part: number) => String(part).padStart(2, "0");
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
    `T${pad(date.getHours())}:${pad(date.getMinutes())}`
  );
}

/** Builds the editable draft from an extraction result. */
export function draftFromExtraction(extracted: ExtractedReceipt): ReceiptDraft {
  return {
    chain: extracted.chain,
    location: extracted.location ?? "",
    purchasedAtLocal: toLocalInputValue(extracted.purchasedAt),
    total: centsToEuroInput(extracted.totalCents),
    currency: extracted.currency,
    memberLast4: extracted.memberLast4,
    items: extracted.items.map((item) => ({
      localId: newDraftItemId(),
      rawName: item.rawName,
      productName: item.productName,
      productId: null,
      categoryId: item.needsCategory ? "" : item.categorySlug,
      quantity: quantityToInput(item.quantity),
      unit: item.unit,
      lineTotal: centsToEuroInput(item.lineTotalCents),
      unitPriceCents: item.unitPriceCents,
      discountCents: item.discountCents,
      depositCents: item.depositCents,
      vatRate: item.vatRate,
      needsCategory: item.needsCategory,
    })),
  };
}

/**
 * A blank line for "add a missing line" in review. Manual entry
 * passes "other" so the category is preselected and never blocks
 * saving; receipt review leaves it unset (needs categorising).
 */
export function blankDraftItem(defaultCategoryId = ""): DraftItem {
  return {
    localId: newDraftItemId(),
    rawName: "",
    productName: "",
    productId: null,
    categoryId: defaultCategoryId,
    quantity: "1",
    unit: "pcs",
    lineTotal: "",
    unitPriceCents: null,
    discountCents: 0,
    depositCents: 0,
    vatRate: null,
    needsCategory: defaultCategoryId === "",
  };
}

/**
 * A blank draft for manual entry: dated now, store and member
 * optional, one empty line with "Other" preselected. The total is
 * auto-summed from the lines at save time (see validateManualDraft).
 */
export function blankManualDraft(now: Date = new Date()): ReceiptDraft {
  return {
    chain: "",
    location: "",
    purchasedAtLocal: toLocalInputValue(now.toISOString()),
    total: "0,00",
    currency: "EUR",
    memberLast4: null,
    items: [blankDraftItem("other")],
  };
}

/**
 * The unit price to store for a line. An extracted unit price is kept
 * as-is; when there is none (manual entry, or a line added by hand
 * during review) it is derived from the line total and quantity, so
 * price history includes those purchases too. Null when the quantity
 * or line total cannot be parsed.
 */
export function unitPriceCentsForSave(item: DraftItem): number | null {
  if (item.unitPriceCents !== null) return item.unitPriceCents;
  const quantity = inputToQuantity(item.quantity);
  const lineTotalCents = euroInputToCents(item.lineTotal);
  if (quantity === null || lineTotalCents === null) return null;
  return Math.round(lineTotalCents / quantity);
}

/** Sum of the draft's line totals in cents (unparseable lines count 0). */
export function draftItemsSumCents(draft: ReceiptDraft): number {
  return draft.items.reduce(
    (sum, item) => sum + (euroInputToCents(item.lineTotal) ?? 0),
    0,
  );
}
