import type { ButtonHTMLAttributes, ReactNode, Ref } from "react";

/** Props for {@link QuietActionButton}. */
export interface QuietActionButtonProps
  extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** Visible label; also the button's accessible name. */
  children: ReactNode;
  /** Decorative icon shown beside the label. */
  icon: ReactNode;
  /**
   * Icon side. Trailing is the staple; leading exists for mirrored
   * pairs (e.g. a left-hand button facing a right-hand one).
   */
  iconPosition?: "leading" | "trailing";
  ref?: Ref<HTMLButtonElement>;
}

/**
 * The Workshop's quiet action: a borderless, muted label with a small
 * icon beside it, for secondary actions that should stay out of the
 * way of the data (Display options, Top products, Saved purchases,
 * Names). Press feedback is the CSS `:active` state, so it responds
 * on pointer-down.
 */
export function QuietActionButton({
  children,
  icon,
  iconPosition = "trailing",
  className,
  ref,
  type = "button",
  ...buttonProps
}: QuietActionButtonProps) {
  const classes = [
    "ws-quiet-action-button",
    iconPosition === "leading" ? "ws-quiet-action-button-leading" : "",
    className ?? "",
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <button ref={ref} type={type} className={classes} {...buttonProps}>
      {iconPosition === "leading" && icon}
      {children}
      {iconPosition === "trailing" && icon}
    </button>
  );
}
