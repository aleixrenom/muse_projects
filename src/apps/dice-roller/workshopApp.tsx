import type { WorkshopApp } from "../../home/appCard";
import { D20Icon } from "../../shared/components/icons";

/** Dice roller's homepage card, shown on the Workshop shelf. */
export const diceRollerWorkshopApp: WorkshopApp = {
  id: "dice-roller",
  shortName: "Dice roller",
  title: "Dice roller",
  tagline: "Your rolls, configured once, rolled in one tap.",
  description:
    "Set up your attacks, skills and checks once as roll lines in groups and categories, then roll them instantly — no rebuilding dice trays mid-session. Covers D&D-style totals, Blades-style dice pools, and percentile roll-under.",
  points: [
    "One-tap named rolls with per-die breakdowns",
    "Categories and foldable groups, swipeable on mobile",
    "Temporary advantage, situational and pool modifiers for the next roll",
  ],
  tintClass: "tint-violet",
  icon: <D20Icon />,
  searchTerms: "dice roller ttrpg dnd d20 roll tabletop",
  href: "apps/dice-roller/",
};
