/**
 * Row types for the Grocer tables, mirroring
 * `supabase/migrations/0001_grocer_foundation.sql`.
 *
 * Money is integer cents everywhere. Quantities are numbers because
 * weight-priced items arrive as e.g. 0.714 kg.
 */

/** A shared, read-only category (seeded by the migration). */
export interface CategoryRow {
  /** Stable slug, e.g. "produce". */
  id: string;
  display_name: string;
  /** False for Household/Pet/Other, so non-food can be toggled in graphs. */
  is_food: boolean;
  sort_order: number;
}

/** The canonical product a receipt line refers to. */
export interface ProductRow {
  id: string;
  owner_id: string;
  display_name: string;
  category_id: string | null;
  /** Typical pack size amount, e.g. 400 for a 400 g pack. */
  typical_amount: number | null;
  /** Unit for {@link ProductRow.typical_amount}, e.g. "g", "l", "pcs". */
  typical_unit: string | null;
  created_at: string;
  updated_at: string;
}

/** One photographed receipt. Payment/card details are never stored. */
export interface ReceiptRow {
  id: string;
  owner_id: string;
  /** Store chain, e.g. "S-market". Kept separate from location. */
  chain: string;
  /** Store location, e.g. "Kontula". */
  location: string | null;
  purchased_at: string;
  total_cents: number;
  currency: string;
  /** Loyalty member number's last four digits only, to tell who paid. */
  member_last4: string | null;
  payer_label: string | null;
  /** Path inside the private `receipt-photos` bucket, if kept. */
  photo_path: string | null;
  /** Duplicate guard: hash of chain + purchased_at + total (+ member). */
  fingerprint: string;
  created_at: string;
  updated_at: string;
}

/** One printed line on a receipt. */
export interface ReceiptItemRow {
  id: string;
  owner_id: string;
  receipt_id: string;
  /** Null until review assigns a product. */
  product_id: string | null;
  /** Exactly as printed, e.g. "TONNIKALA MOUSSE". */
  raw_name: string;
  quantity: number;
  /** "pcs", "kg", "l", ... */
  unit: string;
  unit_price_cents: number | null;
  /** What was actually paid for the line, after any discount. */
  line_total_cents: number;
  discount_cents: number;
  deposit_cents: number;
  /** VAT rate as printed, e.g. 13.5 for food, 25.5 for household. */
  vat_rate: number | null;
  /** True when the line is ambiguous and review must categorise it. */
  needs_category: boolean;
  created_at: string;
  updated_at: string;
}

/**
 * A learned mapping from a chain's raw receipt name to a product,
 * created when the user categorises an ambiguous line in review.
 */
export interface ProductAliasRow {
  id: string;
  owner_id: string;
  chain: string;
  raw_name: string;
  product_id: string;
  created_at: string;
  updated_at: string;
}

/**
 * The user's persistent lifestyle/routine note for the chatbot,
 * one row per user (migration 0004). Loaded into every chat prompt;
 * the bot may only propose changes, the user saves them.
 */
export interface GrocerUserContextRow {
  owner_id: string;
  /** Free text, at most 2000 characters (enforced in the database). */
  context: string;
  created_at: string;
  updated_at: string;
}

/** Table name to row type, for typed Supabase queries. */
export interface GrocerTables {
  categories: CategoryRow;
  products: ProductRow;
  receipts: ReceiptRow;
  receipt_items: ReceiptItemRow;
  product_aliases: ProductAliasRow;
  grocer_user_context: GrocerUserContextRow;
}
