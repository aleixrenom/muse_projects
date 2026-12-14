/**
 * A tiny in-memory rate limiter for API routes.
 *
 * The site is public and AI calls cost money, so endpoints that spend
 * (receipt extraction, chat) must be throttled per user. This limiter
 * lives in one serverless instance's memory: it resets on cold starts
 * and does not coordinate across instances. That is fine as a first
 * guard for a personal app; move to a shared store if abuse ever
 * becomes real.
 */

interface WindowState {
  /** Timestamps (ms) of recent hits inside the window. */
  hits: number[];
}

const windows = new Map<string, WindowState>();

/** Options for {@link checkRateLimit}. */
export interface RateLimitOptions {
  /** Bucket key, usually `${endpoint}:${userId}`. */
  key: string;
  /** Maximum hits allowed inside the window. */
  limit: number;
  /** Window length in milliseconds. */
  windowMs: number;
}

/** Outcome of a rate-limit check. */
export interface RateLimitResult {
  allowed: boolean;
  /** Seconds until the oldest hit leaves the window (when blocked). */
  retryAfterSeconds: number;
}

/**
 * Records a hit for `key` and reports whether it is within the limit.
 * Blocked hits are not recorded, so retrying does not extend the wait.
 */
export function checkRateLimit(options: RateLimitOptions): RateLimitResult {
  const now = Date.now();
  const windowStart = now - options.windowMs;

  const state = windows.get(options.key) ?? { hits: [] };
  state.hits = state.hits.filter((hit) => hit > windowStart);

  if (state.hits.length >= options.limit) {
    const oldestHit = state.hits[0] ?? now;
    windows.set(options.key, state);
    return {
      allowed: false,
      retryAfterSeconds: Math.max(
        1,
        Math.ceil((oldestHit + options.windowMs - now) / 1000),
      ),
    };
  }

  state.hits.push(now);
  windows.set(options.key, state);
  return { allowed: true, retryAfterSeconds: 0 };
}
