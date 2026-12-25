import { useState, type CSSProperties, type PointerEvent } from "react";
import type { RollDefinition } from "./model";
import { formulaFor, type RollOutcome } from "./rollEngine";

/** Pointer/keyboard wiring for the edit-mode drag handle. */
export interface DragHandleProps {
  label: string;
  /** True while this line is pressed or being dragged. */
  pressed: boolean;
  onPointerDown: (event: PointerEvent<HTMLButtonElement>) => void;
  onPointerMove: (event: PointerEvent<HTMLButtonElement>) => void;
  onPointerUp: () => void;
  onPointerCancel: () => void;
  onKeyDown: (event: React.KeyboardEvent) => void;
  onClick: () => void;
}

/** Props for one roll line. */
export interface RollLineProps {
  roll: RollDefinition;
  /** Last outcome for this line, if it has been rolled this session. */
  outcome: RollOutcome | undefined;
  editMode: boolean;
  resultSide: "right" | "left";
  onRoll: () => void;
  onEdit: () => void;
  /** Edit-mode drag handle replacing the action cap, when present. */
  dragHandle?: DragHandleProps;
  /** Transform applied while dragging or shifting out of the way. */
  lineStyle?: CSSProperties;
  lineClassName?: string;
}

/** Six-dot grip shown on the edit-mode drag handle. */
function GripIcon() {
  return (
    <svg width="14" height="22" viewBox="0 0 14 22" aria-hidden="true">
      {[3, 11, 19].map((cy) =>
        [3.5, 10.5].map((cx) => (
          <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="1.9" fill="currentColor" />
        )),
      )}
    </svg>
  );
}

/**
 * One thin, stackable roll line: Roll button, name/formula/breakdown,
 * and the result box (right by default). Overlong names ellipsis and
 * reveal in full on hover or tap — tapping the name never rolls.
 * Crit/fumble are colouring only; the number stays centred.
 *
 * Edit mode keeps the exact same geometry: the Roll cap becomes a
 * drag handle for reordering within the group, the result cap becomes
 * a chevron, and tapping the line opens the editor, where
 * duplicate/delete live.
 */
export function RollLine({
  roll,
  outcome,
  editMode,
  resultSide,
  onRoll,
  onEdit,
  dragHandle,
  lineStyle,
  lineClassName,
}: RollLineProps) {
  const [nameRevealed, setNameRevealed] = useState(false);

  const actionCap = editMode && dragHandle ? (
    <button
      type="button"
      className={`dr-line-action dr-drag-handle${dragHandle.pressed ? " dr-drag-handle-pressed" : ""}`}
      aria-label={dragHandle.label}
      onPointerDown={dragHandle.onPointerDown}
      onPointerMove={dragHandle.onPointerMove}
      onPointerUp={dragHandle.onPointerUp}
      onPointerCancel={dragHandle.onPointerCancel}
      onKeyDown={dragHandle.onKeyDown}
      onClick={dragHandle.onClick}
      onContextMenu={(event) => event.preventDefault()}
    >
      <GripIcon />
    </button>
  ) : editMode ? (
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
    <div className={`dr-line${lineClassName ? ` ${lineClassName}` : ""}`} style={lineStyle}>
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
