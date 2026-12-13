import type { CategoryRow } from "../../shared/db/grocerTypes";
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
 * warns but never blocks saving).
 */

interface ReviewReceiptProps {
  draft: ReceiptDraft;
  categories: CategoryRow[];
  /** Photo preview URL, when a photo was taken. */
  photoUrl: string | null;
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

export function ReviewReceipt(props: ReviewReceiptProps) {
  const { draft, categories, saving } = props;
  const itemsSumCents = draftItemsSumCents(draft);
  const totalCents = euroInputToCents(draft.total);
  const mismatchCents =
    totalCents === null ? null : itemsSumCents - totalCents;
  const needsCategoryCount = draft.items.filter(
    (item) => item.categoryId === "",
  ).length;

  const updateDraft = (patch: Partial<ReceiptDraft>) =>
    props.onDraftChange({ ...draft, ...patch });

  const updateItem = (localId: string, patch: Partial<DraftItem>) =>
    updateDraft({
      items: draft.items.map((item) =>
        item.localId === localId ? { ...item, ...patch } : item,
      ),
    });

  const deleteItem = (localId: string) =>
    updateDraft({
      items: draft.items.filter((item) => item.localId !== localId),
    });

  return (
    <section className="grocer-card grocer-review" aria-label="Review receipt">
      <h2>Review receipt</h2>
      {props.photoUrl !== null && (
        <img
          className="grocer-photo-preview"
          src={props.photoUrl}
          alt="The receipt photo being reviewed"
        />
      )}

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
            onChange={(event) => updateDraft({ location: event.target.value })}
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
        {totalCents !== null && <> · receipt total {formatCents(totalCents)}</>}
      </p>
      {mismatchCents !== null && mismatchCents !== 0 && (
        <p className="grocer-warning" role="status">
          The items are {formatCents(Math.abs(mismatchCents))}{" "}
          {mismatchCents > 0 ? "over" : "under"} the receipt total. You can
          still save — check for a missed or misread line first.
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
    </section>
  );
}

interface ReviewItemRowProps {
  item: DraftItem;
  categories: CategoryRow[];
  onChange: (patch: Partial<DraftItem>) => void;
  onDelete: () => void;
}

/** One editable receipt line: name, category, quantity, price. */
function ReviewItemRow({ item, categories, onChange, onDelete }: ReviewItemRowProps) {
  const needsCategory = item.categoryId === "";
  return (
    <li
      className={
        needsCategory ? "grocer-item grocer-item-needs-category" : "grocer-item"
      }
    >
      <div className="grocer-item-top">
        <label className="grocer-field grocer-item-name">
          <span>{item.rawName === "" ? "New line" : item.rawName}</span>
          <input
            className="grocer-input"
            value={item.productName}
            placeholder="Product name"
            onChange={(event) =>
              onChange({
                productName: event.target.value,
                rawName: item.rawName === "" ? event.target.value : item.rawName,
              })
            }
            autoComplete="off"
          />
        </label>
        <button
          className="grocer-item-delete"
          type="button"
          aria-label={`Delete line ${item.productName || item.rawName}`}
          onClick={onDelete}
        >
          ×
        </button>
      </div>
      <div className="grocer-item-fields">
        <label className="grocer-field grocer-item-category">
          <span>Category</span>
          <select
            className="grocer-input"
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
