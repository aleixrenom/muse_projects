/**
 * Receipt extraction: the Gemini prompt, response schema and the
 * server-side validation of whatever the model returns.
 *
 * The model output is untrusted input. The schema constrains its
 * shape, and {@link validateExtractedReceipt} then sanitises every
 * field (types, ranges, lengths) before anything reaches the client.
 * Money is integer cents throughout, matching the database.
 */

/**
 * Category slugs seeded in the migration; the model must pick one.
 * Some slugs keep their original names (produce, dairy-and-eggs,
 * pantry, snacks-and-sweets) even though their display names changed
 * in migration 0003 — stable slugs avoid foreign-key churn in
 * existing databases. There is deliberately no "frozen" category:
 * frozen food is categorised by what it is, not its temperature.
 */
export const CATEGORY_SLUGS = [
  "produce",
  "meat-and-fish",
  "dairy-and-eggs",
  "bakery",
  "pantry",
  "drinks",
  "snacks-and-sweets",
  "ready-meals",
  "takeout",
  "household",
  "pet",
  "other",
] as const;

/** One extracted receipt line, as returned to the client for review. */
export interface ExtractedItem {
  /** Exactly as printed, e.g. "TONNIKALA MOUSSE". */
  rawName: string;
  /** Generic kind-of-item name the model proposes, e.g. "Sipsit". */
  productName: string;
  /** Proposed category slug (one of {@link CATEGORY_SLUGS}). */
  categorySlug: string;
  quantity: number;
  /** "pcs", "kg", "l", ... */
  unit: string;
  unitPriceCents: number | null;
  /** What was actually paid for the line, after any discount. */
  lineTotalCents: number;
  discountCents: number;
  depositCents: number;
  vatRate: number | null;
  /** True when the line is ambiguous; review must categorise it. */
  needsCategory: boolean;
  /** Model confidence in the categorisation, 0..1. */
  confidence: number;
}

/** A whole extracted receipt, as returned to the client for review. */
export interface ExtractedReceipt {
  chain: string;
  location: string | null;
  /** ISO timestamp of the purchase. */
  purchasedAt: string;
  totalCents: number;
  currency: string;
  /**
   * Payment card's last four digits, or null. The field keeps its
   * legacy name (the database column is member_last4); it is the
   * "Card" payment field, never a loyalty/membership number.
   */
  memberLast4: string | null;
  items: ExtractedItem[];
}

/** Gemini responseSchema for {@link ExtractedReceipt}. */
export const RECEIPT_RESPONSE_SCHEMA: Record<string, unknown> = {
  type: "OBJECT",
  properties: {
    chain: { type: "STRING" },
    location: { type: "STRING", nullable: true },
    purchasedAt: { type: "STRING" },
    totalCents: { type: "INTEGER" },
    currency: { type: "STRING" },
    memberLast4: { type: "STRING", nullable: true },
    memberLast4Source: { type: "STRING", nullable: true },
    items: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          rawName: { type: "STRING" },
          productName: { type: "STRING" },
          categorySlug: { type: "STRING", enum: [...CATEGORY_SLUGS] },
          quantity: { type: "NUMBER" },
          unit: { type: "STRING" },
          unitPriceCents: { type: "INTEGER", nullable: true },
          lineTotalCents: { type: "INTEGER" },
          discountCents: { type: "INTEGER" },
          depositCents: { type: "INTEGER" },
          vatRate: { type: "NUMBER", nullable: true },
          needsCategory: { type: "BOOLEAN" },
          confidence: { type: "NUMBER" },
        },
        required: [
          "rawName",
          "productName",
          "categorySlug",
          "quantity",
          "unit",
          "unitPriceCents",
          "lineTotalCents",
          "discountCents",
          "depositCents",
          "vatRate",
          "needsCategory",
          "confidence",
        ],
      },
    },
  },
  required: [
    "chain",
    "location",
    "purchasedAt",
    "totalCents",
    "currency",
    "memberLast4",
    "memberLast4Source",
    "items",
  ],
};

/**
 * The extraction prompt, tuned for Finnish grocery receipts
 * (S-market / S-ryhmä, K-ryhmä, Lidl).
 */
export const RECEIPT_EXTRACTION_PROMPT = `You are reading a photograph of a Finnish grocery store receipt. Extract every purchased item line and the receipt header into the JSON schema. Be literal and careful: this data goes into a spending database.

Header:
- chain: the store chain only, e.g. "S-market", "Prisma", "K-market", "K-Citymarket", "Lidl", "Alepa", "Sale". Not the location.
- location: the store's place name if printed, e.g. "Kontula". Null if not printed.
- purchasedAt: date and time of purchase as an ISO 8601 local timestamp, e.g. "2026-12-09T16:35:00". Finnish receipts print dates as d.m.yyyy.
- totalCents: the final total paid ("YHTEENSÄ" / "MAKSETTAVA" / card payment amount), in euro cents as an integer.
- currency: "EUR" unless clearly something else.
- memberLast4: the PAYMENT card's last four digits ONLY. This identifies who paid. Use this candidate hierarchy, strongest first:
  1. A masked card number printed as groups ending in four digits — e.g. "xxxx xxxx xxxx 1234" or "**** **** **** 1234" — IS the payment card, with or without a label (Lidl prints it unlabelled). Take its final four digits.
  2. Otherwise, the payment field labelled "Card", or an unambiguous payment-terminal card line (e.g. "Visa ****1234", "Maksukortti").
  3. NEVER a number on a line labelled "Jäsennumero" (membership number), "Kortti: plussa-kortti" / K-Plussa, S-Etukortti, or any bonus/loyalty/member label — even if it looks masked. The word "Kortti" on its own proves nothing, since loyalty lines use it too.
  If only loyalty/membership-labelled numbers exist, memberLast4 is null. An ambiguous unlabelled bare four digits with no mask and no payment context is also null — do not guess, and never fall back to a loyalty number. Never output more than the last four digits.
- memberLast4Source: evidence for where memberLast4 came from, copied from the receipt: the masked pattern itself (e.g. "xxxx xxxx xxxx 1234"), or the exact printed label (e.g. "Card", "Visa"). Null when memberLast4 is null. This is checked server-side: masked-card and payment-label sources are accepted; a source naming a membership/loyalty field causes the number to be discarded.

Money and numbers:
- Finnish receipts use decimal commas: "15,04" means 15.04 euros = 1504 cents. All money fields are integer cents.
- Weight-priced lines print like "0,714 KG" with a price per kg: quantity is 0.714, unit "kg", unitPriceCents is the per-kg price in cents, lineTotalCents is the printed line amount.
- Multi-quantity lines print like "2 KPL" or "2 x 1,29": quantity 2, unit "pcs", unitPriceCents the single price, lineTotalCents the printed line amount.
- Otherwise quantity is 1, unit "pcs", unitPriceCents equals the line price if known, else null.

Items:
- One entry per purchased product line. If the same product appears twice (e.g. once full price, once discounted), emit two entries.
- rawName: the name exactly as printed, including abbreviations (e.g. "RASVATON MAUSTAMATON JOG."). Do not expand or translate it.
- productName: the generic KIND of item, in the item's own language — not the branded product. Strip the brand, weight/volume, pack count and marketing claims ("sokeriton", "luomu", "uutuus", fat percentages). Keep a flavour or type only when it defines what the item is; drop it when it is merely a variant of a kind that already has a plain name. Examples:
  - "Pirkka voicroissant 6kpl/330g" -> "Croissants"
  - "Valio vadelmakeitto 1kg sokeriton" -> "Vadelmakeitto" (the raspberry defines it; brand, size and sugar-free claim go)
  - "Estrella Rustiikka Voi & Valkosipuli 275g" -> "Sipsit" (butter-and-garlic is just a crisps flavour)
  - "RASVATON MAUSTAMATON JOG." -> "Jogurtti"
  Use the plain everyday word a person would say, capitalised, expanding abbreviations. Prefer these anchor names when they fit, so the same kind always lands under one name: "Sipsit" (crisps, not "Perunalastut"), "Karkit", "Suklaa", "Keksit", "Jäätelö", "Maito", "Kaurajuoma", "Jogurtti", "Juusto", "Leipä", "Sämpylät", "Kahvi", "Tee", "Mehu", "Olut", "Kananmunat", "Jauheliha", "Kana", "Lohi", "Pasta", "Riisi", "Perunat", "Tomaatit", "Kurkku", "Banaanit", "Omenat", "Kissanruoka", "Koiranruoka", "Vessapaperi", "Pyykinpesuaine". If you cannot tell what kind of item it is, stay close to the printed name (expanded) and flag it under Ambiguity below instead of inventing a generic name.
- categorySlug: pick the best category by what the product IS, not how it is stored. There is no frozen category: frozen food goes where it would belong unfrozen. The categories (slug = meaning):
  - produce (Fruit & veg): fresh, frozen or canned fruit and vegetables, herbs, mushrooms; fries and potato products.
  - meat-and-fish (Meat & fish): meat, poultry, fish and seafood — fresh, chilled, frozen or canned (canned tuna here); sausages, bacon, sliced deli meats.
  - dairy-and-eggs (Dairy, eggs & alternatives): milk, yoghurt, cheese, butter, cream, eggs, and plant-based alternatives such as oat/almond drinks and vegan yoghurt or cheese.
  - bakery (Bakery): bread, rolls, buns, croissants, fresh or frozen pastries and cakes.
  - pantry (Dry goods & cooking basics): pasta, rice, flour, oats, breakfast cereals, oils, vinegar, sauces, spices, sugar, jam, honey, peanut butter, canned or dried beans and lentils.
  - drinks (Drinks): juice, fizzy and energy drinks, water, beer and cider, smoothies, coffee, tea. Milk and plant drinks are dairy-and-eggs, not drinks.
  - snacks-and-sweets (Sweets & snacks): chocolate, sweets, crisps, biscuits, snack bars, popcorn, snack nuts, ice cream and frozen desserts.
  - ready-meals (Ready meals): prepared food bought in a grocery store, ready to eat or just heat up — sandwiches, salads, sushi, soups, ready dishes, frozen pizza and lasagne.
  - takeout (Takeout): food from a restaurant, café or fast-food place, eaten as-is — pizza delivery, burgers, sushi takeaway, café lunch. The same dish bought in a grocery store is ready-meals, not takeout.
  - household (Household): non-food home goods — paper goods, cleaning, laundry, hygiene and personal care, bags, batteries.
  - pet (Pet): pet food, treats, litter and other pet supplies.
  - other (Other): anything that does not fit, or is not clear yet.
- discounts: lines like "UNIIKKIALENNUS 30% -0,42", "ALENNUS" or "ETU" belong to the product line above them: set that item's discountCents to the discount amount, and lineTotalCents to what was actually paid for the line (after discount). Do not emit discount lines as items.
- deposits: "PANTTI" (bottle/can deposit) included in a line's price goes in depositCents; lineTotalCents stays the full printed line amount including the deposit. A separate PANTTI line with its own amount: attach it to the drink line above it the same way (add to its lineTotalCents and depositCents), do not emit it as an item.
- vatRate: the VAT percentage for the line if the receipt shows it per line or in a VAT summary you can attribute (food is usually 13.5, household goods 25.5 in Finland). Null if unsure.
- Skip everything that is not a purchased item: totals, VAT summaries, payment/card lines, change, loyalty points/bonus lines, bag fees are items only if printed as a product line (category household).

Ambiguity — important:
- Some lines are genuinely ambiguous from the name alone. Example: "TONNIKALA MOUSSE" or "KANA PATE" on a Finnish receipt are usually cat food, but the receipt does not say so. For any line where you cannot be confident what the product is or which category it belongs to, set needsCategory to true, confidence low, and categorySlug to your best guess (or "other"). Do not silently guess: a human will categorise it in review.
- For clear lines set needsCategory false and confidence high (0.9+). Use confidence honestly for everything in between; below 0.7 should normally also be needsCategory true.

Check your work: the items' lineTotalCents should sum to totalCents. If they do not, re-read the receipt before answering. Return only the JSON.`;

/** Error thrown when the model output cannot be made trustworthy. */
export class ReceiptValidationError extends Error {
  readonly status = 502;

  constructor(message: string) {
    super(message);
    this.name = "ReceiptValidationError";
  }
}

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null
    ? (value as Record<string, unknown>)
    : {};
}

function cleanString(value: unknown, maxLength: number): string {
  return typeof value === "string" ? value.trim().slice(0, maxLength) : "";
}

function cleanNullableString(value: unknown, maxLength: number): string | null {
  const cleaned = cleanString(value, maxLength);
  return cleaned === "" ? null : cleaned;
}

/** Integer cents within a sane range, or the fallback when unusable. */
function cleanCents(value: unknown, fallback: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.min(10_000_000, Math.max(-10_000_000, Math.round(value)));
}

function cleanNullableCents(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const cents = cleanCents(value, -1);
  return cents < 0 ? null : cents;
}

function validateItem(raw: unknown): ExtractedItem | null {
  const item = asRecord(raw);
  const rawName = cleanString(item.rawName, 200);
  if (rawName === "") return null;

  const categorySlug = cleanString(item.categorySlug, 40);
  const confidence =
    typeof item.confidence === "number" && Number.isFinite(item.confidence)
      ? Math.min(1, Math.max(0, item.confidence))
      : 0;
  const quantity =
    typeof item.quantity === "number" &&
    Number.isFinite(item.quantity) &&
    item.quantity > 0
      ? Math.min(10_000, item.quantity)
      : 1;
  const vatRate =
    typeof item.vatRate === "number" &&
    Number.isFinite(item.vatRate) &&
    item.vatRate >= 0 &&
    item.vatRate <= 100
      ? item.vatRate
      : null;

  return {
    rawName,
    productName: cleanString(item.productName, 200) || rawName,
    categorySlug: (CATEGORY_SLUGS as readonly string[]).includes(categorySlug)
      ? categorySlug
      : "other",
    quantity,
    unit: cleanString(item.unit, 20) || "pcs",
    unitPriceCents: cleanNullableCents(item.unitPriceCents),
    lineTotalCents: cleanCents(item.lineTotalCents, 0),
    discountCents: Math.max(0, cleanCents(item.discountCents, 0)),
    depositCents: Math.max(0, cleanCents(item.depositCents, 0)),
    vatRate,
    // Low confidence means a human decides, whatever the model claimed.
    needsCategory: item.needsCategory === true || confidence < 0.7,
    confidence,
  };
}

/**
 * Source labels that mean loyalty/membership, never payment. Checked
 * first, so "Plussa card" or "Kortti: plussa-kortti" is rejected even
 * though it mentions a card. Diacritics are stripped before matching,
 * so "Jäsennumero" and "Jasennumero" both hit.
 */
const LOYALTY_SOURCE_PATTERNS = [
  "jasennumero",
  "plussa",
  "etukortti",
  "loyalty",
  "membership",
  "member",
  "bonus",
  "kanta-asiakas",
  "kanta asiakas",
  "asiakasnumero",
  "asiakaskortti",
];

/**
 * Source evidence that unambiguously means the payment card: a
 * masked card pattern ("xxxx xxxx xxxx 1234", Lidl-style, label or
 * not — the strongest signal) or a payment-card label. A bare
 * "Kortti" is deliberately absent: loyalty lines ("Kortti:
 * plussa-kortti") use that word too, so it proves nothing. Loyalty
 * labels are rejected before this list is consulted, so a masked
 * number on a Jäsennumero/Plussa line still loses.
 */
const PAYMENT_SOURCE_PATTERNS = [
  // Masked groups: xxxx / **** / •••• repeated, or the word "masked".
  /(?:x{2,}|\*{2,}|•{2,})[\s-]*(?:x{2,}|\*{2,}|•{2,})/,
  /\bmasked\b/,
  /\bcard\b/,
  /\bmaksukortti\b/,
  /\bpankkikortti\b/,
  /\bdebit\b/,
  /\bcredit\b/,
  /\bvisa\b/,
  /\bmastercard\b/,
  /\bmaestro\b/,
  /\bamex\b/,
  /american express/,
  /\bcontactless\b/,
  /\blahimaksu\b/,
];

/** Lowercases and strips diacritics so Finnish labels match plainly. */
function normaliseSourceLabel(source: string): string {
  return source
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

/**
 * The payment-card last four to trust, or null. The model must name
 * the printed field it read the number from (`memberLast4Source`);
 * the number survives only when that source is a masked card
 * pattern or an unambiguous payment-card label, and names no
 * loyalty/membership field. A
 * missing or ambiguous source discards the number rather than
 * risking a membership fragment posing as the payer.
 */
export function trustedPaymentCardLast4(
  memberLast4: unknown,
  memberLast4Source: unknown,
): string | null {
  const digits = cleanNullableString(memberLast4, 20);
  if (digits === null || !/^[0-9]{4}$/.test(digits)) return null;
  const source = cleanNullableString(memberLast4Source, 120);
  if (source === null) return null;
  const normalised = normaliseSourceLabel(source);
  if (
    LOYALTY_SOURCE_PATTERNS.some((pattern) => normalised.includes(pattern))
  ) {
    return null;
  }
  return PAYMENT_SOURCE_PATTERNS.some((pattern) => pattern.test(normalised))
    ? digits
    : null;
}

/**
 * Sanitises raw model output into an {@link ExtractedReceipt}.
 *
 * @throws {ReceiptValidationError} When there is nothing usable
 *   (no items, or no chain) — the client asks for a clearer photo.
 */
export function validateExtractedReceipt(raw: unknown): ExtractedReceipt {
  const receipt = asRecord(raw);
  const chain = cleanString(receipt.chain, 100);
  const rawItems = Array.isArray(receipt.items) ? receipt.items : [];
  const items = rawItems
    .slice(0, 200)
    .map(validateItem)
    .filter((item): item is ExtractedItem => item !== null);

  if (chain === "" || items.length === 0) {
    throw new ReceiptValidationError(
      "Could not read that receipt. Try a clearer, straighter photo with the whole receipt in frame.",
    );
  }

  // Receipts print local time with no timezone. Keep a naive
  // timestamp naive so the client interprets it in the user's
  // timezone; converting through UTC here would shift the hour.
  const purchasedAtRaw = cleanString(receipt.purchasedAt, 40);
  const naiveLocal = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(
    purchasedAtRaw,
  );
  const purchasedAt = naiveLocal
    ? purchasedAtRaw
    : Number.isNaN(Date.parse(purchasedAtRaw))
      ? new Date().toISOString()
      : new Date(purchasedAtRaw).toISOString();

  return {
    chain,
    location: cleanNullableString(receipt.location, 100),
    purchasedAt,
    totalCents: Math.max(0, cleanCents(receipt.totalCents, 0)),
    currency: cleanString(receipt.currency, 3).toUpperCase() || "EUR",
    // Evidence-checked: only a payment "Card" source survives, so a
    // Jäsennumero/Plussa fragment can never pose as the payer. The
    // source itself is not returned to the client.
    memberLast4: trustedPaymentCardLast4(
      receipt.memberLast4,
      receipt.memberLast4Source,
    ),
    items,
  };
}
