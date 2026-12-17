import { readStoredJson, writeStoredJson } from "../../shared/lib/storage";

/** The die types Dicey operations can be built from. */
export type DieFaces = 4 | 6 | 8 | 10 | 12 | 20;

/** Every die type offered in the customiser, smallest first. */
export const AVAILABLE_DICE: DieFaces[] = [4, 6, 8, 10, 12, 20];

/** The operation Dicey starts with before any customising. */
export const DEFAULT_OPERATION_DICE: DieFaces[] = [20, 10];

/** An operation needs at least this many dice to be legal. */
export const MIN_OPERATION_DICE = 2;
/** An operation may have at most this many dice. */
export const MAX_OPERATION_DICE = 5;

/** localStorage key remembering the customised operation. */
const OPERATION_STORAGE_KEY = "dicey:operation:v1";

/** Whether a value is one of the available die types. */
function isDieFaces(value: unknown): value is DieFaces {
  return (
    typeof value === "number" &&
    (AVAILABLE_DICE as number[]).includes(value)
  );
}

/** Whether a list of dice is a legal operation: 2–5 known dice. */
export function isLegalOperation(dice: DieFaces[]): boolean {
  return (
    dice.length >= MIN_OPERATION_DICE &&
    dice.length <= MAX_OPERATION_DICE &&
    dice.every(isDieFaces)
  );
}

/**
 * Loads the remembered operation, falling back to the default
 * d20 + d10 when nothing valid is stored.
 */
export function loadOperationDice(): DieFaces[] {
  const stored = readStoredJson<unknown>(OPERATION_STORAGE_KEY);
  if (Array.isArray(stored) && stored.every(isDieFaces)) {
    const dice = stored as DieFaces[];
    if (isLegalOperation(dice)) return dice;
  }
  return [...DEFAULT_OPERATION_DICE];
}

/** Remembers the customised operation across reloads. */
export function saveOperationDice(dice: DieFaces[]): void {
  writeStoredJson(OPERATION_STORAGE_KEY, dice);
}

/** Seconds allowed per attempt in timer mode: one more than the dice. */
export function timerSecondsFor(dice: DieFaces[]): number {
  return dice.length + 1;
}

/**
 * Digits the answer field must accept: enough for the largest possible
 * total (five d20s make 100, so three digits).
 */
export function maxAnswerDigitsFor(dice: DieFaces[]): number {
  const largestTotal = dice.reduce((total, faces) => total + faces, 0);
  return String(largestTotal).length;
}

/**
 * Rolls every die in the operation, avoiding an exact repeat.
 * `random` is injectable so tests can roll deterministically.
 */
export function rollOperation(
  dice: DieFaces[],
  previousRolls: number[] | null = null,
  random: () => number = Math.random,
): number[] {
  const rollAll = () =>
    dice.map((faces) => Math.floor(random() * faces) + 1);
  let next = rollAll();
  let attempts = 0;
  while (
    previousRolls !== null &&
    next.length === previousRolls.length &&
    next.every((roll, index) => roll === previousRolls[index]) &&
    attempts < 12
  ) {
    next = rollAll();
    attempts++;
  }
  return next;
}
