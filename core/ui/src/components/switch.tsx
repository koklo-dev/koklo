import type { ButtonHTMLAttributes, ReactNode, Ref } from "react";
import { cx } from "../class-names.ts";

export interface SwitchProps
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "onChange" | "children"> {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  /** What sits before the track (an icon, a label and a short state); the whole row toggles. */
  children?: ReactNode;
  ref?: Ref<HTMLButtonElement>;
}

/** An on / off setting that applies at once ("Ne pas déranger"). A button with `role="switch"`. */
export function Switch({
  checked,
  onCheckedChange,
  children,
  className,
  type = "button",
  ...rest
}: SwitchProps) {
  return (
    <button
      type={type}
      role="switch"
      aria-checked={checked}
      className={cx("ko-switch", className)}
      onClick={() => onCheckedChange(!checked)}
      {...rest}
    >
      {children}
      <span aria-hidden="true" className="ko-switch__track" data-state={checked ? "on" : "off"}>
        <span className="ko-switch__knob" />
      </span>
    </button>
  );
}
