import { requireSupabaseClient } from "../db/supabaseClient";

/**
 * Magic-link (login-by-email) sign-in.
 *
 * The user types their email, Supabase mails a one-time sign-in link,
 * and tapping it lands back on `redirectTo` with a session. There is
 * no password anywhere in the system.
 *
 * Who may sign in is controlled in the Supabase dashboard (public
 * sign-ups disabled / allowlisted addresses) plus, for API routes, the
 * optional AUTH_ALLOWED_EMAILS check in `api/_lib/auth.ts`.
 */

/**
 * Sends a magic sign-in link to `email`.
 *
 * @param email Address to mail the link to.
 * @param redirectTo Where the link should land after sign-in. Must be
 *   allow-listed in Supabase Auth settings (production + preview URLs).
 * @throws If Supabase is unconfigured or rejects the request.
 */
export async function sendMagicLink(
  email: string,
  redirectTo: string,
): Promise<void> {
  const supabase = requireSupabaseClient();
  const { error } = await supabase.auth.signInWithOtp({
    email: email.trim(),
    options: { emailRedirectTo: redirectTo },
  });
  if (error !== null) throw error;
}

/** Signs the current user out on this device. */
export async function signOut(): Promise<void> {
  const supabase = requireSupabaseClient();
  const { error } = await supabase.auth.signOut();
  if (error !== null) throw error;
}
