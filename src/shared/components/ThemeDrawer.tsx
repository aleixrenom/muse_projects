import { useEffect, useRef, useState } from "react";
import { copyTextToClipboard } from "../lib/clipboard";
import { buildThemeLink } from "../theme/themeLink";
import { THEME_FAMILIES, WORKSHOP_THEMES, type ThemeId } from "../theme/themes";
import { CheckIcon, CloseIcon, LinkIcon } from "./icons";
import { IconButton } from "./IconButton";
import { QuietActionButton } from "./QuietActionButton";

/** Props for {@link ThemeDrawer}. */
export interface ThemeDrawerProps {
  /** Whether the drawer is open. */
  open: boolean;
  /** The theme currently applied, shown with a tick. */
  activeThemeId: ThemeId;
  /** Called when a theme pill is tapped. */
  onSelectTheme: (themeId: ThemeId) => void;
  /** Called when the drawer should close without picking a theme. */
  onClose: () => void;
}

/**
 * The right-hand theme drawer: pill buttons grouped under thin family
 * subheaders (Studio, Glass, Character), each pill with a coloured
 * sphere on the left and the theme name on the right.
 *
 * Deliberately has no description under the header and no footer text;
 * the "Themes" header and the close button sit on the same line. The
 * one addition is a quiet "Theme link" action at the bottom, copying
 * a shareable link that opens this page in the current theme.
 * Rendered once by ThemeProvider — pages open it via `useTheme()`.
 */
export function ThemeDrawer({
  open,
  activeThemeId,
  onSelectTheme,
  onClose,
}: ThemeDrawerProps) {
  // The drawer stays mounted while it slides out, then unmounts.
  const [mounted, setMounted] = useState(open);
  const [shown, setShown] = useState(false);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  // The fading confirmation after copying a theme link. The id makes
  // each copy restart the fade, even when the message is the same.
  const [toast, setToast] = useState<{ id: number; message: string } | null>(
    null,
  );
  const toastTimerRef = useRef<number | null>(null);

  /** Shows the toast, replacing any still fading, then removes it. */
  const showToast = (message: string) => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToast((current) => ({ id: (current?.id ?? 0) + 1, message }));
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2400);
  };

  /** Copies a link that opens this page in the current theme. */
  const copyThemeLink = async () => {
    const copied = await copyTextToClipboard(
      buildThemeLink(window.location.href, activeThemeId),
    );
    showToast(copied ? "Theme link copied." : "Couldn't copy the theme link.");
  };

  useEffect(() => {
    if (open) {
      setMounted(true);
      // Two frames: mount off-screen first, then slide in.
      const frame = requestAnimationFrame(() =>
        requestAnimationFrame(() => setShown(true)),
      );
      return () => cancelAnimationFrame(frame);
    }
    setShown(false);
    const timer = window.setTimeout(() => setMounted(false), 480);
    return () => window.clearTimeout(timer);
  }, [open]);

  // Move focus into the drawer when it opens; Escape closes it.
  useEffect(() => {
    if (!open) return;
    closeButtonRef.current?.focus();
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [open, onClose]);

  // Don't leave a toast timer running after the drawer unmounts.
  useEffect(
    () => () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    },
    [],
  );

  if (!mounted) return null;

  return (
    <>
      <div
        className={`ws-theme-backdrop${shown ? " show" : ""}`}
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        className={`ws-theme-drawer${shown ? " show" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="ws-theme-drawer-title"
      >
        <div className="ws-theme-drawer-head">
          <h2 id="ws-theme-drawer-title">Themes</h2>
          <IconButton
            ref={closeButtonRef}
            label="Close themes"
            className="ws-theme-close"
            onClick={onClose}
          >
            <CloseIcon />
          </IconButton>
        </div>
        {THEME_FAMILIES.map((family) => (
          <section key={family.id} aria-label={`${family.name} themes`}>
            <h3 className="ws-theme-family">{family.name}</h3>
            <ul className="ws-theme-list" role="list">
              {WORKSHOP_THEMES.filter((theme) => theme.family === family.id).map(
                (theme) => {
                  const isActive = theme.id === activeThemeId;
                  return (
                    <li key={theme.id}>
                      <button
                        type="button"
                        className="ws-theme-pill"
                        aria-pressed={isActive}
                        onClick={() => onSelectTheme(theme.id)}
                      >
                        <span
                          className="ws-theme-sphere"
                          aria-hidden="true"
                          style={{
                            background: theme.sphereBackground,
                            ...theme.sphereStyle,
                          }}
                        />
                        <span className="ws-theme-name">{theme.name}</span>
                        <span className="ws-theme-check" aria-hidden="true">
                          <CheckIcon />
                        </span>
                      </button>
                    </li>
                  );
                },
              )}
            </ul>
          </section>
        ))}
        <div className="ws-theme-link-row">
          <QuietActionButton icon={<LinkIcon />} onClick={copyThemeLink}>
            Theme link
          </QuietActionButton>
        </div>
      </aside>
      {toast !== null && (
        <div key={toast.id} className="ws-theme-toast" role="status">
          {toast.message}
        </div>
      )}
    </>
  );
}
