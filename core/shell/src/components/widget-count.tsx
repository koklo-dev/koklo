import { createContext, type ReactNode, useContext, useEffect } from "react";

/**
 * The figure at the end of a widget's header ("3", "2 sur 5"), set by the widget itself in its content: the card puts
 * it on the title's line.
 */
export function WidgetCount({ children }: { children: ReactNode }) {
  return <span className="ko-shell-widget__count">{children}</span>;
}

/** Sets the title of the widget it is in; the slot gives the context. */
export const WidgetTitleContext = createContext<((title: string | undefined) => void) | null>(null);

/**
 * Replaces the widget's title, from the manifest, with words of its own content: the project card says the project and
 * the version the desktop follows ("Portail de réservation · v0.2.0", KO-603). Renders nothing; the manifest's title
 * comes back when it goes.
 */
export function WidgetTitle({ children }: { children: string }) {
  const set = useContext(WidgetTitleContext);
  useEffect(() => {
    set?.(children);
    return () => set?.(undefined);
  }, [set, children]);
  return null;
}
