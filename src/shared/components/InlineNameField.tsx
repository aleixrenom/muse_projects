import { useRef, useState, type KeyboardEvent } from "react";

/** Props for {@link InlineNameField}. */
export interface InlineNameFieldProps {
  /** Name the field starts with (selected, ready to type over). */
  initialValue: string;
  /** Placeholder shown when the field is empty. */
  placeholder: string;
  /** Accessible label, e.g. "Player name". */
  label: string;
  /** Longest name allowed. */
  maxLength?: number;
  /**
   * Called once with the trimmed name when editing finishes: Enter, or
   * tapping/clicking away. An empty string means "cleared" — callers
   * decide what that means (Divvy removes the player / restores "Team N").
   */
  onCommit: (name: string) => void;
  /** Called once when editing is cancelled with Escape. */
  onCancel: () => void;
}

/**
 * A text field that edits a name in place, inside a pill or label.
 *
 * Mobile safeguards, learned the hard way in Divvy:
 *   - the input is 16px (see divvy.css), so iOS does not auto-zoom on
 *     focus and fire a resize mid-edit;
 *   - committing is guarded so Enter followed by blur cannot commit twice.
 */
export function InlineNameField({
  initialValue,
  placeholder,
  label,
  maxLength = 40,
  onCommit,
  onCancel,
}: InlineNameFieldProps) {
  const [draft, setDraft] = useState(initialValue);
  // Once finished (commit or cancel), ignore any further blur/Enter.
  const finishedRef = useRef(false);

  const finish = (action: () => void) => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    action();
  };

  const commit = () => finish(() => onCommit(draft.trim()));
  const cancel = () => finish(onCancel);

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.preventDefault();
      commit();
    } else if (event.key === "Escape") {
      event.preventDefault();
      cancel();
    }
    event.stopPropagation();
  };

  return (
    <input
      type="text"
      value={draft}
      placeholder={placeholder}
      aria-label={label}
      maxLength={maxLength}
      autoComplete="off"
      autoFocus
      onFocus={(event) => event.target.select()}
      onChange={(event) => setDraft(event.target.value)}
      onKeyDown={handleKeyDown}
      onBlur={commit}
      onClick={(event) => event.stopPropagation()}
    />
  );
}
