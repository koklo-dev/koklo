import { useCallback, useState } from "react";
import {
  type KokloCorner,
  type KokloMode,
  type KokloView,
  type KokloWindow,
  loadKokloWindow,
  saveKokloWindow,
} from "../state/koklo-window.ts";
import type { KeyValueStorage } from "../state/placement-storage.ts";

/**
 * How Koklo stands (KO-207, KO-209): one view at a time, among `panel`, `small`, `beside` and `expanded`. The mode and
 * the small window's corner are remembered per person; `expanded` is the panel enlarged over the desktop and is not:
 * shrinking or closing Koklo goes back to the mode.
 */
export function useKokloLayout(storage: KeyValueStorage | undefined, personId: string) {
  const [window, setWindow] = useState(() => loadKokloWindow(storage, personId));
  const [view, setView] = useState<KokloView>(window.mode);

  const remember = useCallback(
    (next: KokloWindow) => {
      setWindow(next);
      saveKokloWindow(storage, personId, next);
    },
    [storage, personId],
  );

  return {
    /** What the panel shows now. */
    view,
    /** The mode Koklo goes back to when it is no longer enlarged. */
    mode: window.mode,
    corner: window.corner,
    setMode(mode: KokloMode) {
      if (mode !== window.mode) remember({ ...window, mode });
      setView(mode);
    },
    setCorner(corner: KokloCorner) {
      remember({ ...window, corner });
    },
    expand: () => setView("expanded"),
    /** Closing Koklo ends the enlarged view. */
    rest: () => setView(window.mode),
  };
}

export type KokloLayout = ReturnType<typeof useKokloLayout>;
