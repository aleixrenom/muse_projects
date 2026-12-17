import type { WorkshopApp } from "../../home/appCard";
import { BasketIcon } from "../../shared/components/icons";

/** Grocer's homepage card, shown on the Workshop shelf. */
export const grocerWorkshopApp: WorkshopApp = {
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
};
