import type { ButtonHTMLAttributes, ReactNode, Ref } from "react";
import { cx } from "../class-names.ts";
import { Icon } from "./icon.tsx";

/**
 * primary: a person's action (ink: black in light mode, white in dark mode), even the most important one.
 * koklo: an action of Koklo, the agent (propose, draft, summarise): the only purple button.
 * secondary: the other action of a block. quiet: a text action. danger: removes or deletes.
 */
export type ButtonVariant = "primary" | "secondary" | "koklo" | "quiet" | "danger";
export type ButtonSize = "md" | "sm";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Icon name shown before the label, for fixed actions only. */
  icon?: string;
  /** Icon name shown after the label, such as "expand_more" on a menu button. */
  trailingIcon?: string;
  children: ReactNode;
  ref?: Ref<HTMLButtonElement>;
}

export function Button({
  variant = "secondary",
  size = "md",
  icon,
  trailingIcon,
  className,
  children,
  type = "button",
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={cx("ko-button", `ko-button--${variant}`, `ko-button--${size}`, className)}
      {...rest}
    >
      {icon ? <Icon name={icon} size={size === "sm" ? 16 : 18} /> : null}
      {children}
      {trailingIcon ? <Icon name={trailingIcon} size={size === "sm" ? 16 : 18} /> : null}
    </button>
  );
}
