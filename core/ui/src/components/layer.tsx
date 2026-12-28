import { createContext, type ReactNode, useContext } from "react";
import { createPortal } from "react-dom";

const LayerContext = createContext<HTMLElement | null>(null);

/**
 * Says where the overlays below (dialogs, menus, popovers) are mounted: the shell gives its own root, so they follow its
 * theme and direction instead of landing in document.body.
 */
export function LayerProvider({
  container,
  children,
}: {
  container: HTMLElement | null;
  children: ReactNode;
}) {
  return <LayerContext.Provider value={container}>{children}</LayerContext.Provider>;
}

/** Where an overlay is portalled: its own `container`, else the provider's, else document.body (undefined). */
export function useLayerContainer(container?: HTMLElement | null): HTMLElement | undefined {
  const inherited = useContext(LayerContext);
  return container ?? inherited ?? undefined;
}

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
