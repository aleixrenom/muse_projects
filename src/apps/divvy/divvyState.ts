import {
  readStoredJson,
  removeStoredValue,
  writeStoredJson,
} from "../../shared/lib/storage";
import { toLegacyDivvyThemeId, type ThemeId } from "../../shared/theme/themes";

/**
 * Divvy's state shape and its localStorage persistence.
 *
 * Compatibility matters here: the vanilla Divvy saved everything under
 * `divvy:v1`, and this version reads and writes exactly the same format,
 * so existing players, teams and names carry over untouched — and would
 * still load if the site were rolled back.
 */

/** localStorage key for Divvy's saved state (unchanged from vanilla Divvy). */
export const DIVVY_STORAGE_KEY = "divvy:v1";

/** Fewest teams Divvy allows. */
export const MIN_TEAMS = 2;

/** Team accent colours, cycled when there are more teams than colours. */
export const TEAM_COLORS = [
  "#e05260",
  "#2f8fdd",
  "#1fa97a",
  "#e8930c",
  "#7c5cd6",
  "#e56aa0",
  "#0e9594",
  "#5b8c3e",
] as const;

/** Colour for pills sitting on the bench (no team yet). */
export const BENCH_COLOR = "#8a87a6";

/** One player on the bench or in a team. */
export interface Player {
  id: number;
  name: string;
}

/** Everything Divvy remembers between visits. */
export interface DivvyState {
  players: Player[];
  /** Player id -> team index, or -1 for the bench. */
  teamOf: Record<number, number>;
  teamCount: number;
  /** Team index -> custom name. Absent means the default "Team N". */
  teamNames: Record<number, string>;
  /** Next unused player id. */
  nextId: number;
}

/** The clean slate Divvy starts from, and returns to after Reset all. */
export function emptyDivvyState(): DivvyState {
  return {
    players: [],
    teamOf: {},
    teamCount: MIN_TEAMS,
    teamNames: {},
    nextId: 1,
  };
}

/**
 * Most teams allowed for a given player count: players - 1, so one team
 * still gets two people. Never below the minimum.
 */
export function maxTeamsFor(playerCount: number): number {
  return Math.max(MIN_TEAMS, playerCount - 1);
}

/** Brings a team count back inside the allowed range. */
export function clampTeamCount(teamCount: number, playerCount: number): number {
  return Math.min(Math.max(teamCount, MIN_TEAMS), maxTeamsFor(playerCount));
}

/** The default name for a team, e.g. "Team 2". */
export function defaultTeamName(teamIndex: number): string {
  return `Team ${teamIndex + 1}`;
}

/** A team's display name: its custom name, or the default. */
export function teamDisplayName(state: DivvyState, teamIndex: number): string {
  return state.teamNames[teamIndex] || defaultTeamName(teamIndex);
}

/** Players currently in one team, in the order they were added. */
export function teamMembers(state: DivvyState, teamIndex: number): Player[] {
  return state.players.filter((player) => state.teamOf[player.id] === teamIndex);
}

/** Players waiting on the bench (not in any team). */
export function benchMembers(state: DivvyState): Player[] {
  return state.players.filter((player) => state.teamOf[player.id] === -1);
}

/**
 * How many columns the teams box uses for a team count.
 *
 * Narrow screens cap at two columns; wider screens spread out more.
 * The layout only depends on the wide/narrow flip at 560px, so the mobile
 * keyboard opening (a height-only resize) never triggers a re-render.
 */
export function teamColumnsFor(teamCount: number, wideLayout: boolean): number {
  if (teamCount <= 2) return teamCount;
  if (!wideLayout) return 2;
  if (teamCount === 3) return 3;
  if (teamCount === 4) return 2;
  if (teamCount <= 6) return 3;
  return 4;
}

/**
 * Shuffles every player — bench and teams alike — into even random teams.
 *
 * Fisher–Yates shuffle, then deal round-robin so team sizes differ by at
 * most one. Returns the new player-id -> team-index assignment.
 * `random` is injectable so tests can shuffle deterministically.
 */
export function shuffledTeamAssignment(
  state: DivvyState,
  random: () => number = Math.random,
): Record<number, number> {
  const order = [...state.players];
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  const teamOf: Record<number, number> = {};
  order.forEach((player, index) => {
    teamOf[player.id] = index % state.teamCount;
  });
  return teamOf;
}

/** Shape of the JSON stored under `divvy:v1` (same as vanilla Divvy). */
interface StoredDivvyData {
  players?: unknown;
  teamOf?: unknown;
  teamCount?: unknown;
  teamNames?: unknown;
  nextId?: unknown;
  theme?: unknown;
}

/** Checks a stored value really is a named player. */
function isStoredPlayer(value: unknown): value is Player {
  if (typeof value !== "object" || value === null) return false;
  const player = value as Partial<Player>;
  return (
    typeof player.id === "number" &&
    typeof player.name === "string" &&
    player.name !== ""
  );
}

/**
 * Loads saved Divvy state, validating every field so corrupt or partial
 * data falls back to a clean slate instead of breaking the app.
 */
export function loadDivvyState(): DivvyState {
  const stored = readStoredJson<StoredDivvyData>(DIVVY_STORAGE_KEY);
  if (stored === null || !Array.isArray(stored.players)) {
    return emptyDivvyState();
  }

  const players = stored.players.filter(isStoredPlayer);
  const storedTeamOf =
    typeof stored.teamOf === "object" && stored.teamOf !== null
      ? (stored.teamOf as Record<number, unknown>)
      : {};
  const teamOf: Record<number, number> = {};
  for (const player of players) {
    const team = storedTeamOf[player.id];
    teamOf[player.id] = typeof team === "number" ? team : -1;
  }

  const teamCount = clampTeamCount(
    typeof stored.teamCount === "number" ? stored.teamCount : MIN_TEAMS,
    players.length,
  );
  // Players in teams that no longer exist go back to the bench.
  for (const player of players) {
    if (teamOf[player.id] >= teamCount) teamOf[player.id] = -1;
  }

  return {
    players,
    teamOf,
    teamCount,
    teamNames:
      typeof stored.teamNames === "object" && stored.teamNames !== null
        ? (stored.teamNames as Record<number, string>)
        : {},
    nextId:
      typeof stored.nextId === "number" && stored.nextId > 0
        ? stored.nextId
        : 1,
  };
}

/**
 * Saves Divvy state in the vanilla `divvy:v1` format.
 *
 * The current workshop theme is written too (in the old spelling), purely
 * for rollback compatibility: theme choice itself is now workshop-wide
 * and owned by ThemeProvider.
 */
export function saveDivvyState(state: DivvyState, themeId: ThemeId): void {
  writeStoredJson(DIVVY_STORAGE_KEY, {
    players: state.players,
    teamOf: state.teamOf,
    teamCount: state.teamCount,
    teamNames: state.teamNames,
    nextId: state.nextId,
    theme: toLegacyDivvyThemeId(themeId),
  });
}

/** Removes Divvy's saved state. The workshop-wide theme is untouched. */
export function clearDivvyState(): void {
  removeStoredValue(DIVVY_STORAGE_KEY);
}
