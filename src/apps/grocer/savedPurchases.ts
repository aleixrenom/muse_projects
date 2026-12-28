import {
  centsToEuroInput,
  newDraftItemId,
  quantityToInput,
  toLocalInputValue,
  type ReceiptDraft,
} from "./receiptDraft";

/**
 * Saved purchases submenu: pure helpers for the month picker, list
 * search, and turning a saved purchase back into an editable draft.
 * Kept free of React/Supabase so they can be unit-tested directly.
 *
 * A purchase with no kept file is treated as a manual entry (the
 * database does not record how a purchase was entered): it shows the
 * "Manual" tag and edits with an auto-summed total. A receipt saved
 * without its file therefore also edits that way. A kept PDF lives
 * in the same photo_path column, told apart by its .pdf extension.
 */

/** One row in the saved-purchases list. */
export interface SavedPurchaseSummary {
  id: string;
  chain: string;
  location: string | null;
  purchasedAt: string;
  totalCents: number;
  photoPath: string | null;
  /** Signed URL for the kept file (thumbnail, or the PDF itself). */
  photoUrl: string | null;
  itemCount: number;
  /** Product (or raw) names, for search. */
  productNames: string[];
}

/** One saved line, with its product resolved for editing. */
export interface SavedPurchaseItem {
  rawName: string;
  productName: string;
  productId: string | null;
  categoryId: string;
  quantity: number;
  unit: string;
  unitPriceCents: number | null;
  lineTotalCents: number;
  discountCents: number;
  depositCents: number;
  vatRate: number | null;
  needsCategory: boolean;
}

/** A saved purchase opened for checking/editing. */
export interface SavedPurchaseDetail {
  id: string;
  chain: string;
  location: string | null;
  purchasedAt: string;
  totalCents: number;
  currency: string;
  memberLast4: string | null;
  photoPath: string | null;
  items: SavedPurchaseItem[];
}

/** True when the purchase has no kept file (manual entry). */
export function isManualPurchase(purchase: {
  photoPath: string | null;
}): boolean {
  return purchase.photoPath === null;
}

/** True when the kept file is a PDF rather than a photo. */
export function isPdfPurchase(purchase: {
  photoPath: string | null;
}): boolean {
  return purchase.photoPath?.toLowerCase().endsWith(".pdf") === true;
}

/**
 * ISO bounds for a local calendar month: [start, end). Local time is
 * the user's (Europe/Helsinki), matching how the dashboard buckets
 * months, so a purchase near midnight stays in the month it was made.
 */
export function monthBoundsIso(
  year: number,
  monthIndex: number,
): { startIso: string; endIso: string } {
  return {
    startIso: new Date(year, monthIndex, 1).toISOString(),
    endIso: new Date(year, monthIndex + 1, 1).toISOString(),
  };
}

/**
 * Years offered in the picker: every year with a purchase, plus the
 * current year, newest first.
 */
export function purchaseYears(
  purchasedAts: string[],
  now: Date = new Date(),
): number[] {
  const years = new Set<number>([now.getFullYear()]);
  for (const purchasedAt of purchasedAts) {
    const date = new Date(purchasedAt);
    if (!Number.isNaN(date.getTime())) years.add(date.getFullYear());
  }
  return [...years].sort((a, b) => b - a);
}

/** "S-market Kontula", or just the chain / a fallback when blank. */
export function purchaseTitle(chain: string, location: string | null): string {
  const parts = [chain.trim(), (location ?? "").trim()].filter(
    (part) => part !== "",
  );
  return parts.length > 0 ? parts.join(" ") : "Purchase";
}

const MONTH_SHORT_NAMES = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

/** "9 Dec 2026 · 15:04" in local time. */
export function formatPurchaseDate(purchasedAt: string): string {
  const date = new Date(purchasedAt);
  if (Number.isNaN(date.getTime())) return purchasedAt;
  const pad = (part: number) => String(part).padStart(2, "0");
  return (
    `${date.getDate()} ${MONTH_SHORT_NAMES[date.getMonth()]} ` +
    `${date.getFullYear()} · ${pad(date.getHours())}:${pad(date.getMinutes())}`
  );
}

/**
 * List search within the selected month: matches store chain,
 * location, or any product/raw line name, case-insensitively.
 */
export function filterPurchases(
  purchases: SavedPurchaseSummary[],
  query: string,
): SavedPurchaseSummary[] {
  const needle = query.trim().toLowerCase();
  if (needle === "") return purchases;
  return purchases.filter((purchase) =>
    [purchase.chain, purchase.location ?? "", ...purchase.productNames].some(
      (value) => value.toLowerCase().includes(needle),
    ),
  );
}

/**
 * The editable draft for a saved purchase. Manual purchases drop the
 * raw names (they only mirror the product names, and keeping them
 * would teach aliases manual entry deliberately never learns);
 * receipt lines keep theirs so corrections relearn the alias.
 */
export function draftFromSavedPurchase(
  detail: SavedPurchaseDetail,
  manual: boolean,
): ReceiptDraft {
  return {
    chain: detail.chain,
    location: detail.location ?? "",
    purchasedAtLocal: toLocalInputValue(detail.purchasedAt),
    total: centsToEuroInput(detail.totalCents),
    currency: detail.currency,
    memberLast4: detail.memberLast4,
    items: detail.items.map((item) => ({
      localId: newDraftItemId(),
      rawName: manual ? "" : item.rawName,
      productName: item.productName,
      productId: item.productId,
      categoryId: item.needsCategory ? "" : item.categoryId,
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
