import { type FocusEvent, useCallback, useEffect, useRef, useState } from "react";
import { type BarEdge, edgeNear } from "../state/edges.ts";

/** A revealed bar waits this long after the pointer leaves before hiding again, so a small slip does not hide it. */
export const HIDE_DELAY = 600;

export interface BarRevealOptions {
  /** True when a full-screen window is in front: the bars hide in the edges. */
  readonly active: boolean;
  /** True while a panel is open: bars neither come back from an edge nor hide, they stay as they are. */
  readonly frozen: boolean;
  readonly direction: "ltr" | "rtl";
}

export interface BarHandlers {
  onPointerEnter(): void;
  onPointerLeave(): void;
  onFocus(): void;
  onBlur(event: FocusEvent<HTMLElement>): void;
}

/** Calls back on every pointer move during full screen with the edge the pointer is near, if any. */
function useEdgeApproach(
  active: boolean,
  direction: "ltr" | "rtl",
  onMove: (edge: BarEdge | undefined) => void,
) {
  const callback = useRef(onMove);
  callback.current = onMove;
  useEffect(() => {
    if (!active) return;
    const listener = (event: PointerEvent) => {
      const viewport = { width: window.innerWidth, height: window.innerHeight };
      callback.current(edgeNear({ x: event.clientX, y: event.clientY }, viewport, direction));
    };
    document.addEventListener("pointermove", listener);
    return () => document.removeEventListener("pointermove", listener);
  }, [active, direction]);
}

/**
 * Full-screen bars: hidden until the pointer comes within 8 px of their edge, or keyboard focus reaches them
 * (KO-025). They hide again once neither the pointer nor the focus is on them.
 */
export function useBarReveal({ active, frozen, direction }: BarRevealOptions) {
  const [revealed, setRevealed] = useState<BarEdge | null>(null);
  const pointerOn = useRef<BarEdge | null>(null);
  const focusOn = useRef<BarEdge | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const frozenRef = useRef(frozen);
  frozenRef.current = frozen;

  const cancelHide = useCallback(() => {
    clearTimeout(timer.current);
    timer.current = undefined;
  }, []);
  const scheduleHide = useCallback(() => {
    if (timer.current !== undefined) return;
    timer.current = setTimeout(() => {
      timer.current = undefined;
      if (!pointerOn.current && !focusOn.current && !frozenRef.current) setRevealed(null);
    }, HIDE_DELAY);
  }, []);

  useEffect(() => {
    if (!active) {
      cancelHide();
      setRevealed(null);
    }
    return cancelHide;
  }, [active, cancelHide]);
  useEdgeApproach(active, direction, (edge) => {
    if (frozenRef.current) return;
    if (edge) {
      cancelHide();
      setRevealed(edge);
    } else if (!pointerOn.current && !focusOn.current) {
      scheduleHide();
    }
  });

  const handlers = (edge: BarEdge): BarHandlers => ({
    onPointerEnter() {
      pointerOn.current = edge;
      cancelHide();
    },
    onPointerLeave() {
      pointerOn.current = null;
      if (active) scheduleHide();
    },
    onFocus() {
      focusOn.current = edge;
      cancelHide();
      if (active) setRevealed(edge);
    },
    onBlur(event) {
      if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
      focusOn.current = null;
      if (active) scheduleHide();
    },
  });

  return {
    /** Whether a bar is on screen: always outside full screen. */
    shown: (edge: BarEdge) => !active || revealed === edge,
    handlers,
  };
}
