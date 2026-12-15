import { requireSupabaseClient } from "../../shared/db/supabaseClient";

/**
 * Who-paid name configuration: a name for each loyalty member
 * number last-four, so the dashboard (and chat) can say who paid
 * instead of "Member ••1234". Several numbers can share one name
 * (e.g. two cards for the same person); a number maps to at most
 * one name, enforced by the table's primary key.
 *
 * Stored per user in Supabase under row-level security
 * (migration 0006). Before that migration runs, fetching reports
 * `available: false` and everything falls back to member numbers.
 */

/** One configured number → name mapping. */
export interface PayerNameMapping {
  name: string;
  memberLast4: string;
}

/** The user's mappings, or why they cannot be used yet. */
export interface PayerNamesState {
  mappings: PayerNameMapping[];
  /** False before migration 0006 has been run in Supabase. */
  available: boolean;
}

/** Mappings grouped by name, for the editor list. */
export interface PayerNameGroup {
  name: string;
  /** Member last-fours for this name, sorted. */
  numbers: string[];
}

export const PAYER_NAMES_UNAVAILABLE_MESSAGE =
  "Name storage is not set up yet: run supabase/migrations/" +
  "0006_grocer_payer_names.sql in the Supabase SQL editor, then reopen this.";

/** True when a Supabase error means the payer-names table is missing. */
function isMissingPayerNamesTable(message: string): boolean {
  return (
    message.includes("grocer_payer_names") &&
    (message.includes("does not exist") ||
      message.includes("schema cache") ||
      message.includes("Could not find"))
  );
}

/** Member last-four → name, for aggregation labels. */
export function payerNameMap(
  mappings: PayerNameMapping[],
): Map<string, string> {
  return new Map(mappings.map((mapping) => [mapping.memberLast4, mapping.name]));
}

/** Groups mappings by name (names sorted, numbers sorted). */
export function groupPayerNames(
  mappings: PayerNameMapping[],
): PayerNameGroup[] {
  const byName = new Map<string, string[]>();
  for (const mapping of mappings) {
    const numbers = byName.get(mapping.name) ?? [];
    numbers.push(mapping.memberLast4);
    byName.set(mapping.name, numbers);
  }
  return [...byName.entries()]
    .map(([name, numbers]) => ({ name, numbers: numbers.sort() }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Validates a name + number pair from the editor. Returns the
 * cleaned pair, or an error message to show.
 */
export function validatePayerName(
  name: string,
  memberLast4: string,
): { name: string; memberLast4: string } | { error: string } {
  const cleanName = name.trim().replace(/\s+/g, " ");
  const cleanNumber = memberLast4.trim();
  if (cleanName === "") return { error: "Add a name." };
  if (cleanName.length > 60) return { error: "That name is too long." };
  if (!/^\d{4}$/.test(cleanNumber)) {
    return { error: "The number must be exactly 4 digits." };
  }
  return { name: cleanName, memberLast4: cleanNumber };
}

/**
 * Reads the user's mappings. Before migration 0006 runs, the table
 * is missing: reported as unavailable (with no mappings) instead
 * of an error, so the dashboard keeps working with member numbers.
 */
export async function fetchPayerNames(): Promise<PayerNamesState> {
  const supabase = requireSupabaseClient();
  const { data, error } = await supabase
    .from("grocer_payer_names")
    .select("name, member_last4")
    .order("name", { ascending: true });
  if (error !== null) {
    if (isMissingPayerNamesTable(error.message)) {
      return { mappings: [], available: false };
    }
    throw new Error(error.message);
  }
  const rows = (data ?? []) as Array<{ name: string; member_last4: string }>;
  return {
    mappings: rows.map((row) => ({
      name: row.name,
      memberLast4: row.member_last4,
    })),
    available: true,
  };
}

/**
 * Saves one mapping. The primary key is (owner, number), so saving
 * a number that already has a name moves it to the new name — the
 * editor confirms that reassignment before calling this.
 */
export async function savePayerName(
  userId: string,
  mapping: PayerNameMapping,
): Promise<void> {
  const supabase = requireSupabaseClient();
  const { error } = await supabase.from("grocer_payer_names").upsert(
    {
      owner_id: userId,
      name: mapping.name,
      member_last4: mapping.memberLast4,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "owner_id,member_last4" },
  );
  if (error !== null) {
    throw new Error(
      isMissingPayerNamesTable(error.message)
        ? PAYER_NAMES_UNAVAILABLE_MESSAGE
        : error.message,
    );
  }
}

/** Removes one number's mapping; its spend falls back to Member ••. */
export async function removePayerNumber(
  userId: string,
  memberLast4: string,
): Promise<void> {
  const supabase = requireSupabaseClient();
  const { error } = await supabase
    .from("grocer_payer_names")
    .delete()
    .eq("owner_id", userId)
    .eq("member_last4", memberLast4);
  if (error !== null) throw new Error(error.message);
}

/** Removes a name and every number mapped to it. */
export async function removePayerName(
  userId: string,
  name: string,
): Promise<void> {
  const supabase = requireSupabaseClient();
  const { error } = await supabase
    .from("grocer_payer_names")
    .delete()
    .eq("owner_id", userId)
    .eq("name", name);
  if (error !== null) throw new Error(error.message);
}
