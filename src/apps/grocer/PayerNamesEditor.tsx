import { useEffect, useRef, useState, type FormEvent } from "react";
import { CloseIcon } from "../../shared/components/icons";
import { IconButton } from "../../shared/components/IconButton";
import {
  PAYER_NAMES_UNAVAILABLE_MESSAGE,
  groupPayerNames,
  removePayerName,
  removePayerNumber,
  savePayerName,
  validatePayerName,
  type PayerNameMapping,
} from "./payerNames";

/**
 * Who-paid name editor: map loyalty member numbers to names, in a
 * centred opaque modal (same dismiss pattern as top products).
 * Several numbers can share a name; a number belongs to one name,
 * so adding a number that already has a name asks before moving
 * it. Changes save immediately and the dashboard relabels behind
 * the modal.
 */

interface PayerNamesEditorProps {
  open: boolean;
  userId: string;
  mappings: PayerNameMapping[];
  /** False before migration 0006 has been run in Supabase. */
  available: boolean;
  /** Called after any change so the dashboard refetches names. */
  onChanged: () => void;
  onClose: () => void;
}

/** A save waiting on the user confirming a number moves names. */
interface PendingMove {
  name: string;
  memberLast4: string;
  currentName: string;
}

export function PayerNamesEditor({
  open,
  userId,
  mappings,
  available,
  onChanged,
  onClose,
}: PayerNamesEditorProps) {
  // The modal stays mounted while it fades out, then unmounts.
  const [mounted, setMounted] = useState(open);
  const [shown, setShown] = useState(false);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const [newName, setNewName] = useState("");
  const [newNumber, setNewNumber] = useState("");
  // Extra-number inputs, keyed by the name they add to.
  const [extraNumbers, setExtraNumbers] = useState<Record<string, string>>({});
  const [pendingMove, setPendingMove] = useState<PendingMove | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setMounted(true);
      const frame = requestAnimationFrame(() =>
        requestAnimationFrame(() => setShown(true)),
      );
      return () => cancelAnimationFrame(frame);
    }
    setShown(false);
    const timer = window.setTimeout(() => setMounted(false), 320);
    return () => window.clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    closeButtonRef.current?.focus();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [open, onClose]);

  if (!mounted) return null;

  const groups = groupPayerNames(mappings);

  /** Runs a write, then refreshes the dashboard's names. */
  const runWrite = async (write: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await write();
      onChanged();
    } catch (writeError) {
      setError(
        writeError instanceof Error
          ? writeError.message
          : "Saving failed. Try again.",
      );
    } finally {
      setBusy(false);
    }
  };

  /**
   * Adds a number to a name, asking first when the number already
   * belongs to a different name (it would move, not duplicate).
   */
  const addNumber = (name: string, memberLast4: string, clear: () => void) => {
    const validated = validatePayerName(name, memberLast4);
    if ("error" in validated) {
      setError(validated.error);
      return;
    }
    const existing = mappings.find(
      (mapping) => mapping.memberLast4 === validated.memberLast4,
    );
    if (existing !== undefined && existing.name !== validated.name) {
      setPendingMove({
        name: validated.name,
        memberLast4: validated.memberLast4,
        currentName: existing.name,
      });
      clear();
      return;
    }
    clear();
    void runWrite(() => savePayerName(userId, validated));
  };

  const handleAddName = (event: FormEvent) => {
    event.preventDefault();
    addNumber(newName, newNumber, () => {
      setNewName("");
      setNewNumber("");
    });
  };

  return (
    <>
      <div
        className={`grocer-options-backdrop${shown ? " show" : ""}`}
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        className={`grocer-top-products-modal grocer-payer-names-modal${shown ? " show" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="grocer-payer-names-title"
      >
        <div className="grocer-options-head">
          <h2 id="grocer-payer-names-title">Who paid names</h2>
          <IconButton
            ref={closeButtonRef}
            label="Close who paid names"
            className="grocer-options-close"
            onClick={onClose}
          >
            <CloseIcon />
          </IconButton>
        </div>
        <div className="grocer-top-products-scroll">
          {!available ? (
            <p className="grocer-note">{PAYER_NAMES_UNAVAILABLE_MESSAGE}</p>
          ) : (
            <>
              <p className="grocer-note">
                Give each payment card number a name. Several numbers can
                share one name; their spending adds up under it.
              </p>

              {groups.length === 0 && (
                <p className="grocer-note">No names yet — add the first below.</p>
              )}
              {groups.map((group) => (
                <section
                  key={group.name}
                  className="grocer-payer-name-group"
                  aria-label={`Numbers for ${group.name}`}
                >
                  <div className="grocer-payer-name-head">
                    <h3>{group.name}</h3>
                    <button
                      type="button"
                      className="grocer-payer-name-remove"
                      disabled={busy}
                      onClick={() =>
                        void runWrite(() => removePayerName(userId, group.name))
                      }
                    >
                      Remove name
                    </button>
                  </div>
                  <ul className="grocer-payer-number-chips">
                    {group.numbers.map((number) => (
                      <li key={number} className="grocer-payer-number-chip">
                        <span>••{number}</span>
                        <button
                          type="button"
                          aria-label={`Remove number ${number} from ${group.name}`}
                          disabled={busy}
                          onClick={() =>
                            void runWrite(() =>
                              removePayerNumber(userId, number),
                            )
                          }
                        >
                          ×
                        </button>
                      </li>
                    ))}
                  </ul>
                  <form
                    className="grocer-payer-add-number"
                    onSubmit={(event) => {
                      event.preventDefault();
                      addNumber(group.name, extraNumbers[group.name] ?? "", () =>
                        setExtraNumbers((current) => ({
                          ...current,
                          [group.name]: "",
                        })),
                      );
                    }}
                  >
                    <label className="sr-only" htmlFor={`payer-add-${group.name}`}>
                      Add a number for {group.name}
                    </label>
                    <input
                      id={`payer-add-${group.name}`}
                      className="grocer-input grocer-payer-number-input"
                      inputMode="numeric"
                      autoComplete="off"
                      maxLength={4}
                      placeholder="1234"
                      value={extraNumbers[group.name] ?? ""}
                      onChange={(event) =>
                        setExtraNumbers((current) => ({
                          ...current,
                          [group.name]: event.target.value.replace(/\D/g, ""),
                        }))
                      }
                    />
                    <button
                      type="submit"
                      className="grocer-button grocer-button-secondary grocer-payer-add-button"
                      disabled={busy}
                    >
                      Add number
                    </button>
                  </form>
                </section>
              ))}

              {pendingMove !== null && (
                <div className="grocer-warning" role="alert">
                  <p>
                    ••{pendingMove.memberLast4} is currently{" "}
                    {pendingMove.currentName}. Move it to {pendingMove.name}?
                    Past spending follows the number.
                  </p>
                  <div className="grocer-confirm-actions">
                    <button
                      type="button"
                      className="grocer-button"
                      disabled={busy}
                      onClick={() => {
                        const move = pendingMove;
                        setPendingMove(null);
                        void runWrite(() =>
                          savePayerName(userId, {
                            name: move.name,
                            memberLast4: move.memberLast4,
                          }),
                        );
                      }}
                    >
                      Move number
                    </button>
                    <button
                      type="button"
                      className="grocer-button grocer-button-secondary"
                      disabled={busy}
                      onClick={() => setPendingMove(null)}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              <form className="grocer-payer-add-name" onSubmit={handleAddName}>
                <h3>Add a name</h3>
                <div className="grocer-payer-add-fields">
                  <div className="grocer-field">
                    <label className="grocer-label" htmlFor="payer-new-name">
                      Name
                    </label>
                    <input
                      id="payer-new-name"
                      className="grocer-input"
                      autoComplete="off"
                      maxLength={60}
                      placeholder="e.g. Aleix"
                      value={newName}
                      onChange={(event) => setNewName(event.target.value)}
                    />
                  </div>
                  <div className="grocer-field">
                    <label className="grocer-label" htmlFor="payer-new-number">
                      Card number (last 4)
                    </label>
                    <input
                      id="payer-new-number"
                      className="grocer-input grocer-payer-number-input"
                      inputMode="numeric"
                      autoComplete="off"
                      maxLength={4}
                      placeholder="1234"
                      value={newNumber}
                      onChange={(event) =>
                        setNewNumber(event.target.value.replace(/\D/g, ""))
                      }
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  className="grocer-button"
                  disabled={busy}
                >
                  Add name
                </button>
              </form>

              {error !== null && (
                <p className="grocer-error" role="alert">
                  {error}
                </p>
              )}
            </>
          )}
        </div>
      </div>
    </>
  );
}
