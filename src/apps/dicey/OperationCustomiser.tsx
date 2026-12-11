import { Fragment, useEffect, useRef, useState } from "react";
import { CloseIcon, TrashIcon } from "../../shared/components/icons";
import {
  AVAILABLE_DICE,
  MAX_OPERATION_DICE,
  isLegalOperation,
  timerSecondsFor,
  type DieFaces,
} from "./operationDice";

/** Props for {@link OperationCustomiser}. */
interface OperationCustomiserProps {
  /** The operation currently in play; the draft starts as a copy. */
  currentDice: DieFaces[];
  /**
   * Called with the draft when the modal closes, however it closes.
   * The caller applies it only if it is legal and actually different;
   * an illegal draft (zero or one die) leaves the operation unchanged.
   */
  onClose: (draftDice: DieFaces[]) => void;
}

/**
 * Modal for customising Dicey's operation.
 *
 * The draft operation sits at the top labelled by die faces
 * ("d20 + d10"); tapping a die there removes it. Below, a keypad with
 * one button per die type appends that die, up to five. Clear wipes
 * the draft completely, no confirmation — there is barely anything to
 * lose. The draft shows in red while illegal (zero or one die).
 */
export function OperationCustomiser({
  currentDice,
  onClose,
}: OperationCustomiserProps) {
  const [draftDice, setDraftDice] = useState<DieFaces[]>([...currentDice]);
  const doneButtonRef = useRef<HTMLButtonElement | null>(null);
  const isLegal = isLegalOperation(draftDice);
  const isFull = draftDice.length >= MAX_OPERATION_DICE;

  // Start keyboard focus on Done; Escape closes like any other close.
  useEffect(() => {
    doneButtonRef.current?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose(draftDice);
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [draftDice, onClose]);

  /** Appends a die to the draft, unless it already has five. */
  const addDie = (faces: DieFaces) => {
    if (isFull) return;
    setDraftDice((previous) => [...previous, faces]);
  };

  /** Removes the die at one position in the draft. */
  const removeDieAt = (index: number) => {
    setDraftDice((previous) =>
      previous.filter((_, dieIndex) => dieIndex !== index),
    );
  };

  return (
    <div
      className="dicey-customiser-backdrop"
      onClick={() => onClose(draftDice)}
    >
      <div
        className="dicey-customiser"
        role="dialog"
        aria-modal="true"
        aria-label="Customise operation"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="dicey-customiser-header">
          <h2>Customise operation</h2>
          <button
            type="button"
            className="dicey-customiser-close"
            aria-label="Close"
            onClick={() => onClose(draftDice)}
          >
            <CloseIcon />
          </button>
        </div>

        <div
          className={`dicey-customiser-operation${isLegal ? "" : " illegal"}`}
          aria-live="polite"
        >
          {draftDice.length === 0 ? (
            <span className="dicey-customiser-empty">No dice</span>
          ) : (
            draftDice.map((faces, index) => (
              <Fragment key={index}>
                {index > 0 && (
                  <span className="dicey-customiser-plus">+</span>
                )}
                <button
                  type="button"
                  className="dicey-customiser-die"
                  aria-label={`Remove d${faces}`}
                  onClick={() => removeDieAt(index)}
                >
                  d{faces}
                </button>
              </Fragment>
            ))
          )}
        </div>
        <p className="dicey-customiser-hint">
          {isLegal
            ? `Tap a die to remove it · timer ${timerSecondsFor(draftDice)} seconds`
            : "Add at least two dice, or closing keeps the current operation"}
        </p>

        <div
          className="dicey-customiser-keypad"
          role="group"
          aria-label="Add a die"
        >
          {AVAILABLE_DICE.map((faces) => (
            <button
              key={faces}
              type="button"
              className="dicey-customiser-add"
              aria-label={`Add d${faces}`}
              disabled={isFull}
              onClick={() => addDie(faces)}
            >
              d{faces}
            </button>
          ))}
        </div>

        <div className="dicey-customiser-actions">
          <button
            type="button"
            className="dicey-customiser-clear"
            disabled={draftDice.length === 0}
            onClick={() => setDraftDice([])}
          >
            <TrashIcon />
            Clear
          </button>
          <button
            type="button"
            ref={doneButtonRef}
            className="dicey-customiser-done"
            onClick={() => onClose(draftDice)}
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
