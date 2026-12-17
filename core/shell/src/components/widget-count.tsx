import type { ReactNode } from "react";

/**
 * The figure at the end of a widget's header ("3", "2 sur 5"), set by the widget itself in its content: the card puts
 * it on the title's line.
 */
export function WidgetCount({ children }: { children: ReactNode }) {
  return <span className="ko-shell-widget__count">{children}</span>;
}
