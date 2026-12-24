import { cycleWorkshopApp } from "../apps/cycle/workshopApp";
import { diceRollerWorkshopApp } from "../apps/dice-roller/workshopApp";
import { diceyWorkshopApp } from "../apps/dicey/workshopApp";
import { divvyWorkshopApp } from "../apps/divvy/workshopApp";
import { grocerWorkshopApp } from "../apps/grocer/workshopApp";
import type { WorkshopApp } from "./appCard";

export type { WorkshopApp } from "./appCard";

/**
 * The Workshop shelf registry.
 *
 * Each app carries its own homepage card next to its code
 * (`src/apps/<app>/workshopApp.tsx`); this file only assembles them
 * in display order. Adding an app to the shelf is one line here plus
 * its card file — and, as before, its own page entry (see "Adding an
 * app" in the README).
 */

/** Every mini-app currently on the shelf, in display order. */
export const WORKSHOP_APPS: WorkshopApp[] = [
  divvyWorkshopApp,
  diceyWorkshopApp,
  cycleWorkshopApp,
  grocerWorkshopApp,
  diceRollerWorkshopApp,
];
