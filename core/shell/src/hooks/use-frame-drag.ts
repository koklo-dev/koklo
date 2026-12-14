import { type PointerEvent, useRef, useState } from "react";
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
 */
export function useFrameDrag(frame: Frame, viewport: Size, onCommit: (frame: Frame) => void) {
  const [live, setLive] = useState<Frame | null>(null);
  const start = useRef<DragStart | null>(null);

  const follow = (event: PointerEvent<HTMLElement>) => {
    const from = start.current;
    if (!from) return;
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
      if (event.button !== 0) return;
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
  });

  return { frame: live ?? frame, dragging: live !== null, handlers };
}
