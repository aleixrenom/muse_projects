import { useCallback, useEffect, useRef, useState } from "react";
import type { CategoryRow } from "../../shared/db/grocerTypes";
import { isDuplicateReceipt } from "./grocerData";
import { validateManualDraft, type ProductSuggestion } from "./manualEntry";
import {
  ChevronDownIcon,
  PdfFileIcon,
  ReviewReceipt,
} from "./ReviewReceipt";
import { formatCents, type ReceiptDraft } from "./receiptDraft";
import {
  draftFromSavedPurchase,
  filterPurchases,
  formatPurchaseDate,
  isManualPurchase,
  isPdfPurchase,
  purchaseTitle,
  type SavedPurchaseDetail,
  type SavedPurchaseSummary,
} from "./savedPurchases";
import {
  deletePurchase,
  fetchPurchaseDetail,
  fetchPurchaseYears,
  fetchPurchasesForMonth,
  updatePurchase,
} from "./savedPurchasesData";

/**
 * Saved purchases submenu: pick a month (year + month dropdowns),
 * search within it, and tap a purchase to check/edit it in the
 * review form or delete it (confirmation, no undo). Replaces the
 * dashboard full-screen; the chat bubble hides here like in review.
 */

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

interface SavedPurchasesProps {
  userId: string;
  categories: CategoryRow[];
  productSuggestions: ProductSuggestion[];
  onBack: () => void;
  /** After an edit/delete, so the dashboard refreshes behind us. */
  onChanged: () => void;
}

/** A purchase opened for editing, with its starting draft for dirty checks. */
interface OpenPurchase {
  detail: SavedPurchaseDetail;
  manual: boolean;
  /** Signed URL of the kept file: photo thumbnail or the PDF. */
  photoUrl: string | null;
  draft: ReceiptDraft;
  initialDraftJson: string;
}

type ConfirmKind = "delete" | "discard" | null;

export function SavedPurchases({
  userId,
  categories,
  productSuggestions,
  onBack,
  onChanged,
}: SavedPurchasesProps) {
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [monthIndex, setMonthIndex] = useState(now.getMonth());
  const [years, setYears] = useState<number[]>([now.getFullYear()]);
  const [purchases, setPurchases] = useState<SavedPurchaseSummary[] | null>(
    null,
  );
  const [search, setSearch] = useState("");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [open, setOpen] = useState<OpenPurchase | null>(null);
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [duplicateWarning, setDuplicateWarning] = useState(false);
  const [confirm, setConfirm] = useState<ConfirmKind>(null);
  const [deleting, setDeleting] = useState(false);

  const loadMonth = useCallback(async (forYear: number, forMonth: number) => {
    setPurchases(null);
    setLoadError(null);
    try {
      const [monthPurchases, purchaseYearList] = await Promise.all([
        fetchPurchasesForMonth(forYear, forMonth),
        fetchPurchaseYears(),
      ]);
      setPurchases(monthPurchases);
      setYears(purchaseYearList);
    } catch (error) {
      setLoadError(
        error instanceof Error
          ? error.message
          : "Could not load saved purchases. Try again.",
      );
    }
  }, []);

  useEffect(() => {
    void loadMonth(year, monthIndex);
  }, [loadMonth, year, monthIndex]);

  const visiblePurchases =
    purchases === null ? [] : filterPurchases(purchases, search);
  const monthName = MONTH_NAMES[monthIndex];

  /** Opens a purchase in the review-style edit form. */
  const openPurchase = async (summary: SavedPurchaseSummary) => {
    setOpeningId(summary.id);
    setNotice(null);
    try {
      const detail = await fetchPurchaseDetail(summary.id);
      const manual = isManualPurchase(detail);
      const draft = draftFromSavedPurchase(detail, manual);
      setSaveError(null);
      setDuplicateWarning(false);
      setOpen({
        detail,
        manual,
        photoUrl: summary.photoUrl,
        draft,
        initialDraftJson: JSON.stringify(draft),
      });
      window.scrollTo({ top: 0 });
    } catch (error) {
      setLoadError(
        error instanceof Error
          ? error.message
          : "Could not open that purchase. Try again.",
      );
    } finally {
      setOpeningId(null);
    }
  };

  const isDirty =
    open !== null && JSON.stringify(open.draft) !== open.initialDraftJson;

  /** Back from the edit form, asking first when there are unsaved edits. */
  const backFromEdit = () => {
    if (isDirty) {
      setConfirm("discard");
    } else {
      setOpen(null);
    }
  };

  /**
   * Saves the edits. First save checks for a duplicate (excluding
   * this purchase itself) and warns; "Save anyway" re-enters allowed.
   * If the date moved to another month, the picker follows it.
   */
  const saveEdits = async (allowDuplicate: boolean) => {
    if (open === null || saving) return;
    setSaving(true);
    setSaveError(null);
    try {
      const draft = open.manual
        ? validateManualDraft(open.draft)
        : open.draft;
      if (
        !allowDuplicate &&
        (await isDuplicateReceipt(draft, {
          allowEmptyChain: open.manual,
          excludeReceiptId: open.detail.id,
        }))
      ) {
        setDuplicateWarning(true);
        return;
      }
      await updatePurchase({
        ownerId: userId,
        receiptId: open.detail.id,
        draft,
        manual: open.manual,
        allowDuplicate,
      });
      const purchasedAt = new Date(draft.purchasedAtLocal);
      setOpen(null);
      setNotice("Changes saved.");
      onChanged();
      if (
        purchasedAt.getFullYear() !== year ||
        purchasedAt.getMonth() !== monthIndex
      ) {
        setYear(purchasedAt.getFullYear());
        setMonthIndex(purchasedAt.getMonth());
      } else {
        void loadMonth(year, monthIndex);
      }
    } catch (error) {
      setSaveError(
        error instanceof Error
          ? error.message
          : "Saving failed. Your edits are still here — try again.",
      );
    } finally {
      setSaving(false);
    }
  };

  /** Deletes the open purchase for good (already confirmed). */
  const confirmDelete = async () => {
    if (open === null || deleting) return;
    setDeleting(true);
    try {
      await deletePurchase({
        id: open.detail.id,
        photoPath: open.detail.photoPath,
      });
      setConfirm(null);
      setOpen(null);
      setNotice("Purchase deleted.");
      onChanged();
      void loadMonth(year, monthIndex);
    } catch (error) {
      setConfirm(null);
      setSaveError(
        error instanceof Error
          ? error.message
          : "Deleting failed. Try again.",
      );
    } finally {
      setDeleting(false);
    }
  };

  if (open !== null) {
    return (
      <>
        <ReviewReceipt
          draft={open.draft}
          categories={categories}
          mode={open.manual ? "manual" : "receipt"}
          editing
          productSuggestions={productSuggestions}
          photoUrl={isPdfPurchase(open.detail) ? null : open.photoUrl}
          viewerPhotoUrl={isPdfPurchase(open.detail) ? null : open.photoUrl}
          pdfFile={
            isPdfPurchase(open.detail) && open.photoUrl !== null
              ? { name: "Receipt PDF", url: open.photoUrl }
              : null
          }
          saving={saving}
          error={saveError}
          duplicateWarning={duplicateWarning}
          fileFailed={false}
          onDraftChange={(draft) => setOpen({ ...open, draft })}
          onSave={() => void saveEdits(false)}
          onSaveAnyway={() => {
            setDuplicateWarning(false);
            void saveEdits(true);
          }}
          onSaveWithoutFile={() => undefined}
          onCancel={backFromEdit}
          onDismissDuplicate={() => setDuplicateWarning(false)}
        />
        <section className="grocer-card grocer-saved-delete-card">
          <button
            className="grocer-button grocer-button-danger"
            type="button"
            disabled={saving || deleting}
            onClick={() => setConfirm("delete")}
          >
            Delete purchase
          </button>
        </section>
        {confirm !== null && (
          <ConfirmModal
            title={
              confirm === "delete" ? "Delete this purchase?" : "Discard edits?"
            }
            body={
              confirm === "delete"
                ? `${purchaseTitle(open.detail.chain, open.detail.location)} · ` +
                  `${formatPurchaseDate(open.detail.purchasedAt)} · ` +
                  `${formatCents(open.detail.totalCents)}. ` +
                  (open.detail.photoPath === null
                    ? "Its lines are deleted too. "
                    : "Its lines and kept file are deleted too. ") +
                  "This cannot be undone."
                : "You have unsaved edits to this purchase. Leave without saving them?"
            }
            confirmLabel={confirm === "delete" ? "Delete" : "Discard edits"}
            busy={deleting}
            onConfirm={() => {
              if (confirm === "delete") {
                void confirmDelete();
              } else {
                setConfirm(null);
                setOpen(null);
              }
            }}
            onCancel={() => setConfirm(null)}
          />
        )}
      </>
    );
  }

  return (
    <section className="grocer-card grocer-saved" aria-label="Saved purchases">
      <div className="grocer-saved-head">
        <button
          className="grocer-saved-back"
          type="button"
          onClick={onBack}
          aria-label="Back to Grocer home"
        >
          ←
        </button>
        <h2>Saved purchases</h2>
      </div>

      <div className="grocer-saved-pickers">
        <label className="grocer-field">
          <span>Month</span>
          <span className="grocer-select-wrap">
            <select
              className="grocer-input grocer-select"
              value={monthIndex}
              onChange={(event) => setMonthIndex(Number(event.target.value))}
            >
              {MONTH_NAMES.map((name, index) => (
                <option key={name} value={index}>
                  {name}
                </option>
              ))}
            </select>
            <ChevronDownIcon />
          </span>
        </label>
        <label className="grocer-field">
          <span>Year</span>
          <span className="grocer-select-wrap">
            <select
              className="grocer-input grocer-select"
              value={year}
              onChange={(event) => setYear(Number(event.target.value))}
            >
              {years.map((optionYear) => (
                <option key={optionYear} value={optionYear}>
                  {optionYear}
                </option>
              ))}
            </select>
            <ChevronDownIcon />
          </span>
        </label>
      </div>

      <label className="grocer-field">
        <span>Search this month</span>
        <input
          className="grocer-input"
          type="search"
          placeholder="Store or product"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          autoComplete="off"
        />
      </label>

      {notice !== null && (
        <p className="grocer-notice" role="status">
          {notice}
        </p>
      )}
      {loadError !== null && (
        <>
          <p className="grocer-error" role="alert">
            {loadError}
          </p>
          <button
            className="grocer-button grocer-button-secondary"
            type="button"
            onClick={() => void loadMonth(year, monthIndex)}
          >
            Try again
          </button>
        </>
      )}

      {purchases === null && loadError === null && (
        <p className="grocer-note" aria-busy="true">
          Loading {monthName} {year}…
        </p>
      )}
      {purchases !== null && purchases.length === 0 && (
        <p className="grocer-note">
          No purchases saved in {monthName} {year}.
        </p>
      )}
      {purchases !== null &&
        purchases.length > 0 &&
        visiblePurchases.length === 0 && (
          <p className="grocer-note">
            Nothing in {monthName} {year} matches “{search.trim()}”.
          </p>
        )}

      <ul className="grocer-saved-list">
        {visiblePurchases.map((purchase) => (
          <li key={purchase.id}>
            <button
              className="grocer-saved-row"
              type="button"
              disabled={openingId !== null}
              onClick={() => void openPurchase(purchase)}
            >
              {isPdfPurchase(purchase) ? (
                <span
                  className="grocer-saved-thumb grocer-saved-thumb-empty grocer-saved-thumb-pdf"
                  aria-hidden="true"
                >
                  <PdfFileIcon />
                </span>
              ) : purchase.photoUrl !== null ? (
                <img
                  className="grocer-saved-thumb"
                  src={purchase.photoUrl}
                  alt=""
                  loading="lazy"
                />
              ) : (
                <span className="grocer-saved-thumb grocer-saved-thumb-empty" aria-hidden="true">
                  ✎
                </span>
              )}
              <span className="grocer-saved-row-main">
                <span className="grocer-saved-row-title">
                  {purchaseTitle(purchase.chain, purchase.location)}
                  {isManualPurchase(purchase) && (
                    <span className="grocer-saved-tag">Manual</span>
                  )}
                </span>
                <span className="grocer-saved-row-meta">
                  {formatPurchaseDate(purchase.purchasedAt)} ·{" "}
                  {purchase.itemCount === 1
                    ? "1 item"
                    : `${purchase.itemCount} items`}
                </span>
              </span>
              <span className="grocer-saved-row-total">
                {openingId === purchase.id
                  ? "Opening…"
                  : formatCents(purchase.totalCents)}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

interface ConfirmModalProps {
  title: string;
  body: string;
  confirmLabel: string;
  busy: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * Centred opaque confirmation (delete purchase / discard edits),
 * same backdrop pattern as the other Grocer modals. The safe choice
 * is focused first; Escape and backdrop tap cancel.
 */
function ConfirmModal({
  title,
  body,
  confirmLabel,
  busy,
  onConfirm,
  onCancel,
}: ConfirmModalProps) {
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    cancelRef.current?.focus();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") onCancel();
    };
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [onCancel]);

  return (
    <>
      <div
        className="grocer-options-backdrop show"
        onClick={onCancel}
        aria-hidden="true"
      />
      <div
        className="grocer-top-products-modal show grocer-confirm-modal"
        role="alertdialog"
        aria-modal="true"
        aria-label={title}
      >
        <h2>{title}</h2>
        <p className="grocer-note">{body}</p>
        <div className="grocer-confirm-actions">
          <button
            ref={cancelRef}
            className="grocer-button grocer-button-secondary"
            type="button"
            disabled={busy}
            onClick={onCancel}
          >
            Cancel
          </button>
          <button
            className="grocer-button grocer-button-danger"
            type="button"
            disabled={busy}
            onClick={onConfirm}
          >
            {busy ? "Deleting…" : confirmLabel}
          </button>
        </div>
      </div>
    </>
  );
}
