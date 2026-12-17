import type { WorkshopApp } from "../../home/appCard";
import { CycleIcon } from "../../shared/components/icons";

/** Cycle's homepage card, shown on the Workshop shelf. */
export const cycleWorkshopApp: WorkshopApp = {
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
};
