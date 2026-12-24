import { useState } from "react";
import type { RollDefinition } from "./model";
import { formulaFor, type RollOutcome } from "./rollEngine";

/** Props for one roll line. */
export interface RollLineProps {
  roll: RollDefinition;
  /** Last outcome for this line, if it has been rolled this session. */
  outcome: RollOutcome | undefined;
  editMode: boolean;
  resultSide: "right" | "left";
  onRoll: () => void;
  onEdit: () => void;
  onMove: (direction: -1 | 1) => void;
  onDuplicate: () => void;
  onDelete: () => void;
}

/**
 * One thin, stackable roll line: Roll button, name/formula/breakdown,
 * and the result box (right by default). Overlong names ellipsis and
 * reveal in full on hover or tap — tapping the name never rolls.
 * Crit/fumble are colouring only; the number stays centred.
 */
export function RollLine({
  roll,
  outcome,
  editMode,
  resultSide,
  onRoll,
  onEdit,
  onMove,
  onDuplicate,
  onDelete,
}: RollLineProps) {
  const [nameRevealed, setNameRevealed] = useState(false);

  const actionButton = editMode ? (
    <button
      type="button"
      className="dr-line-action dr-line-action-edit"
      onClick={onEdit}
      aria-label={`Edit ${roll.name}`}
    >
      Edit
    </button>
  ) : (
    <button
      type="button"
      className="dr-line-action"
      onPointerDown={(event) => {
        event.preventDefault();
        onRoll();
      }}
      aria-label={`Roll ${roll.name}`}
    >
      Roll
    </button>
  );

  const resultBox = (
    <div
      className={`dr-result dr-result-${outcome?.tone ?? "empty"}`}
      aria-label={outcome ? `Result ${outcome.display}, ${outcome.verdict}` : "Not rolled yet"}
    >
      {outcome ? outcome.display : "–"}
    </div>
  );

  return (
    <div className="dr-line">
      {resultSide === "left" ? resultBox : actionButton}
      <div className="dr-line-middle">
        <button
          type="button"
          className="dr-line-name"
          title={roll.name}
          aria-expanded={nameRevealed}
          onClick={() => setNameRevealed((shown) => !shown)}
          onBlur={() => setNameRevealed(false)}
        >
          {roll.name}
        </button>
        {nameRevealed && <div className="dr-name-popover">{roll.name}</div>}
        {editMode ? (
          <div className="dr-line-edit-controls">
            <span className="dr-line-formula">{formulaFor(roll)}</span>
            <button type="button" onClick={() => onMove(-1)} aria-label={`Move ${roll.name} up`}>↑</button>
            <button type="button" onClick={() => onMove(1)} aria-label={`Move ${roll.name} down`}>↓</button>
            <button type="button" onClick={onDuplicate} aria-label={`Duplicate ${roll.name}`}>⧉</button>
            <button type="button" onClick={onDelete} aria-label={`Delete ${roll.name}`}>✕</button>
          </div>
        ) : (
          <div className="dr-line-detail">
            <span className="dr-line-formula">{formulaFor(roll)}</span>
            {outcome && <span className="dr-line-breakdown">{outcome.breakdown}</span>}
          </div>
        )}
      </div>
      {resultSide === "left" ? actionButton : resultBox}
    </div>
  );
}
