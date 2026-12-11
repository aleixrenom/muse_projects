/**
 * The Workshop's six themes: their ids, display names, colour schemes and
 * the coloured sphere shown in the theme drawer.
 *
 * The actual palettes live in `themes.css` as CSS custom properties keyed
 * by `data-workshop-theme` on the root element, so switching theme is a
 * single attribute change and every shared component follows.
 */

import type { CSSProperties } from "react";

/** Canonical theme ids, used in storage and the `data-workshop-theme` attribute. */
export type ThemeId =
  | "daybreak"
  | "midnight"
  | "blossom"
  | "paper"
  | "starship"
  | "cozy-wood";

/** One selectable theme, as shown in the theme drawer. */
export interface WorkshopTheme {
  id: ThemeId;
  name: string;
  /** Whether the theme is a light or dark colour scheme (for scrollbars etc.). */
  colorScheme: "light" | "dark";
  /** CSS background for the coloured sphere in the theme drawer. */
  sphereBackground: string;
  /** Optional extra CSS for the sphere (border, glow). */
  sphereStyle?: CSSProperties;
}

/** All themes, in the order they appear in the theme drawer. */
export const WORKSHOP_THEMES: WorkshopTheme[] = [
  {
    id: "daybreak",
    name: "Daybreak",
    colorScheme: "light",
    sphereBackground:
      "linear-gradient(135deg, #7db8f0 0%, #a78bfa 55%, #fcd9a8 100%)",
  },
  {
    id: "midnight",
    name: "Midnight",
    colorScheme: "dark",
    sphereBackground:
      "linear-gradient(135deg, #1d3d63 0%, #4b3a7a 55%, #8a5a2b 100%)",
  },
  {
    id: "blossom",
    name: "Blossom",
    colorScheme: "light",
    sphereBackground:
      "linear-gradient(135deg, #f49ac6 0%, #b39df5 55%, #ffc98a 100%)",
  },
  {
    id: "paper",
    name: "Paper",
    colorScheme: "light",
    sphereBackground:
      "linear-gradient(135deg, #f7edd1 0%, #e6cf9a 52%, #8b1e1e 130%)",
    sphereStyle: { border: "1px solid #b89b5e" },
  },
  {
    id: "starship",
    name: "Starship",
    colorScheme: "dark",
    sphereBackground:
      "linear-gradient(135deg, #00d4ff 0%, #274b8f 48%, #0a1030 100%)",
    sphereStyle: {
      boxShadow:
        "inset 0 0 0 2px rgba(255,255,255,0.35), 0 0 12px rgba(0,212,255,0.55)",
    },
  },
  {
    id: "cozy-wood",
    name: "Cozy Wood",
    colorScheme: "dark",
    sphereBackground:
      "linear-gradient(135deg, #eda33a 0%, #8a4a1c 55%, #3a2311 100%)",
  },
];

/**
 * Theme ids used by the pre-React pages, mapped to canonical ids.
 *
 * The vanilla homepage called Cozy Wood "tavern" while Divvy called it
 * "cozywood"; saved values in either spelling must keep working.
 */
const LEGACY_THEME_IDS: Record<string, ThemeId> = {
  tavern: "cozy-wood",
  cozywood: "cozy-wood",
};

/**
 * Converts a stored theme value (canonical or legacy spelling) to a
 * canonical {@link ThemeId}, or `null` when it is not a known theme.
 */
export function normaliseThemeId(value: unknown): ThemeId | null {
  if (typeof value !== "string") return null;
  if (WORKSHOP_THEMES.some((theme) => theme.id === value)) {
    return value as ThemeId;
  }
  return LEGACY_THEME_IDS[value] ?? null;
}

/**
 * Converts a canonical theme id back to the spelling the vanilla Divvy
 * understood, so a `divvy:v1` entry written by this version still loads
 * if the site is ever rolled back.
 */
export function toLegacyDivvyThemeId(themeId: ThemeId): string {
  return themeId === "cozy-wood" ? "cozywood" : themeId;
}

/** Looks up a theme definition by id. */
export function findTheme(themeId: ThemeId): WorkshopTheme {
  // WORKSHOP_THEMES covers every ThemeId, so this always finds one.
  return WORKSHOP_THEMES.find((theme) => theme.id === themeId) as WorkshopTheme;
}
