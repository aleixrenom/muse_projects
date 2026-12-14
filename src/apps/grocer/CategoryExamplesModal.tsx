import { useEffect, useRef, useState } from "react";
import { CloseIcon } from "../../shared/components/icons";
import { IconButton } from "../../shared/components/IconButton";
import { formatCents } from "./receiptDraft";
import type { CategoryExamples } from "./spendingData";

/**
 * Category examples: the most purchased items per category in the
 * inspected month, in a centred opaque modal (same dismiss pattern
 * as the display-options drawer: backdrop tap / close button /
 * Escape, focus returns to the opening button). Content scrolls
 * inside the modal so long category lists fit small screens.
 */

interface CategoryExamplesModalProps {
  open: boolean;
  /** "December 2026" — the inspected month the examples cover. */
  monthLabel: string;
  examples: CategoryExamples[];
  onClose: () => void;
}

export function CategoryExamplesModal({
  open,
  monthLabel,
  examples,
  onClose,
}: CategoryExamplesModalProps) {
  // The modal stays mounted while it fades out, then unmounts.
  const [mounted, setMounted] = useState(open);
  const [shown, setShown] = useState(false);
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (open) {
      setMounted(true);
      // Two frames: mount hidden first, then fade/scale in.
      const frame = requestAnimationFrame(() =>
        requestAnimationFrame(() => setShown(true)),
      );
      return () => cancelAnimationFrame(frame);
    }
    setShown(false);
    const timer = window.setTimeout(() => setMounted(false), 320);
    return () => window.clearTimeout(timer);
  }, [open]);

  // Focus the close button on open, lock page scroll, Escape closes.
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

  return (
    <>
      <div
        className={`grocer-options-backdrop${shown ? " show" : ""}`}
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        className={`grocer-examples-modal${shown ? " show" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="grocer-examples-title"
      >
        <div className="grocer-options-head">
          <h2 id="grocer-examples-title">
            Category examples
            <span className="grocer-examples-month">{monthLabel}</span>
          </h2>
          <IconButton
            ref={closeButtonRef}
            label="Close category examples"
            className="grocer-options-close"
            onClick={onClose}
          >
            <CloseIcon />
          </IconButton>
        </div>
        <div className="grocer-examples-scroll">
          {examples.length === 0 ? (
            <p className="grocer-note">
              Nothing bought in {monthLabel} yet, so there are no
              examples to show.
            </p>
          ) : (
            <div
              className="grocer-examples-table"
              role="table"
              aria-label={`Top items per category in ${monthLabel}`}
            >
              <div className="grocer-examples-row grocer-examples-head" role="row">
                <span role="columnheader" aria-label="Times bought">
                  ×
                </span>
                <span role="columnheader">Item</span>
                <span
                  role="columnheader"
                  className="grocer-examples-num"
                  aria-label="Last bought"
                >
                  Last
                </span>
                <span
                  role="columnheader"
                  className="grocer-examples-num"
                  title="Average paid per purchase"
                  aria-label="Average price paid per purchase"
                >
                  Avg price
                </span>
              </div>
              {examples.map(({ category, items }) => (
                <section
                  key={category.id}
                  className="grocer-examples-group"
                  role="rowgroup"
                  aria-label={category.display_name}
                >
                  <h3>{category.display_name}</h3>
                  {items.map((item) => (
                    <div
                      key={item.name}
                      className="grocer-examples-row"
                      role="row"
                    >
                      <span className="grocer-examples-count" role="cell">
                        ×{item.purchaseCount}
                      </span>
                      <span className="grocer-examples-name" role="cell">
                        {item.name}
                      </span>
                      <span className="grocer-examples-num" role="cell">
                        {formatBoughtDate(item.lastPurchasedAt)}
                      </span>
                      <span className="grocer-examples-num" role="cell">
                        {formatCents(item.averagePriceCents)}
                      </span>
                    </div>
                  ))}
                </section>
              ))}
            </div>
          )}
        </div>
      </div>
    </>
  );
}

/** Compact last-bought date: "12 Dec". */
function formatBoughtDate(isoTimestamp: string): string {
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
  });
}
