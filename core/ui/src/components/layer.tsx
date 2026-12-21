import type { ReactNode } from "react";
import { createPortal } from "react-dom";

/**
 * Renders its children inside `container` (the shell's layer, so they follow its theme and sit above the windows), or
 * where it stands when there is none (tests, a page without a shell). For a panel that is neither a dialog nor a menu.
 */
export function Layer({
  container,
  children,
}: {
  container: HTMLElement | null | undefined;
  children: ReactNode;
}) {
  return container ? createPortal(children, container) : children;
}
