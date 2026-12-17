import type { WorkshopApp } from "../../home/appCard";
import { ShuffleIcon } from "../../shared/components/icons";

/** Divvy's homepage card, shown on the Workshop shelf. */
export const divvyWorkshopApp: WorkshopApp = {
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
};
