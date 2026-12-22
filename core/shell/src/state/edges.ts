import type { Size } from "./window-state.ts";

/**
 * The floating bars, by the screen edge they hide in during full screen. The app's sections are inside its window
 * (rule "one window, one block"), so no bar hides on the start side.
 */
export const BAR_EDGES = ["top", "bottom"] as const;
export type BarEdge = (typeof BAR_EDGES)[number];

/** How close to an edge the pointer must come for a hidden bar to come back. */
export const EDGE_DISTANCE = 8;

export interface Point {
  readonly x: number;
  readonly y: number;
}

/**
 * The edge the pointer is close to, if any. The dock wins in the bottom corners and the top bar in the top corners.
 */
export function edgeNear(
  point: Point,
  viewport: Size,
  distance: number = EDGE_DISTANCE,
): BarEdge | undefined {
  if (viewport.height - point.y <= distance) return "bottom";
  return point.y <= distance ? "top" : undefined;
}
