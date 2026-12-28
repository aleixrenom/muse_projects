import { useEffect, useRef, useState } from "react";
import { CloseIcon } from "../../shared/components/icons";
import { IconButton } from "../../shared/components/IconButton";
import type { CategoryRow } from "../../shared/db/grocerTypes";
import type { DashboardToggles } from "./spendingData";

/**
 * Display options for the spending dashboard, tucked into a
 * right-hand drawer (same pattern as the theme drawer: opaque,
 * slides in, backdrop tap / close button / Escape to dismiss) so
 * the dashboard itself stays uncluttered. Changes apply and persist
 * immediately, behind the drawer. Below the two split options, an
 * "Include categories" section (subheader like the theme drawer's
 * family labels) holds one small toggle per category, no
 * descriptions — the subheader explains them. All categories start
 * active; the drawer scrolls when the list outgrows the screen.
 */

interface DisplayOptionsDrawerProps {
  open: boolean;
  /** All categories, listed in dashboard (sort) order. */
  categories: CategoryRow[];
  toggles: DashboardToggles;
  onChange: (next: DashboardToggles) => void;
  onClose: () => void;
}

export function DisplayOptionsDrawer({
  open,
  categories,
  toggles,
  onChange,
  onClose,
}: DisplayOptionsDrawerProps) {
  // The drawer stays mounted while it slides out, then unmounts.
  const [mounted, setMounted] = useState(open);
  const [shown, setShown] = useState(false);
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (open) {
      setMounted(true);
      // Two frames: mount off-screen first, then slide in.
      const frame = requestAnimationFrame(() =>
        requestAnimationFrame(() => setShown(true)),
      );
      return () => cancelAnimationFrame(frame);
    }
    setShown(false);
    const timer = window.setTimeout(() => setMounted(false), 480);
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
      <aside
        className={`grocer-options-drawer${shown ? " show" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="grocer-options-title"
      >
        <div className="grocer-options-head">
          <h2 id="grocer-options-title">Display options</h2>
          <IconButton
            ref={closeButtonRef}
            label="Close display options"
            className="grocer-options-close"
            onClick={onClose}
          >
            <CloseIcon />
          </IconButton>
        </div>
        <OptionSwitch
          label="Payer split"
          description="Show who paid, by name or card number"
          checked={toggles.showPayerSplit}
          onToggle={() =>
            onChange({ ...toggles, showPayerSplit: !toggles.showPayerSplit })
          }
        />
        <OptionSwitch
          label="Spend by location"
          description="Show totals per store"
          checked={toggles.showLocationSplit}
          onToggle={() =>
            onChange({
              ...toggles,
              showLocationSplit: !toggles.showLocationSplit,
            })
          }
        />
        <h3 className="grocer-options-subheader">Include categories</h3>
        {[...categories]
          .sort((a, b) => a.sort_order - b.sort_order)
          .map((category) => {
            const active = !toggles.inactiveCategoryIds.includes(category.id);
            return (
              <OptionSwitch
                key={category.id}
                compact
                label={category.display_name}
                checked={active}
                onToggle={() =>
                  onChange({
                    ...toggles,
                    inactiveCategoryIds: active
                      ? [...toggles.inactiveCategoryIds, category.id]
                      : toggles.inactiveCategoryIds.filter(
                          (id) => id !== category.id,
                        ),
                  })
                }
              />
            );
          })}
      </aside>
    </>
  );
}

/**
 * One labelled on/off switch row in the drawer. The compact form
 * (category toggles) drops the description and shrinks the switch.
 */
function OptionSwitch({
  label,
  description,
  compact = false,
  checked,
  onToggle,
}: {
  label: string;
  description?: string;
  compact?: boolean;
  checked: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      className={`grocer-option-row${compact ? " grocer-option-row-compact" : ""}`}
      onClick={onToggle}
    >
      <span className="grocer-option-text">
        <span
          className={
            compact ? "grocer-option-label-compact" : "grocer-option-label"
          }
        >
          {label}
        </span>
        {description !== undefined && (
          <span className="grocer-option-description">{description}</span>
        )}
      </span>
      <span
        className={`grocer-switch${compact ? " grocer-switch-small" : ""}${checked ? " grocer-switch-on" : ""}`}
        aria-hidden="true"
      >
        <span className="grocer-switch-thumb" />
      </span>
    </button>
  );
}
