import type { Size } from "./window-state.ts";

/** The floating bars, by the screen edge they hide in during full screen. */
export const BAR_EDGES = ["top", "start", "bottom"] as const;
export type BarEdge = (typeof BAR_EDGES)[number];

/** How close to an edge the pointer must come for a hidden bar to come back. */
export const EDGE_DISTANCE = 8;

export interface Point {
  readonly x: number;
  readonly y: number;
}

/**
 * The edge the pointer is close to, if any. The dock wins in the bottom corners and the top bar in the top corners;
 * the left bar sits on the inline-start side, so on the right in right-to-left languages.
 */
export function edgeNear(
  point: Point,
  viewport: Size,
  direction: "ltr" | "rtl" = "ltr",
  distance: number = EDGE_DISTANCE,
): BarEdge | undefined {
  if (viewport.height - point.y <= distance) return "bottom";
  if (point.y <= distance) return "top";
  const fromStart = direction === "rtl" ? viewport.width - point.x : point.x;
  return fromStart <= distance ? "start" : undefined;
}
