import { cx, IconButton, useAnnounce } from "@koklo/ui";
import {
  type AnimationEvent,
  type KeyboardEvent,
  type MouseEvent,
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
  type KokloView,
  nextCorner,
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
  readonly pointerId: number;
  /** Past the threshold: a press that barely moves is a click, not a drag. */
  moved: boolean;
}

/** How far the pointer must go, in pixels, before a press on the window becomes a drag. */
const DRAG_THRESHOLD = 4;

/** Keeps the dragged window whole inside the viewport: the move is limited so no edge leaves it. */
function clampMove(drag: Drag, dx: number, dy: number) {
  const { rect } = drag;
  return {
    x: Math.min(Math.max(dx, -rect.left), window.innerWidth - rect.right),
    y: Math.min(Math.max(dy, -rect.top), window.innerHeight - rect.bottom),
  };
}

const sameCorner = (a: KokloCorner, b: KokloCorner) => a.block === b.block && a.inline === b.inline;

/**
 * Moving the small window (KO-207): by the pointer (the window follows it, then snaps to the nearest corner when
 * released), by the arrow keys on the grip (each press sends it to the corner on that side) or by activating the grip
 * (Enter, Space, a screen reader's click: it goes to the next corner). Each move is announced aloud.
 */
function useCornerMove(
  panel: React.RefObject<HTMLElement | null>,
  corner: KokloCorner,
  onCorner: (corner: KokloCorner) => void,
) {
  const { m, direction } = useShellInternals();
  const announce = useAnnounce();
  const start = useRef<Drag | null>(null);
  // A click that ends a drag is not an activation of the grip.
  const dragged = useRef(false);
  const [offset, setOffset] = useState<{ x: number; y: number } | null>(null);

  const moveTo = (next: KokloCorner) => {
    if (sameCorner(next, corner)) return;
    onCorner(next);
    const { vertical, horizontal } = toPhysical(next, direction);
    announce(m[`shell.koklo.moved.${vertical}.${horizontal}`]());
  };
  const cancel = () => {
    start.current = null;
    setOffset(null);
  };
  const mine = (event: PointerEvent<HTMLElement>) => start.current?.pointerId === event.pointerId;
  const finish = (event: PointerEvent<HTMLElement>) => {
    const from = start.current;
    if (!from || !mine(event)) return;
    start.current = null;
    setOffset(null);
    if (!from.moved) return;
    dragged.current = true;
    window.setTimeout(() => {
      dragged.current = false;
    }, 150);
    const { x, y } = clampMove(from, event.clientX - from.x, event.clientY - from.y);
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
        if (event.button !== 0 || event.isPrimary === false || !panel.current) return;
        if (!grip && (target.closest("button") || !target.closest(".ko-shell-koklo__head"))) return;
        dragged.current = false;
        start.current = {
          x: event.clientX,
          y: event.clientY,
          rect: panel.current.getBoundingClientRect(),
          pointerId: event.pointerId,
          moved: false,
        };
        try {
          event.currentTarget.setPointerCapture(event.pointerId);
        } catch {
          // A synthetic pointer: the drag still follows the moves over the window.
        }
      },
      onPointerMove(event: PointerEvent<HTMLElement>) {
        const from = start.current;
        if (!from || !mine(event)) return;
        const dx = event.clientX - from.x;
        const dy = event.clientY - from.y;
        if (!from.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
        from.moved = true;
        setOffset(clampMove(from, dx, dy));
      },
      onPointerUp: finish,
      onPointerCancel(event: PointerEvent<HTMLElement>) {
        if (mine(event)) cancel();
      },
      onLostPointerCapture(event: PointerEvent<HTMLElement>) {
        if (mine(event)) cancel();
      },
    },
    key(event: KeyboardEvent<HTMLElement>) {
      if (!isArrow(event.key)) return;
      event.preventDefault();
      moveTo(cornerAfterArrow(corner, event.key, direction));
    },
    /** Keyboard and assistive clicks only (`detail` 0): a mouse click on the grip is the start of a drag, not a command. */
    activate(event: MouseEvent<HTMLElement>) {
      if (event.detail === 0 && !dragged.current) moveTo(nextCorner(corner));
    },
  };
}

/**
 * Koklo's panel, opened from the dock; Escape closes it (the shell's shortcuts). The conversation is the host's
 * (`Shell`'s `koklo` prop, KO-206); without one the panel says Koklo is coming. It is in one of four views, never
 * two at once: the side panel; enlarged over the desktop (FinKokloPleinEcran), where the conversation list opens on
 * the left; a small floating window (FinKokloPetite) that moves between the four corners (FinKokloPetiteDeplacee); or
 * docked beside the window in front, at its height, with "Beside <app>" under its name (FinKokloACote). It is always
 * the same element, so the conversation goes on untouched from one view to the other.
 */
export function KokloPanel({
  children,
  onClose,
  where,
  view,
  onToggleExpanded,
  corner,
  onToggleSmall,
  onCorner,
}: {
  children: ReactNode;
  onClose(): void;
  /** The line under the name: where Koklo is working ("In Idea", "Beside Idea"). */
  where: string;
  view: KokloView;
  onToggleExpanded(): void;
  /** Where the small window stands; used in the small view only. */
  corner: KokloCorner;
  onToggleSmall(): void;
  onCorner(corner: KokloCorner): void;
}) {
  const { m } = useShellInternals();
  const panel = usePanelFocus();
  const move = useCornerMove(panel, corner, onCorner);
  const expanded = view === "expanded";
  const small = view === "small";
  // The entrance plays once, when the panel appears; a later change of view or a drop never replays it.
  const [entering, setEntering] = useState(true);
  return (
    <aside
      ref={panel}
      tabIndex={-1}
      aria-label={m["shell.dock.koklo"]()}
      className={cx(
        "ko-shell-panel",
        "ko-shell-koklo",
        entering && "is-entering",
        expanded && "is-expanded",
        small && "is-small",
        view === "beside" && "is-beside",
      )}
      data-corner={small ? `${corner.block}-${corner.inline}` : undefined}
      style={
        small && move.offset ? { translate: `${move.offset.x}px ${move.offset.y}px` } : undefined
      }
      onAnimationEnd={(event: AnimationEvent<HTMLElement>) => {
        if (event.target === event.currentTarget) setEntering(false);
      }}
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
          onClick={move.activate}
        >
          <span aria-hidden="true" />
        </button>
      ) : null}
      <div className={cx("ko-shell-koklo__head", (expanded || view === "beside") && "is-ruled")}>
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
