/**
 * Small inline SVG icons shared across the Workshop.
 *
 * Each icon inherits `currentColor`, so callers colour it through CSS.
 * They are decorative (`aria-hidden`): the button or link around them
 * carries the accessible label.
 */

/** Painter's palette: the "choose a theme" button. */
export function PaletteIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 3a9 9 0 1 0 0 18c1.1 0 2-.9 2-2 0-.55-.22-1.05-.59-1.41-.32-.32-.26-.84.13-1.09.3-.2.66-.3 1.03-.3H17a4.5 4.5 0 0 0 4.5-4.5C21.44 7.03 17.24 3 12 3Z" />
      <circle cx="7.5" cy="11.5" r="1.05" fill="currentColor" stroke="none" />
      <circle cx="11" cy="7.5" r="1.05" fill="currentColor" stroke="none" />
      <circle cx="15.5" cy="9" r="1.05" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** Left-pointing arrow: back to the Workshop homepage. */
export function BackArrowIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M19 12H5" />
      <path d="m12 19-7-7 7-7" />
    </svg>
  );
}

/** Cross: close a drawer, modal or dialog. */
export function CloseIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  );
}

/** Tick: marks the currently selected theme. */
export function CheckIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 12.5l5 5L20 6.5" />
    </svg>
  );
}

/** Shuffle arrows: Divvy's card icon and shuffle button. */
export function ShuffleIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M16 3h5v5" />
      <path d="M4 20 21 3" />
      <path d="M21 16v5h-5" />
      <path d="m15 15 6 6" />
      <path d="M4 4l5 5" />
    </svg>
  );
}

/** Plus sign: add a player. */
export function PlusIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden="true">
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

/** Minus sign: fewer teams. */
export function MinusIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden="true">
      <path d="M5 12h14" />
    </svg>
  );
}

/** Trash can: Divvy's reset-everything button. */
export function TrashIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 6h18" />
      <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" />
      <path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
      <path d="M10 11v6" />
      <path d="M14 11v6" />
    </svg>
  );
}

/** Magnifying glass: the homepage search pill. */
export function SearchIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <circle cx="11" cy="11" r="7" />
      <path d="M20 20l-3.8-3.8" />
    </svg>
  );
}

/** Diagonal arrow: the "Open app" call to action. */
export function OpenAppIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M7 17L17 7" />
      <path d="M9.5 7H17v7.5" />
    </svg>
  );
}

/** Die face: Dicey's card icon. */
export function DiceIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3.5" y="3.5" width="17" height="17" rx="4.5" />
      <circle cx="8.2" cy="8.2" r="1.35" fill="currentColor" stroke="none" />
      <circle cx="15.8" cy="8.2" r="1.35" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="1.35" fill="currentColor" stroke="none" />
      <circle cx="8.2" cy="15.8" r="1.35" fill="currentColor" stroke="none" />
      <circle cx="15.8" cy="15.8" r="1.35" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** Erase key: delete the last digit typed. */
export function EraseIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M20 5H9L2 12l7 7h11a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2Z" />
      <path d="m18 9-6 6m0-6 6 6" />
    </svg>
  );
}

/** Paper plane: send the answer. */
export function SendIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M21 3 10.2 13.8" />
      <path d="M21 3 14.5 21l-4.3-7.2L3 9.5 21 3z" />
    </svg>
  );
}

/** Checkered race flag: Dicey's timer-mode "Go!" mark. */
export function RaceFlagIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 21V4" />
      <path d="M5 4h14l-2.5 4L19 12H5" />
      <path d="M5 4h4.7v4H5zM14.3 4H19l-1.2 2-1.3 2h-2.2zM9.7 8h4.6v4H9.7z" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** Twenty-sided die: Dicey's operation customiser button. */
export function D20Icon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 2.5 21 8v8l-9 5.5L3 16V8l9-5.5Z" />
      <path d="M12 7.2 16.8 15H7.2L12 7.2Z" />
      <path d="M12 2.5v4.7M3 8l4.2 7M21 8l-4.2 7M7.2 15 3 16M16.8 15 21 16M12 21.5 7.2 15M12 21.5l4.8-6.5" />
    </svg>
  );
}

/** Four-season wheel: Cycle's card icon. */
export function CycleIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
      <path d="M12 3.2a8.8 8.8 0 0 1 7.6 4.4" />
      <path d="M20.8 12a8.8 8.8 0 0 1-4.4 7.6" opacity="0.72" />
      <path d="M12 20.8a8.8 8.8 0 0 1-7.6-4.4" opacity="0.48" />
      <path d="M3.2 12a8.8 8.8 0 0 1 4.4-7.6" opacity="0.28" />
      <circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** Sliders: display options. */
export function SlidersIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <path d="M4 7h9M17 7h3M4 12h3M11 12h9M4 17h11M19 17h1" />
      <circle cx="15" cy="7" r="2" />
      <circle cx="9" cy="12" r="2" />
      <circle cx="17" cy="17" r="2" />
    </svg>
  );
}

/** Bulleted list: category examples. */
export function ListIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <path d="M9 6h11M9 12h11M9 18h11" />
      <circle cx="4.5" cy="6" r="1.15" fill="currentColor" stroke="none" />
      <circle cx="4.5" cy="12" r="1.15" fill="currentColor" stroke="none" />
      <circle cx="4.5" cy="18" r="1.15" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** Shopping basket: Grocer's card icon. */
export function BasketIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m5 11 4.5-7.5a1.8 1.8 0 0 1 3 0L17 11" />
      <path d="M3.5 11h17l-1.6 8.2a2 2 0 0 1-2 1.6H7.1a2 2 0 0 1-2-1.6L3.5 11Z" />
      <path d="M8.5 14.5v3M12 14.5v3M15.5 14.5v3" />
    </svg>
  );
}

/** Speech bubble: the Grocer chat button. */
export function ChatIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5c-1.5 0-3-.4-4.2-1.1L3 20l1.1-5.3A8.5 8.5 0 1 1 21 11.5Z" />
      <circle cx="8" cy="11.5" r="1.15" fill="currentColor" stroke="none" />
      <circle cx="12.5" cy="11.5" r="1.15" fill="currentColor" stroke="none" />
      <circle cx="17" cy="11.5" r="1.15" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** Receipt with item lines: saved purchases. */
export function ReceiptIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M6 3h12v18l-2-1.4L14 21l-2-1.4L10 21l-2-1.4L6 21Z" />
      <path d="M9 8h6M9 12h6" />
    </svg>
  );
}

/** Person: who-paid names. */
export function PersonIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="8" r="3.6" />
      <path d="M5 20c1.2-3.2 3.8-4.8 7-4.8s5.8 1.6 7 4.8" />
    </svg>
  );
}

/** Chain link: copy a theme link. */
export function LinkIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M10 14a5 5 0 0 0 7.1 0l2.8-2.8a5 5 0 0 0-7.1-7.1L11.4 5.5" />
      <path d="M14 10a5 5 0 0 0-7.1 0L4.1 12.8a5 5 0 0 0 7.1 7.1l1.4-1.4" />
    </svg>
  );
}
