import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import { CloseIcon, OpenAppIcon, PaletteIcon, SearchIcon } from "../shared/components/icons";
import { IconButton } from "../shared/components/IconButton";
import { useTheme } from "../shared/theme/ThemeProvider";
import { WORKSHOP_APPS, type WorkshopApp } from "./apps";
import "./home.css";

/**
 * The Workshop homepage: a bold centred header, a search pill, and compact
 * app cards (icon + short name, two per row on mobile). Tapping a card
 * opens a sheet with the longer name, description and an Open button.
 * The palette button in the top-right corner opens the theme drawer.
 *
 * Deliberately no description under the header, no taglines and no footer.
 */
export function Home() {
  const { openThemeDrawer } = useTheme();
  const [searchQuery, setSearchQuery] = useState("");
  const [openApp, setOpenApp] = useState<WorkshopApp | null>(null);

  const visibleApps = WORKSHOP_APPS.filter((app) =>
    app.searchTerms.toLowerCase().includes(searchQuery.trim().toLowerCase()),
  );

  return (
    <>
      <AmbientBlobs />
      <button
        type="button"
        className="theme-btn"
        aria-haspopup="dialog"
        aria-label="Choose a theme"
        onClick={openThemeDrawer}
      >
        <PaletteIcon />
      </button>

      <div className="wrap">
        <header>
          <h1>
            Node&rsquo;s
            <br />
            <span className="grad">Workshop</span>
          </h1>
        </header>

        <SearchPill query={searchQuery} onQueryChange={setSearchQuery} />

        <section className="grid" aria-label="Mini-apps">
          {visibleApps.map((app, index) => (
            <AppCard
              key={app.id}
              app={app}
              index={index}
              onOpen={() => setOpenApp(app)}
            />
          ))}
        </section>

        {visibleApps.length === 0 && (
          <div className="empty show" role="status">
            <strong>Nothing on the shelf matches that</strong>
            Try a different word &mdash; or clear the search to see everything
            again.
          </div>
        )}
      </div>

      <AppSheet app={openApp} onClose={() => setOpenApp(null)} />
    </>
  );
}

/** Soft coloured blobs drifting behind the glass. */
function AmbientBlobs() {
  return (
    <div className="ambient" aria-hidden="true">
      <div className="blob blob-a" />
      <div className="blob blob-b" />
      <div className="blob blob-c" />
    </div>
  );
}

/** Props for {@link SearchPill}. */
interface SearchPillProps {
  query: string;
  onQueryChange: (query: string) => void;
}

/** The glass search pill that filters the app cards as you type. */
function SearchPill({ query, onQueryChange }: SearchPillProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  const clearSearch = () => {
    onQueryChange("");
    inputRef.current?.focus();
  };

  const blurOnSubmit = (event: FormEvent) => {
    event.preventDefault();
    inputRef.current?.blur();
  };

  return (
    <form
      className={`search${query.trim() ? " has-text" : ""}`}
      role="search"
      onSubmit={blurOnSubmit}
    >
      <SearchIcon />
      <label className="sr-only" htmlFor="searchInput">
        Search mini-apps
      </label>
      <input
        ref={inputRef}
        id="searchInput"
        type="search"
        placeholder="Search the shelf…"
        autoComplete="off"
        value={query}
        onChange={(event) => onQueryChange(event.target.value)}
      />
      <button
        className="clear"
        type="button"
        aria-label="Clear search"
        onClick={clearSearch}
      >
        <CloseIcon />
      </button>
    </form>
  );
}

/** Props for {@link AppCard}. */
interface AppCardProps {
  app: WorkshopApp;
  /** Position in the grid, used to stagger the entrance animation. */
  index: number;
  onOpen: () => void;
}

/**
 * One compact app card: icon and short name only.
 *
 * On devices with a fine pointer (mouse/trackpad) the card tilts gently
 * toward the cursor; touch devices get the press scale from CSS instead.
 */
function AppCard({ app, index, onOpen }: AppCardProps) {
  const cardRef = useRef<HTMLElement>(null);

  const tiltTowardPointer = (event: PointerEvent) => {
    const finePointer = window.matchMedia("(pointer: fine)").matches;
    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    const card = cardRef.current;
    if (!finePointer || reducedMotion || card === null) return;
    const bounds = card.getBoundingClientRect();
    const x = (event.clientX - bounds.left) / bounds.width - 0.5;
    const y = (event.clientY - bounds.top) / bounds.height - 0.5;
    card.style.transform =
      `perspective(900px) rotateX(${(-y * 5).toFixed(2)}deg) ` +
      `rotateY(${(x * 5).toFixed(2)}deg) translateY(-6px)`;
  };

  const resetTilt = () => {
    if (cardRef.current !== null) cardRef.current.style.transform = "";
  };

  const openOnKey = (event: KeyboardEvent) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onOpen();
    }
  };

  return (
    <article
      ref={cardRef}
      className="card"
      style={{ "--i": index } as CSSProperties}
      tabIndex={0}
      role="button"
      aria-label={`${app.shortName} — view details`}
      onClick={onOpen}
      onKeyDown={openOnKey}
      onPointerMove={tiltTowardPointer}
      onPointerLeave={resetTilt}
    >
      <div className="shine" aria-hidden="true" />
      <div className={`icon ${app.tintClass}`} aria-hidden="true">
        {app.icon}
      </div>
      <h3>{app.shortName}</h3>
    </article>
  );
}

/** Props for {@link AppSheet}. */
interface AppSheetProps {
  /** The app to describe, or `null` when the sheet is closed. */
  app: WorkshopApp | null;
  onClose: () => void;
}

/**
 * The bottom sheet describing one app: longer name, tagline, description,
 * bullet points and a prominent Open button linking to the app itself.
 * Slides up on open and back down on close; Escape and the backdrop close it.
 */
function AppSheet({ app, onClose }: AppSheetProps) {
  // Keep the last app rendered while the sheet slides away.
  const [renderedApp, setRenderedApp] = useState<WorkshopApp | null>(app);
  const [shown, setShown] = useState(false);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (app !== null) {
      returnFocusRef.current =
        document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null;
      setRenderedApp(app);
      const frame = requestAnimationFrame(() =>
        requestAnimationFrame(() => setShown(true)),
      );
      return () => cancelAnimationFrame(frame);
    }
    setShown(false);
    const timer = window.setTimeout(() => setRenderedApp(null), 480);
    return () => window.clearTimeout(timer);
  }, [app]);

  useEffect(() => {
    if (app === null) return;
    closeButtonRef.current?.focus();
    const closeOnEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("keydown", closeOnEscape);
      returnFocusRef.current?.focus();
    };
  }, [app, onClose]);

  if (renderedApp === null) return null;

  return (
    <>
      <div
        className={`backdrop${shown ? " show" : ""}`}
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        className={`sheet${shown ? " show" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="sheetTitle"
      >
        <div className="grab" aria-hidden="true" />
        <div className="sheet-top">
          <div className={`icon ${renderedApp.tintClass}`} aria-hidden="true">
            {renderedApp.icon}
          </div>
          <div>
            <h3 id="sheetTitle">{renderedApp.title}</h3>
            <p className="tagline">{renderedApp.tagline}</p>
          </div>
          <IconButton
            ref={closeButtonRef}
            label="Close preview"
            className="sheet-close"
            onClick={onClose}
          >
            <CloseIcon />
          </IconButton>
        </div>
        <p className="long-desc">{renderedApp.description}</p>
        <ul>
          {renderedApp.points.map((point) => (
            <li key={point}>{point}</li>
          ))}
        </ul>
        <a className="sheet-cta" href={renderedApp.href}>
          <span>Open {renderedApp.title}</span>
          <OpenAppIcon />
        </a>
      </div>
    </>
  );
}
