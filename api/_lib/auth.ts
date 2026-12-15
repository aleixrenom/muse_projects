/**
 * Server-only authentication for API routes.
 *
 * The browser sends its Supabase access token as
 * `Authorization: Bearer <jwt>`; we verify it by asking Supabase who
 * the token belongs to. No service-role key is needed for this, and
 * nothing here may ever be imported from browser code (`src/`).
 *
 * Required env: SUPABASE_URL, SUPABASE_ANON_KEY.
 * Optional env: AUTH_ALLOWED_EMAILS — comma-separated allowlist. When
 * set, only those addresses may use the API even if they somehow hold
 * a valid session. This is the second lock behind disabling public
 * sign-ups in the Supabase dashboard.
 */

/** The verified caller of an API route. */
export interface AuthenticatedUser {
  id: string;
  email: string | null;
  /**
   * The caller's own Supabase access token, so server code can query
   * PostgREST as that user (row-level security applies). Server-only:
   * never log it or send it anywhere except Supabase.
   */
  accessToken: string;
}

/** Error with an HTTP status, for API routes to return as-is. */
export class ApiAuthError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "ApiAuthError";
    this.status = status;
  }
}

function readRequiredEnv(name: string): string {
  const value = process.env[name];
  if (value === undefined || value === "") {
    throw new ApiAuthError(500, `Server is not configured: ${name} is missing.`);
  }
  return value;
}

function allowedEmails(): string[] | null {
  const raw = process.env.AUTH_ALLOWED_EMAILS;
  if (raw === undefined || raw.trim() === "") return null;
  return raw
    .split(",")
    .map((email) => email.trim().toLowerCase())
    .filter((email) => email !== "");
}

/**
 * Verifies the request's bearer token and returns its user.
 *
 * @throws {ApiAuthError} 401 when missing/invalid, 403 when the user
 *   is not on the optional allowlist, 500 when env is missing.
 */
export async function requireAuthenticatedUser(
  request: Request,
): Promise<AuthenticatedUser> {
  const authorization = request.headers.get("authorization") ?? "";
  const token = authorization.replace(/^Bearer\s+/i, "").trim();
  if (token === "") {
    throw new ApiAuthError(401, "Sign in to use this endpoint.");
  }

  const supabaseUrl = readRequiredEnv("SUPABASE_URL").replace(/\/$/, "");
  const anonKey = readRequiredEnv("SUPABASE_ANON_KEY");

  const response = await fetch(`${supabaseUrl}/auth/v1/user`, {
    headers: { apikey: anonKey, Authorization: `Bearer ${token}` },
  });
  if (!response.ok) {
    throw new ApiAuthError(401, "Your session has expired. Sign in again.");
  }

  const user = (await response.json()) as { id?: string; email?: string };
  if (typeof user.id !== "string") {
    throw new ApiAuthError(401, "Your session has expired. Sign in again.");
  }

  const allowlist = allowedEmails();
  if (
    allowlist !== null &&
    (user.email === undefined || !allowlist.includes(user.email.toLowerCase()))
  ) {
    throw new ApiAuthError(403, "This account is not allowed to use Grocer.");
  }

  return { id: user.id, email: user.email ?? null, accessToken: token };
}
