/**
 * Guarded localStorage helpers.
 *
 * Storage can be unavailable (private browsing, blocked cookies), so every
 * access is wrapped: callers get `null` / a silent no-op instead of an
 * exception, and the app simply behaves as session-only.
 */

/** Reads a raw string value, or `null` when absent or storage is unavailable. */
export function readStoredValue(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** Writes a raw string value; silently does nothing if storage is unavailable. */
export function writeStoredValue(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Storage unavailable: carry on without persistence.
  }
}

/** Removes a stored value; silently does nothing if storage is unavailable. */
export function removeStoredValue(key: string): void {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Nothing was saved, or storage is unavailable.
  }
}

/**
 * Reads and JSON-parses a stored value.
 *
 * @returns The parsed value, or `null` when absent, unavailable, or corrupt.
 */
export function readStoredJson<T>(key: string): T | null {
  const raw = readStoredValue(key);
  if (raw === null) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

/** JSON-serialises and stores a value; see {@link writeStoredValue}. */
export function writeStoredJson(key: string, value: unknown): void {
  writeStoredValue(key, JSON.stringify(value));
}
