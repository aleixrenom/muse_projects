import { requireSupabaseClient } from "../../shared/db/supabaseClient";
import type {
  ProductRow,
  ReceiptItemRow,
  ReceiptRow,
} from "../../shared/db/grocerTypes";
import {
  draftItemRows,
  parseDraftHeader,
  resolveProductForItem,
} from "./grocerData";
import type { ReceiptDraft } from "./receiptDraft";
import {
  monthBoundsIso,
  purchaseYears,
  type SavedPurchaseDetail,
  type SavedPurchaseSummary,
} from "./savedPurchases";

/**
 * Saved purchases data layer: month list, detail, edit and delete.
 * Everything runs as the signed-in user under row-level security;
 * photos are read through short-lived signed URLs (private bucket).
 * Queries page past PostgREST's 1000-row cap.
 */

const PAGE_SIZE = 1000;
/** Signed photo URLs live an hour — plenty for one submenu visit. */
const SIGNED_URL_SECONDS = 3600;

type ReceiptSummaryRow = Pick<
  ReceiptRow,
  "id" | "chain" | "location" | "purchased_at" | "total_cents" | "photo_path"
>;

/** Years with purchases (plus the current year) for the picker. */
export async function fetchPurchaseYears(): Promise<number[]> {
  const supabase = requireSupabaseClient();
  const purchasedAts: string[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await supabase
      .from("receipts")
      .select("purchased_at")
      .order("purchased_at", { ascending: false })
      .range(from, from + PAGE_SIZE - 1);
    if (error !== null) throw new Error(error.message);
    const rows = (data ?? []) as Pick<ReceiptRow, "purchased_at">[];
    purchasedAts.push(...rows.map((row) => row.purchased_at));
    if (rows.length < PAGE_SIZE) break;
  }
  return purchaseYears(purchasedAts);
}

/** Signed URLs for kept photos, keyed by storage path. */
async function signedPhotoUrls(
  paths: string[],
): Promise<Map<string, string>> {
  const urls = new Map<string, string>();
  if (paths.length === 0) return urls;
  const supabase = requireSupabaseClient();
  const { data, error } = await supabase.storage
    .from("receipt-photos")
    .createSignedUrls(paths, SIGNED_URL_SECONDS);
  if (error !== null || data === null) return urls;
  for (const entry of data) {
    if (entry.signedUrl !== null && entry.path !== null) {
      urls.set(entry.path, entry.signedUrl);
    }
  }
  return urls;
}

/** Product display names/categories for a set of product ids. */
async function fetchProductsById(
  productIds: string[],
): Promise<Map<string, Pick<ProductRow, "id" | "display_name" | "category_id">>> {
  const products = new Map<
    string,
    Pick<ProductRow, "id" | "display_name" | "category_id">
  >();
  const supabase = requireSupabaseClient();
  for (let index = 0; index < productIds.length; index += 200) {
    const { data, error } = await supabase
      .from("products")
      .select("id, display_name, category_id")
      .in("id", productIds.slice(index, index + 200));
    if (error !== null) throw new Error(error.message);
    for (const product of (data ?? []) as Pick<
      ProductRow,
      "id" | "display_name" | "category_id"
    >[]) {
      products.set(product.id, product);
    }
  }
  return products;
}

/**
 * One month's purchases, newest first, with item counts, searchable
 * product names and thumbnail URLs.
 */
export async function fetchPurchasesForMonth(
  year: number,
  monthIndex: number,
): Promise<SavedPurchaseSummary[]> {
  const supabase = requireSupabaseClient();
  const { startIso, endIso } = monthBoundsIso(year, monthIndex);

  const receipts: ReceiptSummaryRow[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await supabase
      .from("receipts")
      .select("id, chain, location, purchased_at, total_cents, photo_path")
      .gte("purchased_at", startIso)
      .lt("purchased_at", endIso)
      .order("purchased_at", { ascending: false })
      .range(from, from + PAGE_SIZE - 1);
    if (error !== null) throw new Error(error.message);
    const rows = (data ?? []) as ReceiptSummaryRow[];
    receipts.push(...rows);
    if (rows.length < PAGE_SIZE) break;
  }
  if (receipts.length === 0) return [];

  // Line names/counts for search and the row meta, chunked by receipt.
  const namesByReceipt = new Map<string, string[]>();
  const productIds = new Set<string>();
  const rawLines: Pick<ReceiptItemRow, "receipt_id" | "raw_name" | "product_id">[] =
    [];
  const receiptIds = receipts.map((receipt) => receipt.id);
  for (let index = 0; index < receiptIds.length; index += 100) {
    const chunk = receiptIds.slice(index, index + 100);
    for (let from = 0; ; from += PAGE_SIZE) {
      const { data, error } = await supabase
        .from("receipt_items")
        .select("receipt_id, raw_name, product_id")
        .in("receipt_id", chunk)
        .range(from, from + PAGE_SIZE - 1);
      if (error !== null) throw new Error(error.message);
      const rows = (data ?? []) as Pick<
        ReceiptItemRow,
        "receipt_id" | "raw_name" | "product_id"
      >[];
      rawLines.push(...rows);
      if (rows.length < PAGE_SIZE) break;
    }
  }
  for (const line of rawLines) {
    if (line.product_id !== null) productIds.add(line.product_id);
  }
  const products = await fetchProductsById([...productIds]);
  const countByReceipt = new Map<string, number>();
  for (const line of rawLines) {
    countByReceipt.set(
      line.receipt_id,
      (countByReceipt.get(line.receipt_id) ?? 0) + 1,
    );
    const productName =
      line.product_id === null
        ? undefined
        : products.get(line.product_id)?.display_name;
    const names = namesByReceipt.get(line.receipt_id) ?? [];
    names.push(productName ?? line.raw_name);
    if (productName !== undefined && productName !== line.raw_name) {
      names.push(line.raw_name);
    }
    namesByReceipt.set(line.receipt_id, names);
  }

  const photoUrls = await signedPhotoUrls(
    receipts
      .map((receipt) => receipt.photo_path)
      .filter((path): path is string => path !== null),
  );

  return receipts.map((receipt) => {
    const productNames = namesByReceipt.get(receipt.id) ?? [];
    return {
      id: receipt.id,
      chain: receipt.chain,
      location: receipt.location,
      purchasedAt: receipt.purchased_at,
      totalCents: receipt.total_cents,
      photoPath: receipt.photo_path,
      photoUrl:
        receipt.photo_path === null
          ? null
          : (photoUrls.get(receipt.photo_path) ?? null),
      itemCount: countByReceipt.get(receipt.id) ?? 0,
      productNames,
    };
  });
}

/** A saved purchase with its lines, ready to edit. */
export async function fetchPurchaseDetail(
  receiptId: string,
): Promise<SavedPurchaseDetail> {
  const supabase = requireSupabaseClient();
  const { data: receiptData, error: receiptError } = await supabase
    .from("receipts")
    .select("*")
    .eq("id", receiptId)
    .single();
  if (receiptError !== null) throw new Error(receiptError.message);
  const receipt = receiptData as ReceiptRow;

  const items: ReceiptItemRow[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await supabase
      .from("receipt_items")
      .select("*")
      .eq("receipt_id", receiptId)
      .order("created_at", { ascending: true })
      .range(from, from + PAGE_SIZE - 1);
    if (error !== null) throw new Error(error.message);
    const rows = (data ?? []) as ReceiptItemRow[];
    items.push(...rows);
    if (rows.length < PAGE_SIZE) break;
  }

  const products = await fetchProductsById([
    ...new Set(
      items
        .map((item) => item.product_id)
        .filter((id): id is string => id !== null),
    ),
  ]);

  return {
    id: receipt.id,
    chain: receipt.chain,
    location: receipt.location,
    purchasedAt: receipt.purchased_at,
    totalCents: receipt.total_cents,
    currency: receipt.currency,
    memberLast4: receipt.member_last4,
    photoPath: receipt.photo_path,
    items: items.map((item) => {
      const product =
        item.product_id === null ? undefined : products.get(item.product_id);
      return {
        rawName: item.raw_name,
        productName: product?.display_name ?? item.raw_name,
        productId: item.product_id,
        categoryId: product?.category_id ?? "",
        quantity: item.quantity,
        unit: item.unit,
        unitPriceCents: item.unit_price_cents,
        lineTotalCents: item.line_total_cents,
        discountCents: item.discount_cents,
        depositCents: item.deposit_cents,
        vatRate: item.vat_rate,
        needsCategory: item.needs_category || product?.category_id == null,
      };
    }),
  };
}

/** Options for {@link updatePurchase}. */
export interface UpdatePurchaseOptions {
  ownerId: string;
  receiptId: string;
  draft: ReceiptDraft;
  /** Manual purchase: chain may be empty; draft already validated. */
  manual: boolean;
  /** Save even though another purchase has the same fingerprint. */
  allowDuplicate: boolean;
}

/**
 * Saves edits to a saved purchase: products/aliases relearn the
 * corrections, the receipt row updates (fingerprint recomputed), and
 * its lines are replaced. There is no client transaction, so the old
 * lines/header are snapshotted first and restored if a later step
 * fails — the edit can simply be retried.
 *
 * @throws With a user-readable message; the draft stays intact.
 */
export async function updatePurchase(
  options: UpdatePurchaseOptions,
): Promise<void> {
  const { ownerId, receiptId, draft, manual, allowDuplicate } = options;
  const supabase = requireSupabaseClient();
  const { purchasedAtIso, totalCents, fingerprint } = await parseDraftHeader(
    draft,
    { allowEmptyChain: manual },
  );

  const productCache = new Map<string, string>();
  const productIds: Array<string | null> = [];
  for (const item of draft.items) {
    productIds.push(
      await resolveProductForItem(ownerId, draft.chain, item, productCache),
    );
  }

  // Snapshot for rollback before touching anything.
  const { data: oldReceiptData, error: oldReceiptError } = await supabase
    .from("receipts")
    .select("*")
    .eq("id", receiptId)
    .single();
  if (oldReceiptError !== null) throw new Error(oldReceiptError.message);
  const oldReceipt = oldReceiptData as ReceiptRow;
  const { data: oldItemsData, error: oldItemsError } = await supabase
    .from("receipt_items")
    .select("*")
    .eq("receipt_id", receiptId);
  if (oldItemsError !== null) throw new Error(oldItemsError.message);
  const oldItems = (oldItemsData ?? []) as ReceiptItemRow[];

  const memberLast4 = (draft.memberLast4 ?? "").trim();
  const { error: receiptError } = await supabase
    .from("receipts")
    .update({
      chain: draft.chain.trim(),
      location: draft.location.trim() === "" ? null : draft.location.trim(),
      purchased_at: purchasedAtIso,
      total_cents: totalCents,
      currency: draft.currency,
      member_last4: memberLast4 === "" ? null : memberLast4,
      // A confirmed duplicate needs a distinct fingerprint (unique index).
      fingerprint: allowDuplicate
        ? `${fingerprint}:dup:${receiptId}`
        : fingerprint,
    })
    .eq("id", receiptId);
  if (receiptError !== null) throw new Error(receiptError.message);

  const { error: deleteError } = await supabase
    .from("receipt_items")
    .delete()
    .eq("receipt_id", receiptId);
  const insertError =
    deleteError ??
    (
      await supabase
        .from("receipt_items")
        .insert(draftItemRows(ownerId, receiptId, draft, productIds))
    ).error;

  if (insertError !== null) {
    // Restore the old header and lines so nothing is half-edited.
    await supabase
      .from("receipts")
      .update({
        chain: oldReceipt.chain,
        location: oldReceipt.location,
        purchased_at: oldReceipt.purchased_at,
        total_cents: oldReceipt.total_cents,
        currency: oldReceipt.currency,
        member_last4: oldReceipt.member_last4,
        fingerprint: oldReceipt.fingerprint,
      })
      .eq("id", receiptId);
    await supabase.from("receipt_items").delete().eq("receipt_id", receiptId);
    if (oldItems.length > 0) {
      await supabase.from("receipt_items").insert(oldItems);
    }
    throw new Error(insertError.message);
  }
}

/**
 * Deletes a saved purchase: its lines cascade with the receipt row,
 * then the kept photo is removed from storage (best effort — an
 * orphaned photo is invisible, a failed delete would be worse).
 */
export async function deletePurchase(purchase: {
  id: string;
  photoPath: string | null;
}): Promise<void> {
  const supabase = requireSupabaseClient();
  const { error } = await supabase
    .from("receipts")
    .delete()
    .eq("id", purchase.id);
  if (error !== null) throw new Error(error.message);
  if (purchase.photoPath !== null) {
    await supabase.storage.from("receipt-photos").remove([purchase.photoPath]);
  }
}
