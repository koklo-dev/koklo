import { cx, IconButton } from "@koklo/ui";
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
 * Koklo's panel, opened from the dock; Escape closes it (the shell's shortcuts). The conversation is the host's
 * (`Shell`'s `koklo` prop, KO-206); without one the panel says Koklo is coming. The expand button enlarges the panel
 * over the desktop (FinKokloPleinEcran), where the conversation list opens on the left.
 */
export function KokloPanel({
  children,
  onClose,
  where,
  expanded,
  onToggleExpanded,
}: {
  children: ReactNode;
  onClose(): void;
  /** The line under the name: where Koklo is working ("In Idea"). */
  where: string;
  expanded: boolean;
  onToggleExpanded(): void;
}) {
  const { m } = useShellInternals();
  const panel = usePanelFocus();
  return (
    <aside
      ref={panel}
      tabIndex={-1}
      aria-label={m["shell.dock.koklo"]()}
      className={cx("ko-shell-panel", "ko-shell-koklo", expanded && "is-expanded")}
    >
      <div className={cx("ko-shell-koklo__head", expanded && "is-ruled")}>
        <KokloTile size={32} letter={m["shell.brand.mark"]()} />
        <span className="ko-shell-koklo__title">
          <span className="ko-shell-koklo__name">{m["shell.dock.koklo"]()}</span>
          <span className="ko-shell-koklo__where">{where}</span>
        </span>
        <IconButton
          icon={expanded ? "close_fullscreen" : "open_in_full"}
          label={expanded ? m["shell.koklo.shrink"]() : m["shell.koklo.expand"]()}
          onClick={onToggleExpanded}
        />
        <IconButton icon="close" label={m["shell.koklo.close"]()} onClick={onClose} />
      </div>
      <div className="ko-shell-koklo__body">
        {children ?? <p className="ko-shell-koklo__soon">{m["shell.koklo.soon"]()}</p>}
      </div>
    </aside>
  );
}
