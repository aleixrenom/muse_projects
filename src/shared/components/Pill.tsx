import type { CSSProperties, KeyboardEvent, ReactNode, Ref } from "react";

/** Props for {@link Pill}. */
export interface PillProps {
  /** Accent colour for the pill's tint and border. */
  color: string;
  /** Accessible label, e.g. "Rename Ada". */
  label: string;
  /** Tooltip text. */
  title?: string;
  /** Called when the pill is tapped or activated with Enter/Space. */
  onActivate: () => void;
  /** Pill contents, usually the name. */
  children: ReactNode;
  /** Extra data attributes, e.g. a player id for FLIP animation lookup. */
  dataAttributes?: Record<string, string>;
  /** Ref to the pill element, e.g. for FLIP animation measurement. */
  ref?: Ref<HTMLDivElement>;
}

/**
 * A tappable rounded label — Divvy's player pills are the first use.
 *
 * Rendered as a `div` with button semantics so an editing state can swap
 * the contents for a text field without invalid nested interactive HTML.
 */
export function Pill({
  color,
  label,
  title,
  onActivate,
  children,
  dataAttributes,
  ref,
}: PillProps) {
  const activateOnKey = (event: KeyboardEvent) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onActivate();
    }
  };

  return (
    <div
      ref={ref}
      className="ws-pill"
      style={{ "--tc": color } as CSSProperties}
      role="button"
      tabIndex={0}
      aria-label={label}
      title={title}
      onClick={onActivate}
      onKeyDown={activateOnKey}
      {...dataAttributes}
    >
      {children}
    </div>
  );
}
