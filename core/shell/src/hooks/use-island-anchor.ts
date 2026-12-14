import { useMemo, useRef } from "react";

/**
 * The panels of the top bar (notifications, quick actions) line up with the bar's island that holds their button:
 * 8 px under it, flush with its end, as on the boards FinNotifications and FinActionsRapides.
 */
export function useIslandAnchor() {
  const trigger = useRef<HTMLButtonElement | null>(null);
  const anchor = useMemo(
    () => ({
      getBoundingClientRect: () => {
        const button = trigger.current;
        return (
          button?.closest(".ko-shell-island") ??
          button ??
          document.body
        ).getBoundingClientRect();
      },
    }),
    [],
  );
  return { trigger, anchor };
}
