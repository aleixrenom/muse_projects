import type { ButtonHTMLAttributes, ReactNode, Ref } from "react";

/** Props for {@link IconButton}: a normal button plus its accessible label. */
export interface IconButtonProps
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "aria-label"> {
  /** Accessible name, since the button only shows an icon. */
  label: string;
  /** The icon to show. */
  children: ReactNode;
  ref?: Ref<HTMLButtonElement>;
}

/**
 * A round, icon-only button with tactile press feedback.
 *
 * Press feedback uses the CSS `:active` state, which responds on
 * pointer-down rather than waiting for the click to complete.
 */
export function IconButton({
  label,
  className,
  children,
  ref,
  ...buttonProps
}: IconButtonProps) {
  return (
    <button
      ref={ref}
      type="button"
      aria-label={label}
      className={`ws-icon-button${className ? ` ${className}` : ""}`}
      {...buttonProps}
    >
      {children}
    </button>
  );
}
