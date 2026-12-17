import { normaliseThemeId, type ThemeId } from "./themes";

/**
 * Vanishing theme links: shareable URLs that set the visitor's theme.
 *
 * A link like `…/?theme=starship` (on the homepage or inside any app)
 * applies that theme, saves it workshop-wide, then quietly removes the
 * parameter from the address bar so the URL looks normal again. The
 * theme drawer copies such a link for the current page and theme.
 */

/** Query parameter carrying the theme id in a theme link. */
export const THEME_LINK_PARAM = "theme";

/** What a URL's query string says about a theme link. */
export interface ThemeLinkReading {
  /** Whether a `theme` parameter was present at all. */
  hasThemeParam: boolean;
  /** The theme it names, or `null` when absent or not a known theme. */
  themeId: ThemeId | null;
}

/**
 * Reads the theme link out of a query string (with or without the
 * leading `?`). Legacy theme spellings count as valid, like saved
 * themes do; anything else is present-but-invalid.
 */
export function readThemeLinkParam(search: string): ThemeLinkReading {
  const params = new URLSearchParams(search);
  return {
    hasThemeParam: params.has(THEME_LINK_PARAM),
    themeId: normaliseThemeId(params.get(THEME_LINK_PARAM)),
  };
}

/**
 * Builds a theme link for a page: the page's own URL with the theme
 * parameter set, keeping its path, other parameters and hash intact.
 */
export function buildThemeLink(href: string, themeId: ThemeId): string {
  const url = new URL(href);
  url.searchParams.set(THEME_LINK_PARAM, themeId);
  return url.toString();
}

/**
 * The same URL with the theme parameter removed, keeping the path,
 * other parameters and hash intact.
 */
export function urlWithoutThemeParam(href: string): string {
  const url = new URL(href);
  url.searchParams.delete(THEME_LINK_PARAM);
  return url.toString();
}

/**
 * Consumes a theme link from the address bar on page load.
 *
 * When a `theme` parameter is present it is always stripped (even when
 * it names no known theme, so a mistyped link still leaves a clean
 * URL), preserving the path, other parameters and hash. Returns the
 * linked theme, or `null` when there was no valid one; persisting it
 * is the caller's job.
 */
export function consumeThemeLinkFromAddressBar(): ThemeId | null {
  const { hasThemeParam, themeId } = readThemeLinkParam(
    window.location.search,
  );
  if (!hasThemeParam) return null;
  window.history.replaceState(
    window.history.state,
    "",
    urlWithoutThemeParam(window.location.href),
  );
  return themeId;
}
