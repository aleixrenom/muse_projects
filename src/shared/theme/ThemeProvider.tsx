import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  readStoredJson,
  readStoredValue,
  writeStoredValue,
} from "../lib/storage";
import { ThemeDrawer } from "../components/ThemeDrawer";
import { consumeThemeLinkFromAddressBar } from "./themeLink";
import { findTheme, normaliseThemeId, type ThemeId } from "./themes";
import "./themes.css";
import "../components/shared.css";

/**
 * Workshop-wide theme state.
 *
 * One provider wraps every page (homepage and each mini-app). It owns:
 *   - the active theme, applied as `data-workshop-theme` on <html> so the
 *     CSS custom properties in themes.css recolour everything;
 *   - persistence, so the chosen theme follows the user across pages;
 *   - the theme drawer, opened through {@link ThemeContextValue.openThemeDrawer}.
 *
 * Until the user picks a theme, the site follows the system setting
 * within the default Studio family: Dark for dark, Light for light.
 */

/** localStorage key holding the chosen theme id (workshop-wide). */
export const THEME_STORAGE_KEY = "workshop:theme:v1";

/** Divvy's pre-React storage key, read once to migrate its saved theme. */
const LEGACY_DIVVY_STORAGE_KEY = "divvy:v1";

/** What {@link useTheme} gives a component. */
export interface ThemeContextValue {
  /** The theme currently on screen. */
  themeId: ThemeId;
  /** Applies a theme everywhere and remembers it for next time. */
  setTheme: (themeId: ThemeId) => void;
  /** Opens the right-hand theme drawer. */
  openThemeDrawer: () => void;
  /** Whether the theme drawer is currently open. */
  isThemeDrawerOpen: boolean;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

/**
 * Accesses the workshop theme. Must be used inside {@link ThemeProvider}.
 *
 * @example
 * const { themeId, openThemeDrawer } = useTheme();
 */
export function useTheme(): ThemeContextValue {
  const context = useContext(ThemeContext);
  if (context === null) {
    throw new Error("useTheme must be used inside <ThemeProvider>");
  }
  return context;
}

/** The theme matching the operating system's light/dark setting. */
function systemThemeId(): ThemeId {
  return window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "studio-dark"
    : "studio-light";
}

/**
 * Finds the theme to start with, in priority order:
 *   1. a theme link (`?theme=…` in the address bar), which also saves
 *      the theme workshop-wide and strips the parameter;
 *   2. the workshop-wide saved theme;
 *   3. a theme saved by the vanilla Divvy inside `divvy:v1` (migrated, so
 *      existing users keep the theme they picked there);
 *   4. the system light/dark setting.
 */
function initialThemeId(): ThemeId {
  const linkedTheme = consumeThemeLinkFromAddressBar();
  if (linkedTheme !== null) {
    writeStoredValue(THEME_STORAGE_KEY, linkedTheme);
    return linkedTheme;
  }

  const savedTheme = normaliseThemeId(readStoredValue(THEME_STORAGE_KEY));
  if (savedTheme !== null) return savedTheme;

  const legacyDivvyData = readStoredJson<{ theme?: unknown }>(
    LEGACY_DIVVY_STORAGE_KEY,
  );
  const migratedTheme = normaliseThemeId(legacyDivvyData?.theme);
  if (migratedTheme !== null) {
    // Remember it workshop-wide so the migration only happens once.
    writeStoredValue(THEME_STORAGE_KEY, migratedTheme);
    return migratedTheme;
  }

  return systemThemeId();
}

/** Applies a theme to the document root, where themes.css picks it up. */
function applyThemeToDocument(themeId: ThemeId): void {
  const root = document.documentElement;
  root.dataset.workshopTheme = themeId;
  root.style.colorScheme = findTheme(themeId).colorScheme;
}

/**
 * Provides the workshop theme and renders the theme drawer.
 *
 * Wrap each page's root component in this provider; pages then use
 * {@link useTheme} and render a palette button that calls
 * `openThemeDrawer`.
 */
export function ThemeProvider({ children }: { children: ReactNode }) {
  const [themeId, setThemeId] = useState<ThemeId>(initialThemeId);
  const [drawerOpen, setDrawerOpen] = useState(false);
  // Element to return focus to when the drawer closes (the palette button).
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const closeTimerRef = useRef<number | null>(null);

  // Keep the document in sync with the chosen theme.
  useEffect(() => {
    applyThemeToDocument(themeId);
  }, [themeId]);

  const closeThemeDrawer = useCallback(() => {
    setDrawerOpen(false);
    returnFocusRef.current?.focus();
  }, []);

  const openThemeDrawer = useCallback(() => {
    returnFocusRef.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    setDrawerOpen(true);
  }, []);

  /**
   * Applies and persists a theme, then closes the drawer after a short
   * pause so the tick on the chosen pill is visible.
   */
  const setTheme = useCallback(
    (nextThemeId: ThemeId) => {
      setThemeId(nextThemeId);
      writeStoredValue(THEME_STORAGE_KEY, nextThemeId);
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
      }
      closeTimerRef.current = window.setTimeout(closeThemeDrawer, 190);
    },
    [closeThemeDrawer],
  );

  const value = useMemo<ThemeContextValue>(
    () => ({
      themeId,
      setTheme,
      openThemeDrawer,
      isThemeDrawerOpen: drawerOpen,
    }),
    [themeId, setTheme, openThemeDrawer, drawerOpen],
  );

  return (
    <ThemeContext.Provider value={value}>
      {children}
      <ThemeDrawer
        open={drawerOpen}
        activeThemeId={themeId}
        onSelectTheme={setTheme}
        onClose={closeThemeDrawer}
      />
    </ThemeContext.Provider>
  );
}
