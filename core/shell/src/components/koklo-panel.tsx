import { cx, IconButton, useAnnounce } from "@koklo/ui";
import {
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from "react";
import { useShellInternals } from "../shell-context.tsx";
import {
  cornerAfterArrow,
  isArrow,
  type KokloCorner,
  snapCorner,
  toPhysical,
} from "../state/koklo-window.ts";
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

interface Drag {
  readonly x: number;
  readonly y: number;
  readonly rect: DOMRect;
}

/** Keeps the dragged window whole inside the viewport: the move is limited so no edge leaves it. */
function clampMove(drag: Drag, dx: number, dy: number) {
  const { rect } = drag;
  return {
    x: Math.min(Math.max(dx, -rect.left), window.innerWidth - rect.right),
    y: Math.min(Math.max(dy, -rect.top), window.innerHeight - rect.bottom),
  };
}

/**
 * Moving the small window (KO-207): by the pointer (the window follows it, then snaps to the nearest corner when
 * released) or by the arrow keys on the grip (each press sends it to the corner on that side, announced aloud).
 */
function useCornerMove(
  panel: React.RefObject<HTMLElement | null>,
  corner: KokloCorner,
  onCorner: (corner: KokloCorner) => void,
) {
  const { m, direction } = useShellInternals();
  const announce = useAnnounce();
  const start = useRef<Drag | null>(null);
  const [offset, setOffset] = useState<{ x: number; y: number } | null>(null);

  const moveTo = (next: KokloCorner) => {
    onCorner(next);
    const { vertical, horizontal } = toPhysical(next, direction);
    announce(m[`shell.koklo.moved.${vertical}.${horizontal}`]());
  };
  const finish = (event: PointerEvent<HTMLElement>) => {
    const from = start.current;
    start.current = null;
    if (!from) return;
    const { x, y } = clampMove(from, event.clientX - from.x, event.clientY - from.y);
    setOffset(null);
    if (x === 0 && y === 0) return;
    const center = {
      x: from.rect.left + from.rect.width / 2 + x,
      y: from.rect.top + from.rect.height / 2 + y,
    };
    const viewport = { width: window.innerWidth, height: window.innerHeight };
    moveTo(snapCorner(center, viewport, direction));
  };

  return {
    offset,
    pointer: {
      onPointerDown(event: PointerEvent<HTMLElement>) {
        const target = event.target as HTMLElement;
        const grip = target.closest("[data-koklo-grip]");
        if (event.button !== 0 || !panel.current) return;
        if (!grip && (target.closest("button") || !target.closest(".ko-shell-koklo__head"))) return;
        start.current = {
          x: event.clientX,
          y: event.clientY,
          rect: panel.current.getBoundingClientRect(),
        };
        try {
          event.currentTarget.setPointerCapture(event.pointerId);
        } catch {
          // A synthetic pointer: the drag still follows the moves over the window.
        }
      },
      onPointerMove(event: PointerEvent<HTMLElement>) {
        const from = start.current;
        if (from) setOffset(clampMove(from, event.clientX - from.x, event.clientY - from.y));
      },
      onPointerUp: finish,
      onPointerCancel() {
        start.current = null;
        setOffset(null);
      },
    },
    key(event: KeyboardEvent<HTMLElement>) {
      if (!isArrow(event.key)) return;
      event.preventDefault();
      const next = cornerAfterArrow(corner, event.key, direction);
      if (next.block !== corner.block || next.inline !== corner.inline) moveTo(next);
    },
  };
}

/**
 * Koklo's panel, opened from the dock; Escape closes it (the shell's shortcuts). The conversation is the host's
 * (`Shell`'s `koklo` prop, KO-206); without one the panel says Koklo is coming. The expand button enlarges the panel
 * over the desktop (FinKokloPleinEcran), where the conversation list opens on the left. The small-window button turns
 * it into a floating window (FinKokloPetite) that moves between the four corners (FinKokloPetiteDeplacee); it is the
 * same element, so the conversation goes on untouched.
 */
export function KokloPanel({
  children,
  onClose,
  where,
  expanded,
  onToggleExpanded,
  small,
  corner,
  onToggleSmall,
  onCorner,
}: {
  children: ReactNode;
  onClose(): void;
  /** The line under the name: where Koklo is working ("In Idea"). */
  where: string;
  expanded: boolean;
  onToggleExpanded(): void;
  /** Koklo is a small floating window (never together with `expanded`). */
  small: boolean;
  corner: KokloCorner;
  onToggleSmall(): void;
  onCorner(corner: KokloCorner): void;
}) {
  const { m } = useShellInternals();
  const panel = usePanelFocus();
  const move = useCornerMove(panel, corner, onCorner);
  return (
    <aside
      ref={panel}
      tabIndex={-1}
      aria-label={m["shell.dock.koklo"]()}
      className={cx(
        "ko-shell-panel",
        "ko-shell-koklo",
        expanded && "is-expanded",
        small && "is-small",
      )}
      data-corner={small ? `${corner.block}-${corner.inline}` : undefined}
      style={
        small && move.offset
          ? { translate: `${move.offset.x}px ${move.offset.y}px`, animation: "none" }
          : undefined
      }
      {...(small ? move.pointer : {})}
    >
      {small ? (
        <button
          type="button"
          data-koklo-grip
          className="ko-shell-koklo__grip"
          aria-label={m["shell.koklo.move"]()}
          title={m["shell.koklo.moveHint"]()}
          onKeyDown={move.key}
        >
          <span aria-hidden="true" />
        </button>
      ) : null}
      <div className={cx("ko-shell-koklo__head", expanded && "is-ruled")}>
        <KokloTile size={32} letter={m["shell.brand.mark"]()} />
        <span className="ko-shell-koklo__title">
          <span className="ko-shell-koklo__name">{m["shell.dock.koklo"]()}</span>
          <span className="ko-shell-koklo__where">{where}</span>
        </span>
        <IconButton
          icon={small ? "dock_to_right" : "picture_in_picture_alt"}
          label={small ? m["shell.koklo.panel"]() : m["shell.koklo.small"]()}
          onClick={onToggleSmall}
        />
        {small ? null : (
          <IconButton
            icon={expanded ? "close_fullscreen" : "open_in_full"}
            label={expanded ? m["shell.koklo.shrink"]() : m["shell.koklo.expand"]()}
            onClick={onToggleExpanded}
          />
        )}
        <IconButton icon="close" label={m["shell.koklo.close"]()} onClick={onClose} />
      </div>
      <div className="ko-shell-koklo__body">
        {children ?? <p className="ko-shell-koklo__soon">{m["shell.koklo.soon"]()}</p>}
      </div>
    </aside>
  );
}
