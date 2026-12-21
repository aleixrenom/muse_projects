import { describe, expect, it } from "vitest";
import {
  benchMembers,
  clampTeamCount,
  emptyDivvyState,
  maxTeamsFor,
  shuffledTeamAssignment,
  teamDisplayName,
  teamMembers,
  type DivvyState,
} from "./divvyState";

/** A state with the given players, all on the bench, and team count. */
function stateWithPlayers(playerCount: number, teamCount: number): DivvyState {
  const players = Array.from({ length: playerCount }, (_, index) => ({
    id: index + 1,
    name: `Player ${index + 1}`,
  }));
  return {
    ...emptyDivvyState(),
    players,
    teamOf: Object.fromEntries(players.map((player) => [player.id, -1])),
    teamCount,
    nextId: playerCount + 1,
  };
}

/** Counts players per team in an assignment. */
function teamSizes(assignment: Record<number, number>, teamCount: number): number[] {
  const sizes = Array.from({ length: teamCount }, () => 0);
  for (const team of Object.values(assignment)) sizes[team] += 1;
  return sizes;
}

describe("team count limits", () => {
  it("allows at most players minus one team, never below two", () => {
    expect(maxTeamsFor(6)).toBe(5);
    expect(maxTeamsFor(2)).toBe(2);
    expect(maxTeamsFor(0)).toBe(2);
  });

  it("clamps a team count into the allowed range", () => {
    expect(clampTeamCount(9, 6)).toBe(5);
    expect(clampTeamCount(1, 6)).toBe(2);
    expect(clampTeamCount(3, 6)).toBe(3);
  });
});

describe("shuffling into teams", () => {
  it("assigns every player exactly once, bench included", () => {
    const state = stateWithPlayers(7, 3);
    const assignment = shuffledTeamAssignment(state, () => 0.42);
    expect(Object.keys(assignment)).toHaveLength(7);
    expect(Object.values(assignment).every((team) => team >= 0 && team < 3)).toBe(true);
  });

  it("deals even teams: sizes differ by at most one", () => {
    const assignment = shuffledTeamAssignment(stateWithPlayers(7, 3), () => 0.42);
    expect(teamSizes(assignment, 3).sort()).toEqual([2, 2, 3]);
    const even = shuffledTeamAssignment(stateWithPlayers(8, 4), () => 0.42);
    expect(teamSizes(even, 4)).toEqual([2, 2, 2, 2]);
  });

  it("is deterministic under an injected random source", () => {
    // Fisher–Yates with random() = 0 swaps each position with index 0,
    // rotating the order; dealing round-robin then gives this split.
    const assignment = shuffledTeamAssignment(stateWithPlayers(4, 2), () => 0);
    expect(assignment).toEqual({ 1: 1, 2: 0, 3: 1, 4: 0 });
  });

  it("does not mutate the state's player order", () => {
    const state = stateWithPlayers(5, 2);
    shuffledTeamAssignment(state, () => 0);
    expect(state.players.map((player) => player.id)).toEqual([1, 2, 3, 4, 5]);
  });
});

describe("team membership and names", () => {
  it("lists team members and bench separately", () => {
    const state = stateWithPlayers(3, 2);
    state.teamOf = { 1: 0, 2: -1, 3: 0 };
    expect(teamMembers(state, 0).map((player) => player.id)).toEqual([1, 3]);
    expect(benchMembers(state).map((player) => player.id)).toEqual([2]);
  });

  it("uses the custom team name, falling back to the default", () => {
    const state = stateWithPlayers(2, 2);
    expect(teamDisplayName(state, 1)).toBe("Team 2");
    state.teamNames = { 1: "Wolves" };
    expect(teamDisplayName(state, 1)).toBe("Wolves");
  });
});
