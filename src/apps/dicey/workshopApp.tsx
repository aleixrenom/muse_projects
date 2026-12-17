import type { WorkshopApp } from "../../home/appCard";
import { DiceIcon } from "../../shared/components/icons";

/** Dicey Sums' homepage card, shown on the Workshop shelf. */
export const diceyWorkshopApp: WorkshopApp = {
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
};
