import type { ReactNode } from "react";

/**
 * The shape of one app's homepage card.
 *
 * Each app defines its own card next to its code (in
 * `src/apps/<app>/workshopApp.tsx`); `src/home/apps.tsx` is only the
 * registry that assembles them in display order. The card itself
 * shows just the icon and short name; tapping it opens a modal with
 * the longer details.
 */
export interface WorkshopApp {
  /** Stable id, also used as the React key. */
  id: string;
  /** Short name shown on the compact card. */
  shortName: string;
  /** Longer name shown in the modal. */
  title: string;
  /** One-line summary under the modal title. */
  tagline: string;
  /** Fuller description in the modal. */
  description: string;
  /** Bullet points in the modal. */
  points: string[];
  /** Icon tint class from home.css (tint-sky, tint-mint, tint-violet, tint-rose). */
  tintClass: string;
  /** Card/modal icon. */
  icon: ReactNode;
  /** Words the homepage search matches against. */
  searchTerms: string;
  /** Where the app lives, relative to the homepage. */
  href: string;
}
