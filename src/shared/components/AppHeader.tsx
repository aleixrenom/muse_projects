import { useTheme } from "../theme/ThemeProvider";
import { BackArrowIcon, PaletteIcon } from "./icons";
import { IconButton } from "./IconButton";

/** Props for {@link AppHeader}. */
export interface AppHeaderProps {
  /** The app's name, shown immediately right of the back arrow. */
  appName: string;
  /**
   * Where the back arrow leads. Defaults to the Workshop homepage,
   * relative to an app living at `/apps/<name>/`.
   */
  homeHref?: string;
}

/**
 * The thin header bar every mini-app carries: a left-pointing arrow back
 * to the homepage, the app name immediately to its right, and the theme
 * (palette) button at the far right.
 */
export function AppHeader({ appName, homeHref = "../../" }: AppHeaderProps) {
  const { openThemeDrawer } = useTheme();

  return (
    <header className="ws-app-bar">
      <div className="ws-app-bar-inner">
        <a
          className="ws-icon-button ws-bar-button"
          href={homeHref}
          aria-label="Back to Widget's Workshop homepage"
        >
          <BackArrowIcon />
        </a>
        <span className="ws-app-name">{appName}</span>
        <IconButton
          label="Choose a theme"
          className="ws-bar-button ws-theme-button"
          aria-haspopup="dialog"
          onClick={openThemeDrawer}
        >
          <PaletteIcon />
        </IconButton>
      </div>
    </header>
  );
}
