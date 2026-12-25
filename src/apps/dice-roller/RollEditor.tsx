import { useState } from "react";
import { makeRoll, type OutcomeType, type RollDefinition } from "./model";
import {
  formulaFor,
  rollOnce,
  type RollOutcome,
} from "./rollEngine";

/** Props for the roll editor modal. */
export interface RollEditorProps {
  /** The roll being edited, or null when creating a new one. */
  initial: RollDefinition | null;
  onSave: (roll: RollDefinition) => void;
  onCancel: () => void;
  /**
   * Structure actions for an existing roll, kept here so edit-mode
   * lines carry no inline controls. Each closes the editor.
   */
  onMove?: (direction: -1 | 1) => void;
  onDuplicate?: () => void;
  onDelete?: () => void;
}

/** Die sizes offered for total rolls. */
const DIE_FACES = [4, 6, 8, 10, 12, 20, 100];

/**
 * The easy roll editor: a plain form whose fields follow the outcome
 * type, with a live formula preview and a test roll that never enters
 * the session log. (The node-based editor remains a later idea.)
 */
export function RollEditor({
  initial,
  onSave,
  onCancel,
  onMove,
  onDuplicate,
  onDelete,
}: RollEditorProps) {
  const [draft, setDraft] = useState<RollDefinition>(
    () => initial ?? makeRoll("New roll", "total", { modifier: 0 }),
  );
  const [testOutcome, setTestOutcome] = useState<RollOutcome | null>(null);

  /** Updates one field of the draft roll. */
  function update(patch: Partial<RollDefinition>) {
    setDraft((current) => ({ ...current, ...patch }));
    setTestOutcome(null);
  }

  /** Parses a numeric input, keeping the draft within sane bounds. */
  function numberField(value: string, min: number, max: number): number {
    const parsed = Number.parseInt(value, 10);
    if (Number.isNaN(parsed)) return min;
    return Math.min(max, Math.max(min, parsed));
  }

  return (
    <div className="dr-modal-backdrop" role="presentation" onClick={onCancel}>
      <div
        className="dr-modal"
        role="dialog"
        aria-modal="true"
        aria-label={initial ? `Edit ${initial.name}` : "New roll"}
        onClick={(event) => event.stopPropagation()}
      >
        <h2>{initial ? "Edit roll" : "New roll"}</h2>

        <label className="dr-field">
          <span>Name</span>
          <input
            value={draft.name}
            onChange={(event) => update({ name: event.target.value })}
            autoFocus
          />
        </label>

        <label className="dr-field">
          <span>Outcome type</span>
          <select
            value={draft.type}
            onChange={(event) =>
              update({ type: event.target.value as OutcomeType })
            }
          >
            <option value="total">Total (D&D-style)</option>
            <option value="pool">Dice pool (Blades-style)</option>
            <option value="roll-under">Roll under (percentile)</option>
          </select>
        </label>

        {draft.type === "total" && (
          <>
            <div className="dr-field-row">
              <label className="dr-field">
                <span>Dice</span>
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={draft.diceCount}
                  onChange={(event) =>
                    update({ diceCount: numberField(event.target.value, 1, 100) })
                  }
                />
              </label>
              <label className="dr-field">
                <span>Die</span>
                <select
                  value={draft.dieFaces}
                  onChange={(event) =>
                    update({ dieFaces: Number(event.target.value) })
                  }
                >
                  {DIE_FACES.map((faces) => (
                    <option key={faces} value={faces}>
                      d{faces}
                    </option>
                  ))}
                </select>
              </label>
              <label className="dr-field">
                <span>Modifier</span>
                <input
                  type="number"
                  value={draft.modifier}
                  onChange={(event) =>
                    update({ modifier: numberField(event.target.value, -100, 100) })
                  }
                />
              </label>
            </div>
            <div className="dr-field-row">
              <label className="dr-field">
                <span>Keep</span>
                <select
                  value={draft.keep}
                  onChange={(event) =>
                    update({ keep: event.target.value as RollDefinition["keep"] })
                  }
                >
                  <option value="all">All dice</option>
                  <option value="highest">Highest</option>
                  <option value="lowest">Lowest</option>
                </select>
              </label>
              {draft.keep !== "all" && (
                <label className="dr-field">
                  <span>Keep how many</span>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={draft.keepCount}
                    onChange={(event) =>
                      update({ keepCount: numberField(event.target.value, 1, 100) })
                    }
                  />
                </label>
              )}
            </div>
          </>
        )}

        {draft.type === "pool" && (
          <label className="dr-field">
            <span>Pool size (d6s; 0 rolls two, keeps lowest)</span>
            <input
              type="number"
              min={0}
              max={20}
              value={draft.diceCount}
              onChange={(event) =>
                update({ diceCount: numberField(event.target.value, 0, 20) })
              }
            />
          </label>
        )}

        {draft.type === "roll-under" && (
          <label className="dr-field">
            <span>Target (roll this or under)</span>
            <input
              type="number"
              min={1}
              max={99}
              value={draft.target}
              onChange={(event) =>
                update({ target: numberField(event.target.value, 1, 99) })
              }
            />
          </label>
        )}

        <div className="dr-editor-preview">
          <span className="dr-line-formula">{formulaFor(draft)}</span>
          <button
            type="button"
            className="dr-quiet-button"
            onClick={() => setTestOutcome(rollOnce(draft))}
          >
            Test roll
          </button>
          {testOutcome && (
            <span>
              {testOutcome.display} — {testOutcome.breakdown} ({testOutcome.verdict})
            </span>
          )}
        </div>

        {initial && (onMove || onDuplicate || onDelete) && (
          <div className="dr-editor-structure" aria-label="Roll actions">
            {onMove && (
              <>
                <button type="button" className="dr-quiet-button" onClick={() => onMove(-1)}>
                  ↑ Move up
                </button>
                <button type="button" className="dr-quiet-button" onClick={() => onMove(1)}>
                  ↓ Move down
                </button>
              </>
            )}
            {onDuplicate && (
              <button type="button" className="dr-quiet-button" onClick={onDuplicate}>
                Duplicate
              </button>
            )}
            {onDelete && (
              <button
                type="button"
                className="dr-quiet-button dr-quiet-danger"
                onClick={onDelete}
              >
                Delete
              </button>
            )}
          </div>
        )}

        <div className="dr-modal-actions">
          <button type="button" className="dr-quiet-button" onClick={onCancel}>
            Cancel
          </button>
          <button
            type="button"
            className="dr-primary-button"
            disabled={draft.name.trim() === ""}
            onClick={() => onSave({ ...draft, name: draft.name.trim() })}
          >
            Save
          </button>
        </div>
      </div>
    </div>
  );
}
