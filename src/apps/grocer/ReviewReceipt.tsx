import { useId, useState, type KeyboardEvent } from "react";
import { TrashIcon } from "../../shared/components/icons";
import type { CategoryRow } from "../../shared/db/grocerTypes";
import {
  filterProductSuggestions,
  type ProductSuggestion,
} from "./manualEntry";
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
 * on wide screens — and opens fullscreen (pinch-zoom)
 * for checking lines against the paper. A PDF receipt gets no
 * preview: a file chip in the strip's place opens the original.
 */

interface ReviewReceiptProps {
  draft: ReceiptDraft;
  categories: CategoryRow[];
  /**
   * "receipt": extracted draft with kept file and total check.
   * "manual": blank purchase typed by hand — no file, store/card
   * optional, total auto-summed, product autocomplete.
   */
  mode: "receipt" | "manual";
  /**
   * Editing a saved purchase (saved-purchases submenu): same form,
   * "Edit purchase" heading, card field beside the total,
   * autocomplete on every line, Back / Save changes actions.
   */
  editing?: boolean;
  /** Existing products for autocomplete (manual mode). */
  productSuggestions: ProductSuggestion[];
  /** Downscaled photo preview URL for the sticky strip / pinned panel. */
  photoUrl: string | null;
  /** Higher-res photo URL for the fullscreen viewer (readable print). */
  viewerPhotoUrl: string | null;
  /** Kept PDF instead of a photo: chip name + URL that opens it. */
  pdfFile: { name: string; url: string } | null;
  saving: boolean;
  error: string | null;
  /** Set when a duplicate was detected and needs confirmation. */
  duplicateWarning: boolean;
  /** Set when the file upload failed; saving without it is offered. */
  fileFailed: boolean;
  onDraftChange: (draft: ReceiptDraft) => void;
  onSave: () => void;
  onSaveAnyway: () => void;
  onSaveWithoutFile: () => void;
  onCancel: () => void;
  /** Dismisses the duplicate warning without leaving (editing). */
  onDismissDuplicate?: () => void;
}

export function ReviewReceipt(props: ReviewReceiptProps) {
  const { draft, categories, saving } = props;
  const manual = props.mode === "manual";
  const editing = props.editing === true;
  const [photoOpen, setPhotoOpen] = useState(false);
  /**
   * Deleted lines, keyed by localId. A deleted line leaves the draft
   * at once (so it never counts in the sum or the save) but its box
   * stays in the list as an undo placeholder until the user undoes
   * it, dismisses the placeholder, or leaves review. No timer:
   * placeholders accumulate independently.
   */
  const [deletedItems, setDeletedItems] = useState<
    ReadonlyMap<string, DraftItem>
  >(new Map());
  /** Display order of line ids, live and deleted alike. */
  const [lineOrder, setLineOrder] = useState<string[]>(() =>
    props.draft.items.map((item) => item.localId),
  );
  const itemsSumCents = draftItemsSumCents(draft);
  const totalCents = euroInputToCents(draft.total);
  const mismatchCents =
    manual || totalCents === null ? null : itemsSumCents - totalCents;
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

  /**
   * Lines in display order: live draft lines interleaved with undo
   * placeholders where deleted lines used to be. Lines added during
   * review (not yet in lineOrder) append at the end.
   */
  const liveById = new Map(draft.items.map((item) => [item.localId, item]));
  const orderedIds = [
    ...lineOrder,
    ...draft.items
      .map((item) => item.localId)
      .filter((localId) => !lineOrder.includes(localId)),
  ];
  const rows: { kind: "live" | "deleted"; item: DraftItem }[] = [];
  for (const localId of orderedIds) {
    const live = liveById.get(localId);
    const deleted = deletedItems.get(localId);
    if (live !== undefined) rows.push({ kind: "live", item: live });
    else if (deleted !== undefined)
      rows.push({ kind: "deleted", item: deleted });
  }

  /** Deletes a line; its box becomes an undo placeholder in place. */
  const deleteItem = (localId: string) => {
    const item = liveById.get(localId);
    if (item === undefined) return;
    setLineOrder(orderedIds);
    setDeletedItems(new Map(deletedItems).set(localId, item));
    updateDraft({
      items: draft.items.filter((candidate) => candidate.localId !== localId),
    });
  };

  /** Restores a deleted line at its placeholder's position. */
  const undoDelete = (localId: string) => {
    const item = deletedItems.get(localId);
    if (item === undefined) return;
    const nextDeleted = new Map(deletedItems);
    nextDeleted.delete(localId);
    setDeletedItems(nextDeleted);
    // Insert after however many live lines precede the placeholder.
    const insertAt = orderedIds
      .slice(0, orderedIds.indexOf(localId))
      .filter((id) => liveById.has(id)).length;
    const items = [...draft.items];
    items.splice(insertAt, 0, item);
    updateDraft({ items });
  };

  /** Dismisses a placeholder: the line is gone, no undo anymore. */
  const dismissDeleted = (localId: string) => {
    const nextDeleted = new Map(deletedItems);
    nextDeleted.delete(localId);
    setDeletedItems(nextDeleted);
    setLineOrder(orderedIds.filter((id) => id !== localId));
  };

  return (
    <section
      className={
        manual ? "grocer-card grocer-review grocer-review-manual" : "grocer-card grocer-review"
      }
      aria-label={
        editing
          ? "Edit purchase"
          : manual
            ? "Add purchase manually"
            : "Review receipt"
      }
    >
      <h2>
        {editing
          ? "Edit purchase"
          : manual
            ? "Add purchase manually"
            : "Review receipt"}
      </h2>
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
        {props.pdfFile !== null && (
          <div className="grocer-review-photo">
            <a
              className="grocer-file-chip"
              href={props.pdfFile.url}
              target="_blank"
              rel="noreferrer"
              aria-label={`Open the receipt PDF ${props.pdfFile.name}`}
            >
              <PdfFileIcon />
              <span className="grocer-file-chip-name">
                {props.pdfFile.name}
              </span>
              <span className="grocer-file-chip-hint">Tap to open</span>
            </a>
          </div>
        )}

        <div className="grocer-review-form">
          <div className="grocer-review-header">
            <label className="grocer-field">
              <span>{manual ? "Store (optional)" : "Store"}</span>
              <input
                className="grocer-input"
                value={draft.chain}
                onChange={(event) => updateDraft({ chain: event.target.value })}
                autoComplete="off"
              />
            </label>
            <label className="grocer-field">
              <span>{manual ? "Location (optional)" : "Location"}</span>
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
            {manual ? (
              <label className="grocer-field">
                <span>Card last 4 (optional)</span>
                <input
                  className="grocer-input"
                  inputMode="numeric"
                  autoComplete="off"
                  maxLength={4}
                  placeholder="1234"
                  value={draft.memberLast4 ?? ""}
                  onChange={(event) =>
                    updateDraft({
                      memberLast4:
                        event.target.value === "" ? null : event.target.value,
                    })
                  }
                />
              </label>
            ) : (
              <label className="grocer-field">
                <span>Total (€)</span>
                <input
                  className="grocer-input"
                  inputMode="decimal"
                  value={draft.total}
                  onChange={(event) =>
                    updateDraft({ total: event.target.value })
                  }
                />
              </label>
            )}
            {editing && !manual && (
              <label className="grocer-field">
                <span>Card last 4 (optional)</span>
                <input
                  className="grocer-input"
                  inputMode="numeric"
                  autoComplete="off"
                  maxLength={4}
                  placeholder="1234"
                  value={draft.memberLast4 ?? ""}
                  onChange={(event) =>
                    updateDraft({
                      memberLast4:
                        event.target.value === "" ? null : event.target.value,
                    })
                  }
                />
              </label>
            )}
          </div>

          {!manual && needsCategoryCount > 0 && (
            <p className="grocer-warning" role="status">
              {needsCategoryCount === 1
                ? "1 line needs a category"
                : `${needsCategoryCount} lines need a category`}{" "}
              — highlighted below. Your pick is remembered for this store.
            </p>
          )}

          <ul className="grocer-items">
            {rows.map((row) =>
              row.kind === "live" ? (
                <ReviewItemRow
                  key={row.item.localId}
                  item={row.item}
                  categories={categories}
                  manual={manual}
                  editing={editing}
                  productSuggestions={props.productSuggestions}
                  onChange={(patch) => updateItem(row.item.localId, patch)}
                  onDelete={() => deleteItem(row.item.localId)}
                />
              ) : (
                <DeletedItemRow
                  key={row.item.localId}
                  item={row.item}
                  onUndo={() => undoDelete(row.item.localId)}
                  onDismiss={() => dismissDeleted(row.item.localId)}
                />
              ),
            )}
          </ul>

          <button
            className="grocer-button grocer-button-secondary"
            type="button"
            onClick={() =>
              updateDraft({
                items: [
                  ...draft.items,
                  blankDraftItem(manual || editing ? "other" : ""),
                ],
              })
            }
          >
            + Add a line
          </button>

          <p className="grocer-sum" aria-live="polite">
            {manual ? (
              <>Total {formatCents(itemsSumCents)}</>
            ) : (
              <>
                Items sum to {formatCents(itemsSumCents)}
                {totalCents !== null && (
                  <> · receipt total {formatCents(totalCents)}</>
                )}
              </>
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
                {editing
                  ? "Another purchase with the same store, date and total is already saved. Save these changes anyway?"
                  : manual
                    ? "A purchase with the same date and total is already saved. Save this one anyway?"
                    : "A receipt from this store with the same date and total is already saved. Save this one anyway?"}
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
                  onClick={props.onDismissDuplicate ?? props.onCancel}
                >
                  {editing ? "Keep editing" : "Discard"}
                </button>
              </div>
            </div>
          )}

          {props.fileFailed && (
            <div className="grocer-warning grocer-confirm" role="alert">
              <p>
                The receipt {props.pdfFile !== null ? "PDF" : "photo"} could
                not be stored. Save without it?
              </p>
              <div className="grocer-confirm-actions">
                <button
                  className="grocer-button"
                  type="button"
                  disabled={saving}
                  onClick={props.onSaveWithoutFile}
                >
                  Save without {props.pdfFile !== null ? "PDF" : "photo"}
                </button>
                <button
                  className="grocer-button grocer-button-secondary"
                  type="button"
                  disabled={saving}
                  onClick={props.onSave}
                >
                  Retry with {props.pdfFile !== null ? "PDF" : "photo"}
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
              Back
            </button>
            <button
              className="grocer-button"
              type="button"
              disabled={saving}
              onClick={props.onSave}
            >
              {saving
                ? "Saving…"
                : editing
                  ? "Save changes"
                  : manual
                    ? "Save purchase"
                    : "Save receipt"}
            </button>
          </div>
        </div>
      </div>

      {photoOpen && props.viewerPhotoUrl !== null && (
        <ReceiptPhotoViewer
          photoUrl={props.viewerPhotoUrl}
          fallbackPhotoUrl={props.photoUrl}
          onClose={() => setPhotoOpen(false)}
        />
      )}
    </section>
  );
}

interface DeletedItemRowProps {
  item: DraftItem;
  onUndo: () => void;
  onDismiss: () => void;
}

/**
 * Placeholder left where a deleted line was: Undo restores it, the ✕
 * dismisses the placeholder and the line is gone for good. It stays
 * until the user acts or leaves review — placeholders accumulate.
 */
function DeletedItemRow({ item, onUndo, onDismiss }: DeletedItemRowProps) {
  const name = item.productName || item.rawName || "line";
  return (
    <li className="grocer-item-deleted" role="status">
      <span className="grocer-item-deleted-label">Deleted “{name}”</span>
      <button className="grocer-undo-button" type="button" onClick={onUndo}>
        Undo
      </button>
      <button
        className="grocer-item-deleted-dismiss"
        type="button"
        aria-label={`Dismiss deleted line ${name} permanently`}
        title="Dismiss"
        onClick={onDismiss}
      >
        ×
      </button>
    </li>
  );
}

interface ReviewItemRowProps {
  item: DraftItem;
  categories: CategoryRow[];
  manual: boolean;
  editing: boolean;
  productSuggestions: ProductSuggestion[];
  onChange: (patch: Partial<DraftItem>) => void;
  onDelete: () => void;
}

/** One editable line: product name, category, quantity, line total. */
function ReviewItemRow({
  item,
  categories,
  manual,
  editing,
  productSuggestions,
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
          {!manual && (
            <p className="grocer-item-raw">
              {item.rawName === "" ? (
                "Added by you"
              ) : (
                <>
                  On receipt: <strong>{item.rawName}</strong>
                </>
              )}
            </p>
          )}
          {manual || editing ? (
            <ProductNameAutocomplete
              item={item}
              suggestions={productSuggestions}
              onChange={onChange}
            />
          ) : (
            <label className="grocer-field">
              <span>Product name</span>
              <input
                className="grocer-input"
                value={item.productName}
                placeholder="Product name"
                onChange={(event) =>
                  onChange({ productName: event.target.value })
                }
                autoComplete="off"
              />
            </label>
          )}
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
              {!manual && <option value="">Needs category</option>}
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
          <span>Line total (€)</span>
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


interface ProductNameAutocompleteProps {
  item: DraftItem;
  suggestions: ProductSuggestion[];
  onChange: (patch: Partial<DraftItem>) => void;
}

/**
 * Product name field with suggestions from the user's existing
 * products. Picking one keeps that exact product and prefills its
 * category; typing again clears the pick. Keyboard (arrows, Enter,
 * Escape) and touch both work; the dropdown is fully opaque.
 */
function ProductNameAutocomplete({
  item,
  suggestions,
  onChange,
}: ProductNameAutocompleteProps) {
  const [open, setOpen] = useState(false);
  const [highlighted, setHighlighted] = useState(0);
  const listboxId = useId();
  const matches = filterProductSuggestions(suggestions, item.productName);
  // Closed once the name exactly matches a picked product.
  const showList =
    open &&
    matches.length > 0 &&
    !(
      item.productId !== null &&
      matches.some(
        (match) =>
          match.id === item.productId &&
          match.displayName === item.productName,
      )
    );

  const pick = (suggestion: ProductSuggestion) => {
    onChange({
      productName: suggestion.displayName,
      productId: suggestion.id,
      categoryId: suggestion.categoryId ?? "other",
      needsCategory: false,
    });
    setOpen(false);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (!showList) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setHighlighted((index) => Math.min(index + 1, matches.length - 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setHighlighted((index) => Math.max(index - 1, 0));
    } else if (event.key === "Enter") {
      const suggestion = matches[highlighted];
      if (suggestion !== undefined) {
        event.preventDefault();
        pick(suggestion);
      }
    } else if (event.key === "Escape") {
      setOpen(false);
    }
  };

  return (
    <div className="grocer-field grocer-autocomplete">
      <label htmlFor={`${listboxId}-input`}>
        <span>Product name</span>
      </label>
      <input
        id={`${listboxId}-input`}
        className="grocer-input"
        role="combobox"
        aria-expanded={showList}
        aria-controls={listboxId}
        aria-activedescendant={
          showList ? `${listboxId}-${highlighted}` : undefined
        }
        aria-autocomplete="list"
        value={item.productName}
        placeholder="Product name"
        autoComplete="off"
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={handleKeyDown}
        onChange={(event) => {
          onChange({ productName: event.target.value, productId: null });
          setHighlighted(0);
          setOpen(true);
        }}
      />
      {showList && (
        <ul className="grocer-autocomplete-list" role="listbox" id={listboxId}>
          {matches.map((suggestion, index) => (
            <li
              key={suggestion.id}
              id={`${listboxId}-${index}`}
              role="option"
              aria-selected={index === highlighted}
              className={
                index === highlighted
                  ? "grocer-autocomplete-option grocer-autocomplete-active"
                  : "grocer-autocomplete-option"
              }
              // mousedown fires before the input blurs, so the pick
              // lands instead of the list just closing.
              onMouseDown={(event) => {
                event.preventDefault();
                pick(suggestion);
              }}
              onMouseEnter={() => setHighlighted(index)}
            >
              {suggestion.displayName}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Document icon for a kept PDF (review chip, saved-list thumb). */
export function PdfFileIcon() {
  return (
    <svg
      className="grocer-pdf-icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8Z" />
      <path d="M14 3v5h5" />
      <path d="M9 17v-4h1.6a1.8 1.8 0 0 1 0 3.6H9" />
    </svg>
  );
}

/** Chevron marking the category field as a dropdown. */
export function ChevronDownIcon() {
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
