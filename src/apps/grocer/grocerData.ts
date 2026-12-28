import { requireSupabaseClient } from "../../shared/db/supabaseClient";
import type {
  CategoryRow,
  ProductRow,
} from "../../shared/db/grocerTypes";
import type { PreparedReceiptFile } from "./receiptFile";
import type { ProductSuggestion } from "./manualEntry";
import {
  euroInputToCents,
  inputToQuantity,
  unitPriceCentsForSave,
  type DraftItem,
  type ExtractedReceipt,
  type ReceiptDraft,
} from "./receiptDraft";

/**
 * Grocer's data layer: extraction API call, Supabase reads, learned
 * alias prefill, and saving a reviewed receipt. All database access
 * runs as the signed-in user under row-level security.
 */

/**
 * Fallback categories if the table cannot be read (mirrors the seed
 * after migration 0005). Slugs are stable historical names; display
 * names are the plain-English labels (e.g. slug "pantry" shows as
 * "Dry goods & cooking basics"). No frozen category by design.
 */
export const FALLBACK_CATEGORIES: CategoryRow[] = [
  { id: "produce", display_name: "Fruit & veg", is_food: true, sort_order: 10 },
  { id: "meat-and-fish", display_name: "Meat & fish", is_food: true, sort_order: 20 },
  { id: "dairy-and-eggs", display_name: "Dairy, eggs & alternatives", is_food: true, sort_order: 30 },
  { id: "bakery", display_name: "Bakery", is_food: true, sort_order: 40 },
  { id: "pantry", display_name: "Dry goods & cooking basics", is_food: true, sort_order: 50 },
  { id: "drinks", display_name: "Drinks", is_food: true, sort_order: 60 },
  { id: "snacks-and-sweets", display_name: "Sweets & snacks", is_food: true, sort_order: 70 },
  { id: "ready-meals", display_name: "Ready meals", is_food: true, sort_order: 80 },
  { id: "takeout", display_name: "Takeout", is_food: true, sort_order: 85 },
  { id: "household", display_name: "Household", is_food: false, sort_order: 90 },
  { id: "pet", display_name: "Pet", is_food: false, sort_order: 100 },
  { id: "other", display_name: "Other", is_food: false, sort_order: 110 },
];

/** Categories in display order, from the database when reachable. */
export async function fetchCategories(): Promise<CategoryRow[]> {
  const supabase = requireSupabaseClient();
  const { data, error } = await supabase
    .from("categories")
    .select("id, display_name, is_food, sort_order")
    .order("sort_order", { ascending: true });
  if (error !== null || data === null || data.length === 0) {
    return FALLBACK_CATEGORIES;
  }
  return data as CategoryRow[];
}

/**
 * The user's existing products for manual-entry autocomplete,
 * alphabetical. Empty on any failure — typing still works.
 */
export async function fetchProductSuggestions(): Promise<ProductSuggestion[]> {
  const supabase = requireSupabaseClient();
  const { data, error } = await supabase
    .from("products")
    .select("id, display_name, category_id")
    .order("display_name", { ascending: true })
    .limit(1000);
  if (error !== null || data === null) return [];
  return (data as Pick<ProductRow, "id" | "display_name" | "category_id">[]).map(
    (product) => ({
      id: product.id,
      displayName: product.display_name,
      categoryId: product.category_id,
    }),
  );
}

/**
 * Sends a prepared receipt file (photo or PDF) to the extraction
 * endpoint with the current session token and returns the extraction.
 */
export async function extractReceipt(
  file: PreparedReceiptFile,
  accessToken: string,
): Promise<ExtractedReceipt> {
  const response = await fetch("/api/extract-receipt", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({
      mimeType: file.mimeType,
      fileBase64: file.base64Data,
    }),
  });
  const payload = (await response.json().catch(() => null)) as
    | (ExtractedReceipt & { error?: string })
    | null;
  if (!response.ok || payload === null) {
    throw new Error(
      payload?.error ?? "Receipt extraction failed. Try again.",
    );
  }
  return payload;
}

/** Escapes a value for an exact (case-insensitive) ilike match. */
function escapeIlike(value: string): string {
  return value.replace(/[\\%_]/g, (character) => `\\${character}`);
}

/**
 * Applies learned aliases to a draft: lines whose chain + raw name
 * the user has categorised before get that product and category,
 * overriding the model's suggestion. Returns a new draft.
 */
export async function applyLearnedAliases(
  draft: ReceiptDraft,
): Promise<ReceiptDraft> {
  const supabase = requireSupabaseClient();
  const { data: aliases, error } = await supabase
    .from("product_aliases")
    .select("raw_name, product_id")
    .ilike("chain", escapeIlike(draft.chain.trim()));
  if (error !== null || aliases === null || aliases.length === 0) {
    return draft;
  }

  const productIds = [...new Set(aliases.map((alias) => alias.product_id))];
  const { data: products } = await supabase
    .from("products")
    .select("*")
    .in("id", productIds);
  const productById = new Map(
    ((products ?? []) as ProductRow[]).map((product) => [product.id, product]),
  );
  const aliasByRawName = new Map(
    aliases.map((alias) => [alias.raw_name.toLowerCase(), alias.product_id]),
  );

  return {
    ...draft,
    items: draft.items.map((item) => {
      const productId = aliasByRawName.get(item.rawName.trim().toLowerCase());
      const product =
        productId === undefined ? undefined : productById.get(productId);
      if (product === undefined) return item;
      return {
        ...item,
        productName: product.display_name,
        categoryId: product.category_id ?? item.categoryId,
        needsCategory: product.category_id === null,
      };
    }),
  };
}

/** SHA-256 hex of the duplicate-guard fields. */
async function receiptFingerprint(
  draft: ReceiptDraft,
  purchasedAtIso: string,
  totalCents: number,
): Promise<string> {
  const material = [
    draft.chain.trim().toLowerCase(),
    purchasedAtIso,
    String(totalCents),
    draft.memberLast4 ?? "",
  ].join("|");
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(material),
  );
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

/** Parsed, validated header values ready to save. */
export interface ParsedDraft {
  purchasedAtIso: string;
  totalCents: number;
  fingerprint: string;
}

/**
 * Validates the draft's header and computes its fingerprint.
 *
 * @throws With a user-readable message when something is missing.
 */
export async function parseDraftHeader(
  draft: ReceiptDraft,
  options: { allowEmptyChain?: boolean } = {},
): Promise<ParsedDraft> {
  if (draft.chain.trim() === "" && options.allowEmptyChain !== true) {
    throw new Error("Add the store chain before saving.");
  }
  const purchasedAt = new Date(draft.purchasedAtLocal);
  if (Number.isNaN(purchasedAt.getTime())) {
    throw new Error("Add the purchase date and time before saving.");
  }
  const totalCents = euroInputToCents(draft.total);
  if (totalCents === null || totalCents < 0) {
    throw new Error("Add the receipt total before saving.");
  }
  const memberLast4 = (draft.memberLast4 ?? "").trim();
  if (memberLast4 !== "" && !/^\d{4}$/.test(memberLast4)) {
    throw new Error("Card number must be exactly 4 digits, or left empty.");
  }
  if (draft.items.length === 0) {
    throw new Error("Add at least one item line before saving.");
  }
  const purchasedAtIso = purchasedAt.toISOString();
  return {
    purchasedAtIso,
    totalCents,
    fingerprint: await receiptFingerprint(draft, purchasedAtIso, totalCents),
  };
}

/**
 * True when a receipt with the same fingerprint is already saved
 * (same chain, date/time, total and member fragment).
 */
export async function isDuplicateReceipt(
  draft: ReceiptDraft,
  options: { allowEmptyChain?: boolean; excludeReceiptId?: string } = {},
): Promise<boolean> {
  const { fingerprint } = await parseDraftHeader(draft, options);
  const supabase = requireSupabaseClient();
  let query = supabase
    .from("receipts")
    .select("id")
    .eq("fingerprint", fingerprint);
  // Editing a saved purchase: it is not its own duplicate.
  if (options.excludeReceiptId !== undefined) {
    query = query.neq("id", options.excludeReceiptId);
  }
  const { data, error } = await query.limit(1);
  if (error !== null) throw new Error(error.message);
  return (data ?? []).length > 0;
}

/**
 * Finds or creates the product for a reviewed line and remembers the
 * chain + raw name mapping. The user's final choice always wins: an
 * existing product's category is updated, and the alias is rewritten.
 * Returns null for lines still without a category.
 */
export async function resolveProductForItem(
  ownerId: string,
  chain: string,
  item: DraftItem,
  productCache: Map<string, string>,
): Promise<string | null> {
  if (item.categoryId === "") return null;
  const supabase = requireSupabaseClient();
  const displayName = item.productName.trim() || item.rawName.trim();
  const cacheKey = displayName.toLowerCase();

  let productId = productCache.get(cacheKey);
  if (productId === undefined && item.productId !== null) {
    // Picked from autocomplete: keep that exact product identity,
    // updating its category if the user changed it in the form.
    const { data: picked } = await supabase
      .from("products")
      .select("id, category_id")
      .eq("id", item.productId)
      .limit(1);
    const pickedProduct = (picked ?? [])[0] as
      | Pick<ProductRow, "id" | "category_id">
      | undefined;
    if (pickedProduct !== undefined) {
      productId = pickedProduct.id;
      if (pickedProduct.category_id !== item.categoryId) {
        await supabase
          .from("products")
          .update({ category_id: item.categoryId })
          .eq("id", productId);
      }
      productCache.set(cacheKey, productId);
    }
  }
  if (productId === undefined) {
    const { data: existing } = await supabase
      .from("products")
      .select("id, category_id")
      .ilike("display_name", escapeIlike(displayName))
      .limit(1);
    const existingProduct = (existing ?? [])[0] as
      | Pick<ProductRow, "id" | "category_id">
      | undefined;
    if (existingProduct !== undefined) {
      productId = existingProduct.id;
      if (existingProduct.category_id !== item.categoryId) {
        await supabase
          .from("products")
          .update({ category_id: item.categoryId })
          .eq("id", productId);
      }
    } else {
      const { data: created, error } = await supabase
        .from("products")
        .insert({
          owner_id: ownerId,
          display_name: displayName,
          category_id: item.categoryId,
        })
        .select("id")
        .single();
      if (error !== null) throw new Error(error.message);
      productId = (created as { id: string }).id;
    }
    productCache.set(cacheKey, productId);
  }

  // Remember raw name → product for this chain (manual upsert: the
  // unique index is on lower(chain)/lower(raw_name) expressions).
  const rawName = item.rawName.trim();
  if (rawName !== "") {
    const { data: existingAliases } = await supabase
      .from("product_aliases")
      .select("id")
      .ilike("chain", escapeIlike(chain.trim()))
      .ilike("raw_name", escapeIlike(rawName))
      .limit(1);
    const existingAlias = (existingAliases ?? [])[0] as
      | { id: string }
      | undefined;
    if (existingAlias !== undefined) {
      await supabase
        .from("product_aliases")
        .update({ product_id: productId })
        .eq("id", existingAlias.id);
    } else {
      await supabase.from("product_aliases").insert({
        owner_id: ownerId,
        chain: chain.trim(),
        raw_name: rawName,
        product_id: productId,
      });
    }
  }

  return productId;
}

/** Options for {@link saveReceipt}. */
export interface SaveReceiptOptions {
  ownerId: string;
  draft: ReceiptDraft;
  /** Prepared receipt file to keep, or null to save without one. */
  file: PreparedReceiptFile | null;
  /** Save even though the fingerprint already exists. */
  allowDuplicate: boolean;
  /** Manual entry: the store chain may be left empty. */
  allowEmptyChain?: boolean;
}

/**
 * Saves a reviewed receipt: products + aliases first (harmless if a
 * later step fails), then the kept file, then receipt + items. If the
 * items insert fails the receipt row is removed again, so the review
 * state can simply be retried.
 *
 * @throws With a user-readable message; the draft stays intact.
 */
export async function saveReceipt(options: SaveReceiptOptions): Promise<void> {
  const { ownerId, draft, file, allowDuplicate } = options;
  const supabase = requireSupabaseClient();
  const { purchasedAtIso, totalCents, fingerprint } = await parseDraftHeader(
    draft,
    { allowEmptyChain: options.allowEmptyChain },
  );

  const productCache = new Map<string, string>();
  const productIds: Array<string | null> = [];
  for (const item of draft.items) {
    productIds.push(
      await resolveProductForItem(ownerId, draft.chain, item, productCache),
    );
  }

  const receiptId = crypto.randomUUID();
  // photo_path holds the kept file whatever its kind: .jpg for a
  // photo, .pdf for a PDF (the extension is how saved purchases tell
  // them apart; no kept file at all means manual entry).
  let photoPath: string | null = null;
  if (file !== null) {
    photoPath = `${ownerId}/${receiptId}.${file.kind === "pdf" ? "pdf" : "jpg"}`;
    const { error } = await supabase.storage
      .from("receipt-photos")
      .upload(photoPath, file.blob, {
        contentType: file.mimeType,
        upsert: true,
      });
    if (error !== null) {
      throw new FileUploadError(error.message);
    }
  }

  const { error: receiptError } = await supabase.from("receipts").insert({
    id: receiptId,
    owner_id: ownerId,
    chain: draft.chain.trim(),
    location: draft.location.trim() === "" ? null : draft.location.trim(),
    purchased_at: purchasedAtIso,
    total_cents: totalCents,
    currency: draft.currency,
    member_last4: draft.memberLast4,
    photo_path: photoPath,
    // A confirmed duplicate needs a distinct fingerprint (unique index).
    fingerprint: allowDuplicate
      ? `${fingerprint}:dup:${receiptId}`
      : fingerprint,
  });
  if (receiptError !== null) throw new Error(receiptError.message);

  const itemRows = draftItemRows(ownerId, receiptId, draft, productIds);
  const { error: itemsError } = await supabase
    .from("receipt_items")
    .insert(itemRows);
  if (itemsError !== null) {
    await supabase.from("receipts").delete().eq("id", receiptId);
    throw new Error(itemsError.message);
  }
}

/**
 * Database rows for a draft's lines, shared by saving a new receipt
 * and replacing a saved purchase's lines when it is edited.
 */
export function draftItemRows(
  ownerId: string,
  receiptId: string,
  draft: ReceiptDraft,
  productIds: Array<string | null>,
) {
  return draft.items.map((item, index) => ({
    owner_id: ownerId,
    receipt_id: receiptId,
    product_id: productIds[index] ?? null,
    raw_name: item.rawName.trim() || item.productName.trim(),
    quantity: inputToQuantity(item.quantity) ?? 1,
    unit: item.unit.trim() || "pcs",
    // Derived from line total ÷ quantity when extraction gave none
    // (manual lines); an extracted unit price is never overwritten.
    unit_price_cents: unitPriceCentsForSave(item),
    line_total_cents: euroInputToCents(item.lineTotal) ?? 0,
    discount_cents: item.discountCents,
    deposit_cents: item.depositCents,
    vat_rate: item.vatRate,
    needs_category: item.categoryId === "",
  }));
}

/** Kept-file storage failed; the caller may offer saving without it. */
export class FileUploadError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FileUploadError";
  }
}
