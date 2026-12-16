import type { ReactNode } from "react";
import { BasketIcon, CycleIcon, DiceIcon, ShuffleIcon } from "../shared/components/icons";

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
  /** Icon tint class from home.css (tint-sky, tint-mint, tint-violet, tint-rose). */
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
    tagline: "Quick math practice for dice rolls.",
    description:
      "Look at the operation, enter the answer, and press send. Perfect for brief empty moments when you want to keep your mind active.",
    points: [
      "Click the operation itself to start timer mode!",
      "Click it again to stop it.",
      "Customise your operation by clicking the dice button in the corner.",
    ],
    tintClass: "tint-violet",
    icon: <DiceIcon />,
    searchTerms: "dicey sums dice addition maths math ttrpg d20 d10 practice",
    href: "apps/dicey/",
  },
  {
    id: "cycle",
    shortName: "Cycle",
    title: "Cycle",
    tagline: "The menstrual cycle as four seasons.",
    description:
      "Learn about your partner's monthly cycle. Based on an infographic from Harry Kloser-Pitcher's \"She's not crazy\" series.",
    points: [
      "Add the date of the last period to sync the cycle.",
      "Scroll through the wheel to learn more.",
    ],
    tintClass: "tint-rose",
    icon: <CycleIcon />,
    searchTerms: "cycle period menstrual seasons partner hormones ovulation fertile luteal follicular",
    href: "apps/cycle/",
  },
  {
    id: "grocer",
    shortName: "Grocer",
    title: "Grocer",
    tagline: "Grocery finance tracker.",
    description:
      "Choose between automatic receipt reading or manual entry and your purchase is stored in the database. Track your spending through time.",
    points: [
      "Your grocery spending information clearly displayed.",
      "Products are divided into logical categories.",
      "Use the chatbot to ask any questions about your data.",
    ],
    tintClass: "tint-mint",
    icon: <BasketIcon />,
    searchTerms: "grocer groceries receipt kuitti spending food shop market prices",
    href: "apps/grocer/",
  },
];
