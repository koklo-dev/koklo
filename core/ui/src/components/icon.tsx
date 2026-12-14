import type { HTMLAttributes } from "react";
import { cx } from "../class-names.ts";

export interface IconProps extends Omit<HTMLAttributes<HTMLSpanElement>, "children"> {
  /** Material Symbols Rounded name, such as "search" or "chevron_left". */
  name: string;
  size?: number;
  /** Mirror the glyph in right-to-left layouts (arrows, chevrons). */
  directional?: boolean;
}

/**
 * Decorative icon, hidden from assistive technology: the control that holds it carries the label.
 * Icons are for what does not change (apps, fixed entries), never for what a person creates (ux-rules.md).
 */
export function Icon({ name, size = 20, directional, className, style, ...rest }: IconProps) {
  return (
    <span
      aria-hidden="true"
      className={cx("ko-icon", directional && "ko-icon--directional", className)}
      style={{ fontSize: size, ...style }}
      {...rest}
    >
      {name}
    </span>
  );
}
