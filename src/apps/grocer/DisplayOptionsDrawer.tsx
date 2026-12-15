import { useEffect, useRef, useState } from "react";
import { CloseIcon } from "../../shared/components/icons";
import { IconButton } from "../../shared/components/IconButton";
import type { DashboardToggles } from "./spendingData";

/**
 * Display options for the spending dashboard, tucked into a
 * right-hand drawer (same pattern as the theme drawer: opaque,
 * slides in, backdrop tap / close button / Escape to dismiss) so
 * the dashboard itself stays uncluttered. Changes apply and persist
 * immediately, behind the drawer.
 */

interface DisplayOptionsDrawerProps {
  open: boolean;
  toggles: DashboardToggles;
  onChange: (next: DashboardToggles) => void;
  onClose: () => void;
}

export function DisplayOptionsDrawer({
  open,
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
          label="Include non-food"
          description="Count Household, Pet and Other in the totals"
          checked={toggles.includeNonFood}
          onToggle={() =>
            onChange({ ...toggles, includeNonFood: !toggles.includeNonFood })
          }
        />
        <OptionSwitch
          label="Include Takeout"
          description="Count restaurant and café food in the totals"
          checked={toggles.includeTakeout}
          onToggle={() =>
            onChange({ ...toggles, includeTakeout: !toggles.includeTakeout })
          }
        />
        <OptionSwitch
          label="Payer split"
          description="Show who paid, by name or member number"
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
      </aside>
    </>
  );
}

/** One labelled on/off switch row in the drawer. */
function OptionSwitch({
  label,
  description,
  checked,
  onToggle,
}: {
  label: string;
  description: string;
  checked: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      className="grocer-option-row"
      onClick={onToggle}
    >
      <span className="grocer-option-text">
        <span className="grocer-option-label">{label}</span>
        <span className="grocer-option-description">{description}</span>
      </span>
      <span
        className={`grocer-switch${checked ? " grocer-switch-on" : ""}`}
        aria-hidden="true"
      >
        <span className="grocer-switch-thumb" />
      </span>
    </button>
  );
}
