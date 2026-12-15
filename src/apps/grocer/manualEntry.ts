import {
  centsToEuroInput,
  draftItemsSumCents,
  euroInputToCents,
  inputToQuantity,
  type DraftItem,
  type ReceiptDraft,
} from "./receiptDraft";

/**
 * Manual purchase entry: pure helpers for the blank-draft review
 * screen — product autocomplete filtering and save-time validation.
 * Kept free of React/Supabase so they can be unit-tested directly.
 */

/** One of the user's existing products, offered as a suggestion. */
export interface ProductSuggestion {
  id: string;
  displayName: string;
  categoryId: string | null;
}

/**
 * Suggestions for a typed product name: case-insensitive substring
 * matches, names starting with the query first, then alphabetical.
 * An empty query suggests nothing (the dropdown stays closed).
 */
export function filterProductSuggestions(
  products: ProductSuggestion[],
  query: string,
  limit = 6,
): ProductSuggestion[] {
  const needle = query.trim().toLowerCase();
  if (needle === "") return [];
  return products
    .filter((product) => product.displayName.toLowerCase().includes(needle))
    .sort((a, b) => {
      const aStarts = a.displayName.toLowerCase().startsWith(needle);
      const bStarts = b.displayName.toLowerCase().startsWith(needle);
      if (aStarts !== bStarts) return aStarts ? -1 : 1;
      return a.displayName.localeCompare(b.displayName);
    })
    .slice(0, limit);
}

/** A line the user never touched: no name, no price. Ignored on save. */
export function isEmptyDraftItem(item: DraftItem): boolean {
  return item.productName.trim() === "" && item.lineTotal.trim() === "";
}

/**
 * Validates a manual draft and returns the normalised copy to save:
 * empty lines dropped, names trimmed, member fragment checked, and
 * the total replaced by the auto-summed line total.
 *
 * Category friction is kept low: lines start preselected as "Other"
 * (see blankManualDraft), so an untouched category never blocks
 * saving — autocomplete or the dropdown sets a better one.
 *
 * @throws With a user-readable message when something is missing.
 */
export function validateManualDraft(draft: ReceiptDraft): ReceiptDraft {
  const purchasedAt = new Date(draft.purchasedAtLocal);
  if (Number.isNaN(purchasedAt.getTime())) {
    throw new Error("Add the purchase date and time before saving.");
  }

  const memberLast4 = (draft.memberLast4 ?? "").trim();
  if (memberLast4 !== "" && !/^\d{4}$/.test(memberLast4)) {
    throw new Error("Member number must be exactly 4 digits, or left empty.");
  }

  const items: DraftItem[] = [];
  for (const item of draft.items) {
    if (isEmptyDraftItem(item)) continue;
    const productName = item.productName.trim();
    if (productName === "") {
      throw new Error("Give every priced line a product name.");
    }
    const lineTotalCents = euroInputToCents(item.lineTotal);
    if (lineTotalCents === null || lineTotalCents < 0) {
      throw new Error(`Add a line total for “${productName}”.`);
    }
    if (inputToQuantity(item.quantity) === null) {
      throw new Error(`Check the quantity for “${productName}”.`);
    }
    items.push({
      ...item,
      productName,
      // Manual lines carry no receipt name, so no alias is learned.
      rawName: "",
      categoryId: item.categoryId === "" ? "other" : item.categoryId,
      needsCategory: false,
    });
  }
  if (items.length === 0) {
    throw new Error("Add at least one item with a name and price.");
  }

  const normalised: ReceiptDraft = {
    ...draft,
    chain: draft.chain.trim(),
    location: draft.location.trim(),
    memberLast4: memberLast4 === "" ? null : memberLast4,
    items,
    total: "0,00",
  };
  normalised.total = centsToEuroInput(draftItemsSumCents(normalised));
  return normalised;
}
