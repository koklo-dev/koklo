import type { HTMLAttributes, ReactNode } from "react";
import { cx } from "../class-names.ts";

/** new / changed / retired mark versioned items against the previous version; the others are plain states. */
export type BadgeTone = "new" | "changed" | "retired" | "neutral" | "info" | "koklo";

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: BadgeTone;
  children: ReactNode;
}

export function Badge({ tone = "neutral", className, children, ...rest }: BadgeProps) {
  return (
    <span className={cx("ko-badge", `ko-badge--${tone}`, className)} {...rest}>
      {children}
    </span>
  );
}
