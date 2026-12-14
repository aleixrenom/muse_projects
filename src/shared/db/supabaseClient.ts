import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * The browser Supabase client, created lazily from build-time env vars.
 *
 * Only the public URL and anon key belong here: row-level security in
 * the database is what protects each user's rows, and the anon key is
 * designed to be shipped to browsers. Server secrets (service-role key,
 * Gemini key) must never be read in browser code — see `api/_lib/`.
 *
 * When the env vars are missing (local dev before setup, or a preview
 * without them configured) the client is simply absent and callers show
 * a "not configured yet" state instead of crashing.
 */

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as
  | string
  | undefined;

/** True when both Supabase env vars are present in this build. */
export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

let cachedClient: SupabaseClient | null = null;

/**
 * Returns the shared Supabase client, or null when Supabase is not
 * configured in this build. The client is created once, on first use.
 */
export function getSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseConfigured) return null;
  if (cachedClient === null) {
    cachedClient = createClient(supabaseUrl as string, supabaseAnonKey as string);
  }
  return cachedClient;
}

/** Error thrown by {@link requireSupabaseClient} when unconfigured. */
export class SupabaseNotConfiguredError extends Error {
  constructor() {
    super(
      "Supabase is not configured: set VITE_SUPABASE_URL and " +
        "VITE_SUPABASE_ANON_KEY (see .env.example).",
    );
    this.name = "SupabaseNotConfiguredError";
  }
}

/**
 * Like {@link getSupabaseClient} but throws a clear error instead of
 * returning null. For code paths that only run once configured.
 */
export function requireSupabaseClient(): SupabaseClient {
  const client = getSupabaseClient();
  if (client === null) throw new SupabaseNotConfiguredError();
  return client;
}
