import { createContext, type ReactNode, useContext, useLayoutEffect } from "react";
import { createPortal } from "react-dom";

/** The end column of the window a screen is rendered in, where its contextual panel goes. */
export const WindowPaneContext = createContext<HTMLElement | null>(null);

/** The custom property that sets the end column's width (`.ko-shell-window__pane`). */
export const PANE_WIDTH = "--ko-window-pane-width";

/**
 * A screen's contextual panel (a detail, comments, a preview): drawn in the end column of the
 * screen's own window, inside its frame, never as a separate block floating over it (rule "one window, one block" of
 * docs/guides/ux-rules.md). The window makes room for it and its content shrinks; it moves, resizes and overlaps other
 * windows with the window. Outside a window (a test, a page with no shell) it is rendered where it stands. Never for
 * Koklo, which always floats on its own. `width` (px) narrows or widens the column for this panel (380 px by default,
 * never more than 42 % of the window); an inspector takes 300 (KO-705).
 */
export function WindowPane({ children, width }: { children: ReactNode; width?: number }) {
  const pane = useContext(WindowPaneContext);
  useLayoutEffect(() => {
    if (!pane || width === undefined) return;
    pane.style.setProperty(PANE_WIDTH, `${width}px`);
    return () => {
      pane.style.removeProperty(PANE_WIDTH);
    };
  }, [pane, width]);
  return pane ? createPortal(children, pane) : children;
}
