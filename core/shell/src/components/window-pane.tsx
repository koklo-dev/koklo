import { createContext, type ReactNode, useContext } from "react";
import { createPortal } from "react-dom";

/** The end column of the window a screen is rendered in, where its contextual panel goes. */
export const WindowPaneContext = createContext<HTMLElement | null>(null);

/**
 * A screen's contextual panel (a detail, comments, a preview): drawn in the end column of the
 * screen's own window, inside its frame, never as a separate block floating over it (rule "one window, one block" of
 * docs/guides/ux-rules.md). The window makes room for it and its content shrinks; it moves, resizes and overlaps other
 * windows with the window. Outside a window (a test, a page with no shell) it is rendered where it stands. Never for
 * Koklo, which always floats on its own.
 */
export function WindowPane({ children }: { children: ReactNode }) {
  const pane = useContext(WindowPaneContext);
  return pane ? createPortal(children, pane) : children;
}
