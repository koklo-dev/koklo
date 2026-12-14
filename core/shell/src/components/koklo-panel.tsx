import { IconButton } from "@koklo/ui";
import { type ReactNode, useEffect, useRef } from "react";
import { useShellInternals } from "../shell-context.tsx";
import { KokloTile } from "./module-tile.tsx";

/**
 * Focus moves into the panel when it opens and goes back to what had it (the dock's Koklo, a window) when it closes
 * (KO-025).
 */
function usePanelFocus() {
  const panel = useRef<HTMLElement>(null);
  useEffect(() => {
    const opener = document.activeElement;
    const element = panel.current;
    element?.focus({ preventScroll: true });
    return () => {
      const active = document.activeElement;
      const lost = !active || active === document.body || element?.contains(active);
      if (lost && opener instanceof HTMLElement && opener.isConnected)
        opener.focus({ preventScroll: true });
    };
  }, []);
  return panel;
}

/**
 * Koklo's panel, opened from the dock; Escape closes it (the shell's shortcuts). Its conversation arrives with the
 * agent; until then it says so. Streamed answers use `StreamedText` of @koklo/ui, said once complete (KO-025).
 */
export function KokloPanel({ children, onClose }: { children: ReactNode; onClose(): void }) {
  const { m } = useShellInternals();
  const panel = usePanelFocus();
  return (
    <aside
      ref={panel}
      tabIndex={-1}
      aria-label={m["shell.dock.koklo"]()}
      className="ko-shell-panel ko-shell-koklo"
    >
      <div className="ko-shell-koklo__head">
        <KokloTile size={32} letter={m["shell.brand.mark"]()} />
        <span className="ko-shell-koklo__name">{m["shell.dock.koklo"]()}</span>
        <IconButton icon="close" label={m["shell.koklo.close"]()} onClick={onClose} />
      </div>
      <div className="ko-shell-koklo__body">
        {children ?? <p className="ko-shell-koklo__soon">{m["shell.koklo.soon"]()}</p>}
      </div>
    </aside>
  );
}
