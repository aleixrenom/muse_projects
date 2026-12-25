import { readStoredJson, writeStoredJson } from "../../shared/lib/storage";

/**
 * The Dice roller data model: categories contain accordion groups,
 * groups contain configured roll lines. Everything is plain data so it
 * can persist in localStorage and round-trip through JSON export/import.
 */

/** The three outcome interpretations the prototype understands. */
export type OutcomeType = "total" | "pool" | "roll-under";

/** Which dice of a total roll count toward the result. */
export type KeepMode = "all" | "highest" | "lowest";

/** One configured roll line. Fields irrelevant to its type are ignored. */
export interface RollDefinition {
  id: string;
  name: string;
  type: OutcomeType;
  /** Number of dice (pool size for pool rolls; may be 0 there). */
  diceCount: number;
  /** Faces per die (total rolls; pool is always d6, roll-under d100). */
  dieFaces: number;
  /** Flat modifier added to a total roll. */
  modifier: number;
  /** Keep rule for total rolls. */
  keep: KeepMode;
  /** How many dice to keep when keep is not "all". */
  keepCount: number;
  /** Percentile target for roll-under rolls. */
  target: number;
}

/** A foldable accordion group of roll lines. */
export interface RollGroup {
  id: string;
  name: string;
  rolls: RollDefinition[];
}

/** A swipeable page (mobile) / column (PC) of groups. */
export interface RollCategory {
  id: string;
  name: string;
  groups: RollGroup[];
}

/** Display settings, persisted with the rolls. */
export interface DiceRollerSettings {
  /** Result box on the right (default) or the left of each line. */
  resultSide: "right" | "left";
  /** Comfortable (default) or compact line density. */
  density: "comfortable" | "compact";
}

/** The whole persisted state, versioned for future migrations. */
export interface DiceRollerState {
  version: 1;
  categories: RollCategory[];
  settings: DiceRollerSettings;
  collapsedGroupIds: string[];
}

/** localStorage key for the persisted state. */
const STORAGE_KEY = "dice-roller:v1";

/** Creates a short unique id for a new category, group, or roll. */
export function newId(): string {
  return Math.random().toString(36).slice(2, 10);
}

/** Builds a roll definition with sensible defaults for its type. */
export function makeRoll(
  name: string,
  type: OutcomeType,
  overrides: Partial<RollDefinition> = {},
): RollDefinition {
  return {
    id: newId(),
    name,
    type,
    diceCount: type === "pool" ? 2 : 1,
    dieFaces: type === "pool" ? 6 : type === "roll-under" ? 100 : 20,
    modifier: 0,
    keep: "all",
    keepCount: 1,
    target: 50,
    ...overrides,
  };
}

/** The seeded example setup shown on first run and on reset. */
export function exampleState(): DiceRollerState {
  return {
    version: 1,
    settings: { resultSide: "right", density: "comfortable" },
    collapsedGroupIds: [],
    categories: [
      {
        id: newId(),
        name: "D&D",
        groups: [
          {
            id: newId(),
            name: "Attacks",
            rolls: [
              makeRoll("Longsword attack", "total", { modifier: 7 }),
              makeRoll("Longsword damage", "total", { dieFaces: 8, modifier: 4 }),
              makeRoll(
                "Eldritch Blast (Agonizing Blast + Repelling Blast)",
                "total",
                { modifier: 8 },
              ),
              makeRoll("Fireball", "total", { diceCount: 8, dieFaces: 6 }),
            ],
          },
          {
            id: newId(),
            name: "Skills",
            rolls: [
              // Advantage is configuration: 2d20, keep the highest.
              makeRoll("Stealth", "total", {
                diceCount: 2,
                modifier: 5,
                keep: "highest",
                keepCount: 1,
              }),
              makeRoll("Perception", "total", { modifier: 3 }),
              makeRoll("Sneak Attack", "total", { diceCount: 3, dieFaces: 6 }),
            ],
          },
        ],
      },
      {
        id: newId(),
        name: "Blades",
        groups: [
          {
            id: newId(),
            name: "Actions",
            rolls: [
              makeRoll("Prowl", "pool", { diceCount: 2 }),
              makeRoll("Sway", "pool", { diceCount: 3 }),
              makeRoll("Hunt", "pool", { diceCount: 1 }),
              makeRoll("Desperate (no dice)", "pool", { diceCount: 0 }),
            ],
          },
        ],
      },
      {
        id: newId(),
        name: "Call of Cthulhu",
        groups: [
          {
            id: newId(),
            name: "Skills",
            rolls: [
              makeRoll("Spot Hidden", "roll-under", { target: 60 }),
              makeRoll("Library Use", "roll-under", { target: 45 }),
              makeRoll("Dodge", "roll-under", { target: 35 }),
              makeRoll("Sanity", "roll-under", { target: 55 }),
            ],
          },
        ],
      },
    ],
  };
}

/** Whether a value is a finite number within an inclusive range. */
function isNumberInRange(value: unknown, min: number, max: number): boolean {
  return (
    typeof value === "number" &&
    Number.isFinite(value) &&
    value >= min &&
    value <= max
  );
}

/** Validates one roll definition from untrusted JSON. */
function isRollDefinition(value: unknown): value is RollDefinition {
  if (typeof value !== "object" || value === null) return false;
  const roll = value as Record<string, unknown>;
  return (
    typeof roll.id === "string" &&
    typeof roll.name === "string" &&
    (roll.type === "total" || roll.type === "pool" || roll.type === "roll-under") &&
    isNumberInRange(roll.diceCount, 0, 100) &&
    isNumberInRange(roll.dieFaces, 2, 1000) &&
    isNumberInRange(roll.modifier, -1000, 1000) &&
    (roll.keep === "all" || roll.keep === "highest" || roll.keep === "lowest") &&
    isNumberInRange(roll.keepCount, 1, 100) &&
    isNumberInRange(roll.target, 1, 99)
  );
}

/** Validates one group from untrusted JSON. */
function isRollGroup(value: unknown): value is RollGroup {
  if (typeof value !== "object" || value === null) return false;
  const group = value as Record<string, unknown>;
  return (
    typeof group.id === "string" &&
    typeof group.name === "string" &&
    Array.isArray(group.rolls) &&
    group.rolls.every(isRollDefinition)
  );
}

/** Validates one category from untrusted JSON. */
function isRollCategory(value: unknown): value is RollCategory {
  if (typeof value !== "object" || value === null) return false;
  const category = value as Record<string, unknown>;
  return (
    typeof category.id === "string" &&
    typeof category.name === "string" &&
    Array.isArray(category.groups) &&
    category.groups.every(isRollGroup)
  );
}

/**
 * Parses and validates a persisted or imported state.
 *
 * @returns The state, or `null` when the data is not a valid v1 state —
 * callers keep their current state untouched in that case.
 */
export function parseState(value: unknown): DiceRollerState | null {
  if (typeof value !== "object" || value === null) return null;
  const state = value as Record<string, unknown>;
  if (state.version !== 1) return null;
  if (!Array.isArray(state.categories) || !state.categories.every(isRollCategory)) {
    return null;
  }
  const settings = state.settings as Record<string, unknown> | null;
  if (typeof settings !== "object" || settings === null) return null;
  if (settings.resultSide !== "right" && settings.resultSide !== "left") return null;
  if (settings.density !== "comfortable" && settings.density !== "compact") return null;
  const collapsed = Array.isArray(state.collapsedGroupIds)
    ? state.collapsedGroupIds.filter(
        (id): id is string => typeof id === "string",
      )
    : [];
  return {
    version: 1,
    categories: state.categories as RollCategory[],
    settings: {
      resultSide: settings.resultSide,
      density: settings.density,
    },
    collapsedGroupIds: collapsed,
  };
}

/** Loads the persisted state, seeding examples on first run. */
export function loadState(): DiceRollerState {
  return parseState(readStoredJson<unknown>(STORAGE_KEY)) ?? exampleState();
}

/** Persists the state across reloads. */
export function saveState(state: DiceRollerState): void {
  writeStoredJson(STORAGE_KEY, state);
}
