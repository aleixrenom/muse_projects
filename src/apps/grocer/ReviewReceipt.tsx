import { useEffect, useRef, useState } from "react";
import { TrashIcon } from "../../shared/components/icons";
import type { CategoryRow } from "../../shared/db/grocerTypes";
import { ReceiptPhotoViewer } from "./ReceiptPhotoViewer";
import {
  blankDraftItem,
  draftItemsSumCents,
  euroInputToCents,
  formatCents,
  type DraftItem,
  type ReceiptDraft,
} from "./receiptDraft";

/**
 * The review screen: everything extraction read, editable before
 * saving. Ambiguous lines are highlighted until categorised, and the
 * running item sum is checked against the receipt total (a mismatch
 * warns but never blocks saving). The receipt photo stays visible
 * while scrolling — a sticky strip on mobile, pinned beside the form
 * on wide screens — and opens fullscreen (original photo, pinch-zoom)
 * for checking lines against the paper.
 */

interface ReviewReceiptProps {
  draft: ReceiptDraft;
  categories: CategoryRow[];
  /** Downscaled photo preview URL for the sticky strip / pinned panel. */
  photoUrl: string | null;
  /** Original photo URL for the fullscreen viewer (readable small print). */
  originalPhotoUrl: string | null;
  saving: boolean;
  error: string | null;
  /** Set when a duplicate was detected and needs confirmation. */
  duplicateWarning: boolean;
  /** Set when the photo upload failed; saving without it is offered. */
  photoFailed: boolean;
  onDraftChange: (draft: ReceiptDraft) => void;
  onSave: () => void;
  onSaveAnyway: () => void;
  onSaveWithoutPhoto: () => void;
  onCancel: () => void;
}

/** A just-deleted line, kept briefly so Undo can restore it in place. */
interface DeletedLine {
  item: DraftItem;
  index: number;
}

const UNDO_WINDOW_MS = 6000;

export function ReviewReceipt(props: ReviewReceiptProps) {
  const { draft, categories, saving } = props;
  const [photoOpen, setPhotoOpen] = useState(false);
  const [deletedLine, setDeletedLine] = useState<DeletedLine | null>(null);
  const undoTimerRef = useRef<number | null>(null);
  const itemsSumCents = draftItemsSumCents(draft);
  const totalCents = euroInputToCents(draft.total);
  const mismatchCents =
    totalCents === null ? null : itemsSumCents - totalCents;
  const needsCategoryCount = draft.items.filter(
    (item) => item.categoryId === "",
  ).length;

  useEffect(
    () => () => {
      if (undoTimerRef.current !== null) {
        window.clearTimeout(undoTimerRef.current);
      }
    },
    [],
  );

  const updateDraft = (patch: Partial<ReceiptDraft>) =>
    props.onDraftChange({ ...draft, ...patch });

  const updateItem = (localId: string, patch: Partial<DraftItem>) =>
    updateDraft({
      items: draft.items.map((item) =>
        item.localId === localId ? { ...item, ...patch } : item,
      ),
    });

  /** Deletes immediately; the Undo toast restores the line in place. */
  const deleteItem = (localId: string) => {
    const index = draft.items.findIndex((item) => item.localId === localId);
    if (index === -1) return;
    setDeletedLine({ item: draft.items[index], index });
    if (undoTimerRef.current !== null) {
      window.clearTimeout(undoTimerRef.current);
    }
    undoTimerRef.current = window.setTimeout(
      () => setDeletedLine(null),
      UNDO_WINDOW_MS,
    );
    updateDraft({
      items: draft.items.filter((item) => item.localId !== localId),
    });
  };

  const undoDelete = () => {
    if (deletedLine === null) return;
    if (undoTimerRef.current !== null) {
      window.clearTimeout(undoTimerRef.current);
      undoTimerRef.current = null;
    }
    const items = [...draft.items];
    items.splice(
      Math.min(deletedLine.index, items.length),
      0,
      deletedLine.item,
    );
    setDeletedLine(null);
    updateDraft({ items });
  };

  return (
    <section className="grocer-card grocer-review" aria-label="Review receipt">
      <h2>Review receipt</h2>
      <div className="grocer-review-layout">
        {props.photoUrl !== null && (
          <div className="grocer-review-photo">
            <button
              className="grocer-photo-strip"
              type="button"
              aria-label="Open the receipt photo fullscreen to zoom in"
              onClick={() => setPhotoOpen(true)}
            >
              <img
                className="grocer-photo-preview"
                src={props.photoUrl}
                alt="The receipt photo being reviewed"
              />
              <span className="grocer-photo-strip-hint">Tap to zoom</span>
            </button>
          </div>
        )}

        <div className="grocer-review-form">
          <div className="grocer-review-header">
            <label className="grocer-field">
              <span>Store</span>
              <input
                className="grocer-input"
                value={draft.chain}
                onChange={(event) => updateDraft({ chain: event.target.value })}
                autoComplete="off"
              />
            </label>
            <label className="grocer-field">
              <span>Location</span>
              <input
                className="grocer-input"
                value={draft.location}
                onChange={(event) =>
                  updateDraft({ location: event.target.value })
                }
                autoComplete="off"
              />
            </label>
            <label className="grocer-field">
              <span>Date and time</span>
              <input
                className="grocer-input"
                type="datetime-local"
                value={draft.purchasedAtLocal}
                onChange={(event) =>
                  updateDraft({ purchasedAtLocal: event.target.value })
                }
              />
            </label>
            <label className="grocer-field">
              <span>Total (€)</span>
              <input
                className="grocer-input"
                inputMode="decimal"
                value={draft.total}
                onChange={(event) => updateDraft({ total: event.target.value })}
              />
            </label>
          </div>

          {needsCategoryCount > 0 && (
            <p className="grocer-warning" role="status">
              {needsCategoryCount === 1
                ? "1 line needs a category"
                : `${needsCategoryCount} lines need a category`}{" "}
              — highlighted below. Your pick is remembered for this store.
            </p>
          )}

          <ul className="grocer-items">
            {draft.items.map((item) => (
              <ReviewItemRow
                key={item.localId}
                item={item}
                categories={categories}
                onChange={(patch) => updateItem(item.localId, patch)}
                onDelete={() => deleteItem(item.localId)}
              />
            ))}
          </ul>

          <button
            className="grocer-button grocer-button-secondary"
            type="button"
            onClick={() =>
              updateDraft({ items: [...draft.items, blankDraftItem()] })
            }
          >
            + Add a line
          </button>

          <p className="grocer-sum" aria-live="polite">
            Items sum to {formatCents(itemsSumCents)}
            {totalCents !== null && (
              <> · receipt total {formatCents(totalCents)}</>
            )}
          </p>
          {mismatchCents !== null && mismatchCents !== 0 && (
            <p className="grocer-warning" role="status">
              The items are {formatCents(Math.abs(mismatchCents))}{" "}
              {mismatchCents > 0 ? "over" : "under"} the receipt total. You
              can still save — check for a missed or misread line first.
            </p>
          )}

          {props.duplicateWarning && (
            <div className="grocer-warning grocer-confirm" role="alert">
              <p>
                A receipt from this store with the same date and total is
                already saved. Save this one anyway?
              </p>
              <div className="grocer-confirm-actions">
                <button
                  className="grocer-button"
                  type="button"
                  disabled={saving}
                  onClick={props.onSaveAnyway}
                >
                  Save anyway
                </button>
                <button
                  className="grocer-button grocer-button-secondary"
                  type="button"
                  disabled={saving}
                  onClick={props.onCancel}
                >
                  Discard
                </button>
              </div>
            </div>
          )}

          {props.photoFailed && (
            <div className="grocer-warning grocer-confirm" role="alert">
              <p>The receipt photo could not be stored. Save without it?</p>
              <div className="grocer-confirm-actions">
                <button
                  className="grocer-button"
                  type="button"
                  disabled={saving}
                  onClick={props.onSaveWithoutPhoto}
                >
                  Save without photo
                </button>
                <button
                  className="grocer-button grocer-button-secondary"
                  type="button"
                  disabled={saving}
                  onClick={props.onSave}
                >
                  Retry with photo
                </button>
              </div>
            </div>
          )}

          {props.error !== null && (
            <p className="grocer-error" role="alert">
              {props.error}
            </p>
          )}

          <div className="grocer-review-actions">
            <button
              className="grocer-button grocer-button-secondary"
              type="button"
              disabled={saving}
              onClick={props.onCancel}
            >
              Discard
            </button>
            <button
              className="grocer-button"
              type="button"
              disabled={saving}
              onClick={props.onSave}
            >
              {saving ? "Saving…" : "Save receipt"}
            </button>
          </div>
        </div>
      </div>

      {deletedLine !== null && (
        <div className="grocer-undo-toast" role="status">
          <span>
            Deleted “{deletedLine.item.productName || deletedLine.item.rawName}”
          </span>
          <button
            className="grocer-undo-button"
            type="button"
            onClick={undoDelete}
          >
            Undo
          </button>
        </div>
      )}

      {photoOpen && props.originalPhotoUrl !== null && (
        <ReceiptPhotoViewer
          photoUrl={props.originalPhotoUrl}
          onClose={() => setPhotoOpen(false)}
        />
      )}
    </section>
  );
}

interface ReviewItemRowProps {
  item: DraftItem;
  categories: CategoryRow[];
  onChange: (patch: Partial<DraftItem>) => void;
  onDelete: () => void;
}

/** One editable receipt line: product name, category, quantity, price. */
function ReviewItemRow({
  item,
  categories,
  onChange,
  onDelete,
}: ReviewItemRowProps) {
  const needsCategory = item.categoryId === "";
  return (
    <li
      className={
        needsCategory ? "grocer-item grocer-item-needs-category" : "grocer-item"
      }
    >
      <div className="grocer-item-top">
        <div className="grocer-item-name">
          <p className="grocer-item-raw">
            {item.rawName === "" ? (
              "Added by you"
            ) : (
              <>
                On receipt: <strong>{item.rawName}</strong>
              </>
            )}
          </p>
          <label className="grocer-field">
            <span>Product name</span>
            <input
              className="grocer-input"
              value={item.productName}
              placeholder="Product name"
              onChange={(event) =>
                onChange({
                  productName: event.target.value,
                  rawName:
                    item.rawName === "" ? event.target.value : item.rawName,
                })
              }
              autoComplete="off"
            />
          </label>
        </div>
        <button
          className="grocer-item-delete"
          type="button"
          aria-label={`Delete line ${item.productName || item.rawName}`}
          title="Delete line"
          onClick={onDelete}
        >
          <TrashIcon />
        </button>
      </div>
      <div className="grocer-item-fields">
        <label className="grocer-field grocer-item-category">
          <span>Category</span>
          <span className="grocer-select-wrap">
            <select
              className="grocer-input grocer-select"
              value={item.categoryId}
              onChange={(event) =>
                onChange({
                  categoryId: event.target.value,
                  needsCategory: event.target.value === "",
                })
              }
            >
              <option value="">Needs category</option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.display_name}
                </option>
              ))}
            </select>
            <ChevronDownIcon />
          </span>
        </label>
        <label className="grocer-field grocer-item-quantity">
          <span>Qty{item.unit !== "pcs" ? ` (${item.unit})` : ""}</span>
          <input
            className="grocer-input"
            inputMode="decimal"
            value={item.quantity}
            onChange={(event) => onChange({ quantity: event.target.value })}
          />
        </label>
        <label className="grocer-field grocer-item-price">
          <span>Price (€)</span>
          <input
            className="grocer-input"
            inputMode="decimal"
            value={item.lineTotal}
            onChange={(event) => onChange({ lineTotal: event.target.value })}
          />
        </label>
      </div>
      {(item.discountCents > 0 || item.depositCents > 0) && (
        <p className="grocer-item-meta">
          {item.discountCents > 0 && (
            <>includes {formatCents(item.discountCents)} discount</>
          )}
          {item.discountCents > 0 && item.depositCents > 0 && " · "}
          {item.depositCents > 0 && (
            <>includes {formatCents(item.depositCents)} deposit</>
          )}
        </p>
      )}
    </li>
  );
}

/** Chevron marking the category field as a dropdown. */
function ChevronDownIcon() {
  return (
    <svg
      className="grocer-select-chevron"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}
