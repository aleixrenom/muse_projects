import type { ReactNode } from "react";
import { DiceIcon, ShuffleIcon } from "../shared/components/icons";

/**
 * The mini-apps on the Workshop shelf.
 *
 * Adding an app to the homepage is one entry here (plus the app itself —
 * see "Adding an app" in the README). The card shows only the icon and
 * short name; tapping it opens a modal with the longer details.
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
  /** Icon tint class from home.css (tint-sky, tint-mint, tint-violet). */
  tintClass: string;
  /** Card/modal icon. */
  icon: ReactNode;
  /** Words the homepage search matches against. */
  searchTerms: string;
  /** Where the app lives, relative to the homepage. */
  href: string;
}

/** Every mini-app currently on the shelf, in display order. */
export const WORKSHOP_APPS: WorkshopApp[] = [
  {
    id: "divvy",
    shortName: "Divvy",
    title: "Divvy",
    tagline: "Split players into teams, in one tap.",
    description:
      "Add your players, pick how many teams you want, and hit Shuffle — Divvy deals everyone into even, random teams. Rename players and teams with a tap, and everything is remembered for next time.",
    points: [
      "Add players to the bench and shuffle them into even, random teams",
      "Pick the team count — from 2 up to one fewer than your players",
      "Rename players and teams with a tap; your setup is saved between visits",
    ],
    tintClass: "tint-sky",
    icon: <ShuffleIcon />,
    searchTerms: "divvy teams players shuffle random groups",
    href: "apps/divvy/",
  },
  {
    id: "dicey",
    shortName: "Dicey",
    title: "Dicey Sums",
    tagline: "Practise d20 + d10 addition, fast.",
    description:
      "A d20 roll plus a d10 roll appears above a big keypad — type the total and send it before the moment passes. Correct answers flash a tick and deal the next sum; wrong ones shake, clear, and let you retry.",
    points: [
      "Random d20 + d10 sums, answered on a calculator-style keypad",
      "Satisfying tick and cross verdicts, with a callout when a streak builds",
      "The last three operations drift up above the current one, green or red",
      "Click the operation for timer mode: the underline is secretly the timer bar",
      "Customise the operation from 2 to 5 dice with the d20 button",
      "Soft sounds, and physical keyboard support: digits, Backspace, Enter",
    ],
    tintClass: "tint-violet",
    icon: <DiceIcon />,
    searchTerms: "dicey sums dice addition maths math ttrpg d20 d10 practice",
    href: "apps/dicey/",
  },
];
