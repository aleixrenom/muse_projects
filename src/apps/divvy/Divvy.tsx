import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent,
} from "react";
import { AppHeader } from "../../shared/components/AppHeader";
import { InlineNameField } from "../../shared/components/InlineNameField";
import { Pill } from "../../shared/components/Pill";
import {
  MinusIcon,
  PlusIcon,
  ShuffleIcon,
  TrashIcon,
} from "../../shared/components/icons";
import { useTheme } from "../../shared/theme/ThemeProvider";
import {
  BENCH_COLOR,
  MIN_TEAMS,
  TEAM_COLORS,
  benchMembers,
  clampTeamCount,
  clearDivvyState,
  defaultTeamName,
  emptyDivvyState,
  loadDivvyState,
  maxTeamsFor,
  saveDivvyState,
  shuffledTeamAssignment,
  teamColumnsFor,
  teamDisplayName,
  teamMembers,
  type DivvyState,
  type Player,
} from "./divvyState";
import "./divvy.css";

/**
 * Divvy: randomly divide a list of players into even teams.
 *
 * Layout, top to bottom: the thin app header bar; a controls row with the
 * team-count stepper on the left and Shuffle on the right; the big teams
 * box, divided into evenly distributed sections; and the shallower bench
 * box for teamless players, with a + button at its far left and the round
 * reset button to its right.
 *
 * Players and team names are renamed by tapping them. Everything is saved
 * to localStorage (see divvyState.ts) and restored on the next visit.
 */
export function Divvy() {
  const { themeId } = useTheme();
  const [state, setState] = useState<DivvyState>(loadDivvyState);
  const [editingPlayerId, setEditingPlayerId] = useState<number | null>(null);
  const [editingTeamIndex, setEditingTeamIndex] = useState<number | null>(null);
  const [resetDialogOpen, setResetDialogOpen] = useState(false);
  const wideLayout = useWideLayout();

  // Pill elements by player id, for the shuffle slide animation.
  const pillElementsRef = useRef(new Map<number, HTMLElement>());
  // Pill positions captured just before a shuffle, consumed after render.
  const flipStartRectsRef = useRef<Map<number, DOMRect> | null>(null);

  // Persist every committed change (and keep the stored theme current).
  useEffect(() => {
    saveDivvyState(state, themeId);
  }, [state, themeId]);

  // After a shuffle renders, slide each pill from its old spot to its new one.
  useLayoutEffect(() => {
    const startRects = flipStartRectsRef.current;
    if (startRects === null) return;
    flipStartRectsRef.current = null;
    slidePillsFrom(startRects, pillElementsRef.current);
  }, [state.teamOf]);

  const maxTeams = maxTeamsFor(state.players.length);

  /** Registers a pill element so the shuffle animation can find it. */
  const registerPillElement = (playerId: number) => (element: HTMLElement | null) => {
    if (element === null) pillElementsRef.current.delete(playerId);
    else pillElementsRef.current.set(playerId, element);
  };

  /* ---------------- Team count ---------------- */

  /**
   * Changes the team count, sending players from teams that no longer
   * exist back to the bench.
   */
  const changeTeamCount = (nextTeamCount: number) => {
    setState((previous) => {
      const teamOf = { ...previous.teamOf };
      for (const player of previous.players) {
        if (teamOf[player.id] >= nextTeamCount) teamOf[player.id] = -1;
      }
      return { ...previous, teamCount: nextTeamCount, teamOf };
    });
  };

  /* ---------------- Player editing ---------------- */

  /** Adds a blank player to the bench and immediately edits its name. */
  const addPlayer = () => {
    const newPlayer: Player = { id: state.nextId, name: "" };
    setState((previous) => ({
      ...previous,
      players: [...previous.players, newPlayer],
      teamOf: { ...previous.teamOf, [newPlayer.id]: -1 },
      nextId: previous.nextId + 1,
    }));
    setEditingTeamIndex(null);
    setEditingPlayerId(newPlayer.id);
  };

  /**
   * Finishes renaming a player. Clearing the name removes the player,
   * and the team count is clamped if that lowers the maximum.
   */
  const commitPlayerName = (playerId: number, name: string) => {
    setEditingPlayerId(null);
    setState((previous) => {
      if (name === "") {
        const players = previous.players.filter((p) => p.id !== playerId);
        const teamOf = { ...previous.teamOf };
        delete teamOf[playerId];
        const teamCount = clampTeamCount(previous.teamCount, players.length);
        for (const player of players) {
          if (teamOf[player.id] >= teamCount) teamOf[player.id] = -1;
        }
        return { ...previous, players, teamOf, teamCount };
      }
      return {
        ...previous,
        players: previous.players.map((player) =>
          player.id === playerId ? { ...player, name } : player,
        ),
      };
    });
  };

  /** Cancels renaming; a brand-new player cancelled before naming is dropped. */
  const cancelPlayerName = (playerId: number) => {
    setEditingPlayerId(null);
    setState((previous) => {
      const player = previous.players.find((p) => p.id === playerId);
      if (player === undefined || player.name !== "") return previous;
      const teamOf = { ...previous.teamOf };
      delete teamOf[playerId];
      return {
        ...previous,
        players: previous.players.filter((p) => p.id !== playerId),
        teamOf,
      };
    });
  };

  const startEditingPlayer = (playerId: number) => {
    setEditingTeamIndex(null);
    setEditingPlayerId(playerId);
  };

  /* ---------------- Team renaming ---------------- */

  /**
   * Finishes renaming a team. Clearing the name (or typing the default)
   * restores "Team N".
   */
  const commitTeamName = (teamIndex: number, name: string) => {
    setEditingTeamIndex(null);
    setState((previous) => {
      const teamNames = { ...previous.teamNames };
      if (name === "" || name === defaultTeamName(teamIndex)) {
        delete teamNames[teamIndex];
      } else {
        teamNames[teamIndex] = name;
      }
      return { ...previous, teamNames };
    });
  };

  const startEditingTeam = (teamIndex: number) => {
    setEditingPlayerId(null);
    setEditingTeamIndex(teamIndex);
  };

  /* ---------------- Shuffle ---------------- */

  /**
   * Shuffles all players evenly into random teams, wherever they sit.
   *
   * Pill positions are captured first so the layout effect above can
   * slide each pill from its old spot to its new one (FLIP animation).
   * Skipped entirely when the user prefers reduced motion.
   */
  const shufflePlayers = () => {
    if (state.players.length < 2) return;
    setEditingPlayerId(null);
    setEditingTeamIndex(null);

    const prefersReducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    if (!prefersReducedMotion) {
      const startRects = new Map<number, DOMRect>();
      for (const [playerId, element] of pillElementsRef.current) {
        startRects.set(playerId, element.getBoundingClientRect());
      }
      flipStartRectsRef.current = startRects;
    }
    setState((previous) => ({
      ...previous,
      teamOf: shuffledTeamAssignment(previous),
    }));
  };

  /* ---------------- Reset ---------------- */

  /**
   * Wipes Divvy back to its clean slate: no players, two teams, default
   * team names. The workshop-wide theme is deliberately kept — it belongs
   * to the whole Workshop now, not just Divvy.
   */
  const resetEverything = () => {
    clearDivvyState();
    setEditingPlayerId(null);
    setEditingTeamIndex(null);
    setResetDialogOpen(false);
    setState(emptyDivvyState());
  };

  /* ---------------- Rendering ---------------- */

  const renderPlayerPill = (player: Player, color: string) => {
    if (editingPlayerId === player.id) {
      return (
        <div
          key={player.id}
          className="ws-pill pill-editing"
          style={{ "--tc": color } as CSSProperties}
        >
          <InlineNameField
            initialValue={player.name}
            placeholder="Player name"
            label="Player name"
            onCommit={(name) => commitPlayerName(player.id, name)}
            onCancel={() => cancelPlayerName(player.id)}
          />
        </div>
      );
    }
    return (
      <Pill
        key={player.id}
        ref={registerPillElement(player.id)}
        color={color}
        label={`Rename ${player.name}`}
        title="Tap to rename"
        onActivate={() => startEditingPlayer(player.id)}
      >
        <span className="pill-name">{player.name}</span>
      </Pill>
    );
  };

  const bench = benchMembers(state);
  const teamIndexes = Array.from({ length: state.teamCount }, (_, i) => i);

  return (
    <div className="divvy-page">
      <div className="blob blob-a" aria-hidden="true" />
      <div className="blob blob-b" aria-hidden="true" />
      <div className="blob blob-c" aria-hidden="true" />

      <AppHeader appName="Divvy" />

      <main>
        <div className="controls">
          <div className="stepper" role="group" aria-label="Number of teams">
            <button
              className="step-btn"
              type="button"
              aria-label="Fewer teams"
              disabled={state.teamCount <= MIN_TEAMS}
              onClick={() => changeTeamCount(state.teamCount - 1)}
            >
              <MinusIcon />
            </button>
            <div className="step-count" aria-live="polite">
              <span className="num">{state.teamCount}</span>
              <span className="lbl">teams</span>
            </div>
            <button
              className="step-btn"
              type="button"
              aria-label="More teams"
              disabled={state.teamCount >= maxTeams}
              onClick={() => changeTeamCount(state.teamCount + 1)}
            >
              <PlusIcon />
            </button>
          </div>

          <button
            className="shuffle-btn"
            type="button"
            disabled={state.players.length < 2}
            onClick={shufflePlayers}
          >
            <ShuffleIcon />
            Shuffle
          </button>
        </div>

        <section
          className="panel teams"
          aria-label="Teams"
          style={{
            gridTemplateColumns: `repeat(${teamColumnsFor(state.teamCount, wideLayout)}, 1fr)`,
          }}
        >
          {teamIndexes.map((teamIndex) => (
            <TeamSection
              key={teamIndex}
              color={TEAM_COLORS[teamIndex % TEAM_COLORS.length]}
              name={teamDisplayName(state, teamIndex)}
              defaultName={defaultTeamName(teamIndex)}
              members={teamMembers(state, teamIndex)}
              editing={editingTeamIndex === teamIndex}
              onStartEditingName={() => startEditingTeam(teamIndex)}
              onCommitName={(name) => commitTeamName(teamIndex, name)}
              onCancelEditingName={() => setEditingTeamIndex(null)}
              renderPlayerPill={renderPlayerPill}
            />
          ))}
        </section>

        <div className="bench-row">
          <section className="panel bench" aria-label="Players waiting for a team">
            <button
              className="add-btn"
              type="button"
              aria-label="Add a player"
              onClick={addPlayer}
            >
              <PlusIcon />
            </button>
            <div className="bench-pills">
              {bench.length === 0 && state.players.length === 0 ? (
                <span className="bench-hint">Tap + to add players</span>
              ) : (
                bench.map((player) => renderPlayerPill(player, BENCH_COLOR))
              )}
            </div>
          </section>
          <button
            className="reset-btn"
            type="button"
            aria-label="Reset everything"
            title="Reset everything"
            onClick={() => setResetDialogOpen(true)}
          >
            <TrashIcon />
          </button>
        </div>
      </main>

      {resetDialogOpen && (
        <ResetDialog
          onCancel={() => setResetDialogOpen(false)}
          onConfirm={resetEverything}
        />
      )}
    </div>
  );
}

/**
 * Whether the layout is wide (at least 560px).
 *
 * Only the teams-box column count depends on width, and this only changes
 * when the wide/narrow layout actually flips. Height-only resizes — the
 * mobile keyboard opening and closing fires those — never re-render, so
 * they cannot destroy an in-progress name edit.
 */
function useWideLayout(): boolean {
  const [wideLayout, setWideLayout] = useState(
    () => window.matchMedia("(min-width: 560px)").matches,
  );
  useEffect(() => {
    const query = window.matchMedia("(min-width: 560px)");
    const update = () => setWideLayout(query.matches);
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return wideLayout;
}

/**
 * Slides pills from their pre-shuffle positions to their new ones.
 *
 * FLIP technique: positions were measured before the shuffle rendered
 * ("first"), the new layout is measured now ("last"), and each pill is
 * animated from the offset between the two back to rest, staggered by
 * a few milliseconds per pill. Uses the Web Animations API so no inline
 * styles are left behind afterwards.
 */
function slidePillsFrom(
  startRects: Map<number, DOMRect>,
  pillElements: Map<number, HTMLElement>,
): void {
  let staggerIndex = 0;
  for (const [playerId, element] of pillElements) {
    const start = startRects.get(playerId);
    if (start === undefined) continue;
    const end = element.getBoundingClientRect();
    const deltaX = start.left - end.left;
    const deltaY = start.top - end.top;
    if (deltaX === 0 && deltaY === 0) continue;
    element.animate(
      [
        { transform: `translate(${deltaX}px, ${deltaY}px)` },
        { transform: "translate(0, 0)" },
      ],
      {
        duration: 500,
        delay: Math.min(staggerIndex * 28, 220),
        easing: "cubic-bezier(0.22, 1, 0.36, 1)",
        fill: "backwards",
      },
    );
    staggerIndex += 1;
  }
}

/** Props for {@link TeamSection}. */
interface TeamSectionProps {
  color: string;
  name: string;
  defaultName: string;
  members: Player[];
  editing: boolean;
  onStartEditingName: () => void;
  onCommitName: (name: string) => void;
  onCancelEditingName: () => void;
  renderPlayerPill: (player: Player, color: string) => React.ReactNode;
}

/** One team's section inside the teams box: colour dot, name, count, pills. */
function TeamSection({
  color,
  name,
  defaultName,
  members,
  editing,
  onStartEditingName,
  onCommitName,
  onCancelEditingName,
  renderPlayerPill,
}: TeamSectionProps) {
  const startEditingOnKey = (event: KeyboardEvent) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onStartEditingName();
    }
  };

  return (
    <div className="team" style={{ "--tc": color } as CSSProperties}>
      <div className="team-head">
        <span className="team-dot" />
        {editing ? (
          <span className="team-name editing">
            <InlineNameField
              initialValue={name}
              placeholder={defaultName}
              label="Team name"
              onCommit={onCommitName}
              onCancel={onCancelEditingName}
            />
          </span>
        ) : (
          <span
            className="team-name"
            role="button"
            tabIndex={0}
            aria-label={`Rename ${name}`}
            title="Tap to rename team"
            onClick={onStartEditingName}
            onKeyDown={startEditingOnKey}
          >
            {name}
          </span>
        )}
        <span className="team-count">{members.length}</span>
      </div>
      <div className="team-pills">
        {members.length === 0 ? (
          <span className="team-empty">Waiting for players…</span>
        ) : (
          members.map((player) => renderPlayerPill(player, color))
        )}
      </div>
    </div>
  );
}

/** Props for {@link ResetDialog}. */
interface ResetDialogProps {
  onCancel: () => void;
  onConfirm: () => void;
}

/**
 * Confirmation for Reset all — wiping is destructive, so it always asks
 * first. Note the theme stays: it is workshop-wide now, not Divvy's alone.
 */
function ResetDialog({ onCancel, onConfirm }: ResetDialogProps) {
  const cancelButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    cancelButtonRef.current?.focus();
    const closeOnEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") onCancel();
    };
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [onCancel]);

  const closeOnBackdropClick = (event: MouseEvent) => {
    if (event.target === event.currentTarget) onCancel();
  };

  return (
    <div className="modal-overlay open" onClick={closeOnBackdropClick}>
      <div
        className="modal"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="resetTitle"
        aria-describedby="resetText"
      >
        <h2 className="modal-title" id="resetTitle">
          Reset everything?
        </h2>
        <p className="modal-text" id="resetText">
          This removes all players and team names, and puts Divvy back to a
          clean slate. Your theme stays. It can&rsquo;t be undone.
        </p>
        <div className="modal-actions">
          <button
            ref={cancelButtonRef}
            className="modal-btn cancel"
            type="button"
            onClick={onCancel}
          >
            Cancel
          </button>
          <button className="modal-btn confirm" type="button" onClick={onConfirm}>
            Reset all
          </button>
        </div>
      </div>
    </div>
  );
}
