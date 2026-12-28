import { createContext, useContext, useEffect } from "react";

/** Sets the line under the app's name in the window's sidebar, in place of the manifest's. */
export const WindowSubtitleContext = createContext<((text: string | undefined) => void) | null>(
  null,
);

/**
 * A screen's own line under its app's name, when what it shows changes what there is to say ("Not in v0.1.0"). Given
 * back when the screen leaves or passes `undefined`; outside a window (a test) it does nothing.
 */
export function useWindowSubtitle(text: string | undefined): void {
  const set = useContext(WindowSubtitleContext);
  useEffect(() => {
    if (!set || text === undefined) return;
    set(text);
    return () => set(undefined);
  }, [set, text]);
}
