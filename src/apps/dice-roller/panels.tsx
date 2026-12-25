import { useRef, useState, type ReactNode } from "react";
import type { DiceRollerSettings } from "./model";
import type { RollOutcome } from "./rollEngine";

/**
 * The Dice roller's secondary surfaces — session log, Display & data
 * settings, and category/group structure editing — as opaque modals,
 * so the main screen stays just tabs, groups, and roll lines.
 */

/** One entry in the session roll log. */
export interface LogEntry {
  id: string;
  time: string;
  rollName: string;
  outcome: RollOutcome;
}

/** Shared modal shell: backdrop click cancels, panel clicks do not. */
function Modal({
  label,
  onClose,
  children,
}: {
  label: string;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <div className="dr-modal-backdrop" role="presentation" onClick={onClose}>
      <div
        className="dr-modal"
        role="dialog"
        aria-modal="true"
        aria-label={label}
        onClick={(event) => event.stopPropagation()}
      >
        {children}
      </div>
    </div>
  );
}

/** Session roll log, newest first, with a clear action. */
export function LogModal({
  log,
  onClear,
  onClose,
}: {
  log: LogEntry[];
  onClear: () => void;
  onClose: () => void;
}) {
  return (
    <Modal label="Session log" onClose={onClose}>
      <div className="dr-modal-header">
        <h2>Session log</h2>
        {log.length > 0 && (
          <button type="button" className="dr-quiet-button" onClick={onClear}>
            Clear
          </button>
        )}
      </div>
      {log.length === 0 ? (
        <p className="dr-muted">No rolls yet this session.</p>
      ) : (
        <ul className="dr-log-list">
          {log.map((entry) => (
            <li key={entry.id}>
              <span className="dr-log-time">{entry.time}</span>
              <span className="dr-log-name">{entry.rollName}</span>
              <strong className={`dr-log-result dr-result-${entry.outcome.tone}`}>
                {entry.outcome.display}
              </strong>
              <span className="dr-log-detail">
                {entry.outcome.formula} · {entry.outcome.breakdown} ·{" "}
                {entry.outcome.verdict}
              </span>
            </li>
          ))}
        </ul>
      )}
      <div className="dr-modal-actions">
        <button type="button" className="dr-primary-button" onClick={onClose}>
          Done
        </button>
      </div>
    </Modal>
  );
}

/** A two-choice segmented control for one display setting. */
function SettingChoice<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <div className="dr-setting-row">
      <span>{label}</span>
      <div className="dr-segmented" role="group" aria-label={label}>
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={value === option.value}
            className={value === option.value ? "dr-segment-on" : ""}
            onClick={() => onChange(option.value)}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/**
 * Display & data: result side and density always; export, import, and
 * reset only in edit mode, where configuration belongs.
 */
export function SettingsModal({
  settings,
  editMode,
  onSettingsChange,
  onExport,
  onImport,
  onReset,
  onClose,
}: {
  settings: DiceRollerSettings;
  editMode: boolean;
  onSettingsChange: (settings: DiceRollerSettings) => void;
  onExport: () => void;
  onImport: (file: File) => void;
  onReset: () => void;
  onClose: () => void;
}) {
  const importRef = useRef<HTMLInputElement>(null);
  return (
    <Modal label="Display and data" onClose={onClose}>
      <h2>Display &amp; data</h2>
      <SettingChoice
        label="Result"
        value={settings.resultSide}
        options={[
          { value: "left", label: "Left" },
          { value: "right", label: "Right" },
        ]}
        onChange={(resultSide) => onSettingsChange({ ...settings, resultSide })}
      />
      <SettingChoice
        label="Density"
        value={settings.density}
        options={[
          { value: "comfortable", label: "Comfortable" },
          { value: "compact", label: "Compact" },
        ]}
        onChange={(density) => onSettingsChange({ ...settings, density })}
      />
      {editMode && (
        <div className="dr-settings-data">
          <button type="button" className="dr-quiet-button" onClick={onExport}>
            Export setup (JSON)
          </button>
          <button
            type="button"
            className="dr-quiet-button"
            onClick={() => importRef.current?.click()}
          >
            Import setup (JSON)
          </button>
          <input
            ref={importRef}
            type="file"
            accept="application/json"
            hidden
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) onImport(file);
              event.target.value = "";
            }}
          />
          <button
            type="button"
            className="dr-quiet-button dr-quiet-danger"
            onClick={onReset}
          >
            Reset to examples
          </button>
        </div>
      )}
      <div className="dr-modal-actions">
        <button type="button" className="dr-primary-button" onClick={onClose}>
          Done
        </button>
      </div>
    </Modal>
  );
}

/**
 * Category/group structure editor: rename, reorder, delete — and, for
 * categories, add another — behind one tap on the name, so edit mode
 * needs no inline control clusters.
 */
export function StructureEditor({
  kind,
  initialName,
  onSave,
  onMove,
  onDelete,
  onAddCategory,
  onCancel,
}: {
  kind: "category" | "group";
  initialName: string;
  onSave: (name: string) => void;
  onMove: (direction: -1 | 1) => void;
  onDelete: () => void;
  /** Categories only: add a new category after this one. */
  onAddCategory?: () => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(initialName);
  const title = kind === "category" ? "Edit category" : "Edit group";
  return (
    <Modal label={title} onClose={onCancel}>
      <h2>{title}</h2>
      <label className="dr-field">
        <span>Name</span>
        <input
          value={name}
          autoFocus
          onChange={(event) => setName(event.target.value)}
        />
      </label>
      <div className="dr-editor-structure" aria-label={`${title} actions`}>
        <button type="button" className="dr-quiet-button" onClick={() => onMove(-1)}>
          {kind === "category" ? "← Move left" : "↑ Move up"}
        </button>
        <button type="button" className="dr-quiet-button" onClick={() => onMove(1)}>
          {kind === "category" ? "→ Move right" : "↓ Move down"}
        </button>
        {onAddCategory && (
          <button type="button" className="dr-quiet-button" onClick={onAddCategory}>
            + Add category
          </button>
        )}
        <button
          type="button"
          className="dr-quiet-button dr-quiet-danger"
          onClick={onDelete}
        >
          Delete
        </button>
      </div>
      <div className="dr-modal-actions">
        <button type="button" className="dr-quiet-button" onClick={onCancel}>
          Cancel
        </button>
        <button
          type="button"
          className="dr-primary-button"
          disabled={name.trim() === ""}
          onClick={() => onSave(name.trim())}
        >
          Save
        </button>
      </div>
    </Modal>
  );
}
