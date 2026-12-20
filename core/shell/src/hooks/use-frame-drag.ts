import { type PointerEvent, useEffect, useRef, useState } from "react";
import {
  type Frame,
  moveFrame,
  type ResizeEdges,
  resizeFrame,
  type Size,
} from "../state/window-state.ts";

export type DragKind = "move" | ResizeEdges;

interface DragStart {
  readonly x: number;
  readonly y: number;
  readonly frame: Frame;
  readonly kind: DragKind;
}

/**
 * Moving and resizing a window. The frame follows the pointer locally (a `transform`, no layout of the desktop) and
 * is saved once, when the pointer is released.
 *
 * A drag never outlives its pointer: it is dropped without a save when the window gets locked (docked beside Koklo,
 * whose handlers go away before the release can reach them), when the capture is lost, and on a move with no button
 * pressed. A locked window does not start a drag at all.
 */
export function useFrameDrag(
  frame: Frame,
  viewport: Size,
  onCommit: (frame: Frame) => void,
  locked = false,
) {
  const [live, setLive] = useState<Frame | null>(null);
  const start = useRef<DragStart | null>(null);

  const cancel = () => {
    start.current = null;
    setLive(null);
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: only the moment the window gets locked matters.
  useEffect(() => {
    if (locked) cancel();
  }, [locked]);

  const follow = (event: PointerEvent<HTMLElement>) => {
    const from = start.current;
    if (!from) return;
    // The button was released where this window could not see it: no pointer is holding the drag any more.
    if (event.buttons === 0) {
      cancel();
      return;
    }
    const dx = event.clientX - from.x;
    const dy = event.clientY - from.y;
    setLive(
      from.kind === "move"
        ? moveFrame(from.frame, dx, dy, viewport)
        : resizeFrame(from.frame, from.kind, dx, dy, viewport),
    );
  };
  const finish = () => {
    if (start.current && live) onCommit(live);
    start.current = null;
    setLive(null);
  };

  const handlers = (kind: DragKind) => ({
    onPointerDown(event: PointerEvent<HTMLElement>) {
      if (locked || event.button !== 0) return;
      if (kind === "move" && (event.target as HTMLElement).closest("button, a, input")) return;
      start.current = { x: event.clientX, y: event.clientY, frame, kind };
      try {
        event.currentTarget.setPointerCapture(event.pointerId);
      } catch {
        // No active pointer (a synthetic event): the drag still follows moves over the element.
      }
    },
    onPointerMove: follow,
    onPointerUp: finish,
    onPointerCancel: finish,
    onLostPointerCapture: cancel,
  });

  return { frame: live ?? frame, dragging: live !== null, handlers };
}
