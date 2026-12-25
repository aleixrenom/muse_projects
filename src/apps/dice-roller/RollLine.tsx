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
}

/**
 * One thin, stackable roll line: Roll button, name/formula/breakdown,
 * and the result box (right by default). Overlong names ellipsis and
 * reveal in full on hover or tap — tapping the name never rolls.
 * Crit/fumble are colouring only; the number stays centred.
 *
 * Edit mode keeps the exact same geometry: the Roll cap becomes an
 * Edit cap, the result cap becomes a chevron, and tapping anywhere on
 * the line opens the editor, where move/duplicate/delete live.
 */
export function RollLine({
  roll,
  outcome,
  editMode,
  resultSide,
  onRoll,
  onEdit,
}: RollLineProps) {
  const [nameRevealed, setNameRevealed] = useState(false);

  const actionCap = editMode ? (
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

  const resultCap = editMode ? (
    <button
      type="button"
      className="dr-result dr-result-edit"
      onClick={onEdit}
      aria-label={`Edit ${roll.name}`}
    >
      <span aria-hidden="true">›</span>
    </button>
  ) : (
    <div
      className={`dr-result dr-result-${outcome?.tone ?? "empty"}`}
      aria-label={outcome ? `Result ${outcome.display}, ${outcome.verdict}` : "Not rolled yet"}
    >
      {outcome ? outcome.display : "–"}
    </div>
  );

  return (
    <div className="dr-line">
      {resultSide === "left" ? resultCap : actionCap}
      <div
        className="dr-line-middle"
        onClick={editMode ? onEdit : undefined}
      >
        <button
          type="button"
          className="dr-line-name"
          title={roll.name}
          aria-expanded={editMode ? undefined : nameRevealed}
          onClick={(event) => {
            if (editMode) return; // The middle's click opens the editor.
            event.stopPropagation();
            setNameRevealed((shown) => !shown);
          }}
          onBlur={() => setNameRevealed(false)}
        >
          {roll.name}
        </button>
        {nameRevealed && !editMode && (
          <div className="dr-name-popover">{roll.name}</div>
        )}
        <div className="dr-line-detail">
          <span className="dr-line-formula">{formulaFor(roll)}</span>
          {!editMode && outcome && (
            <span className="dr-line-breakdown">{outcome.breakdown}</span>
          )}
        </div>
      </div>
      {resultSide === "left" ? actionCap : resultCap}
    </div>
  );
}
