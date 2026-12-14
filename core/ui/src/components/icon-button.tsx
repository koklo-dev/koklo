import type { ButtonHTMLAttributes, Ref } from "react";
import { cx } from "../class-names.ts";
import { Icon } from "./icon.tsx";

export interface IconButtonProps
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children" | "aria-label"> {
  icon: string;
  /** Accessible name, also shown as a tooltip. Required: an icon alone says nothing to a screen reader. */
  label: string;
  variant?: "quiet" | "outline";
  size?: "md" | "sm";
  directional?: boolean;
  ref?: Ref<HTMLButtonElement>;
}

export function IconButton({
  icon,
  label,
  variant = "quiet",
  size = "md",
  directional,
  className,
  type = "button",
  title,
  ...rest
}: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      title={title ?? label}
      className={cx(
        "ko-icon-button",
        `ko-icon-button--${variant}`,
        `ko-icon-button--${size}`,
        className,
      )}
      {...rest}
    >
      <Icon name={icon} size={size === "sm" ? 16 : 20} directional={directional} />
    </button>
  );
}
