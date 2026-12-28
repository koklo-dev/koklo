/**
 * Window state, as plain functions so it can be tested without a browser.
 * Which windows are open, and which one is in front, lives in the URL (`w`, `f`): a link reopens the same desktop.
 * Where each window sits, its size, full screen and minimized, is remembered per person (`placement-storage.ts`).
 */

export interface Size {
  readonly width: number;
  readonly height: number;
}

export interface Frame extends Size {
  readonly x: number;
  readonly y: number;
}

/** What the desktop remembers of one app's window for one person. */
export interface Placement extends Frame {
  readonly fullScreen: boolean;
  readonly minimized: boolean;
}

export type Placements = Readonly<Record<string, Placement>>;

/** Open windows, back to front: the last one is drawn on top. */
export interface OpenWindows {
  readonly order: readonly string[];
  readonly focused: string | undefined;
}

/** The URL's view of the open windows. */
export interface WindowsParams {
  readonly w?: string | undefined;
  readonly f?: string | undefined;
  /** The page of the window in front, for an app that keeps it in the address (`pathInUrl`). */
  readonly at?: string | undefined;
}

export const MIN_SIZE: Size = { width: 360, height: 240 };
/** Room kept at the top for the floating top bar, so a window never hides under it. */
export const TOP_INSET = 76;
/** Room kept at the bottom for the dock. */
export const BOTTOM_INSET = 100;
/**
 * Room kept on the start side. The app's sections are inside its window (rule "one window, one block", 22/12/2026),
 * so there is no left bar to leave room for: the same margin as on the end side.
 */
export const START_INSET = 20;
/** Room kept on the end side, as on the boards. */
const END_MARGIN = 20;
/**
 * What Koklo's panel takes on the end side when it stands beside a window (KO-209): its 380 px, the 20 px margin of
 * the screen's edge and 20 px between the two (FinKokloACote). Koklo is a floating panel of its own, never part of a
 * window (Jo, 22/12/2026), so the gap stays.
 */
export const BESIDE_RESERVE = 420;
/** How much of a window must stay on screen to be grabbed again. */
const GRAB_MARGIN = 96;
const CASCADE = 32;

export function parseWindows(
  params: WindowsParams,
  isKnown: (key: string) => boolean,
): OpenWindows {
  const order = [...new Set((params.w ?? "").split(",").filter((key) => key && isKnown(key)))];
  const focused = params.f && order.includes(params.f) ? params.f : order.at(-1);
  return { order, focused };
}

export function formatWindows(state: OpenWindows): WindowsParams {
  return {
    w: state.order.length > 0 ? state.order.join(",") : undefined,
    f: state.order.length > 0 ? state.focused : undefined,
  };
}

/** Brings a window to the front, opening it if needed. */
export function focusWindow(state: OpenWindows, key: string): OpenWindows {
  return { order: [...state.order.filter((item) => item !== key), key], focused: key };
}

export const openWindow = focusWindow;

export function closeWindow(state: OpenWindows, key: string): OpenWindows {
  const order = state.order.filter((item) => item !== key);
  const focused = state.focused === key ? order.at(-1) : state.focused;
  return { order, focused };
}

/** The window people see on top: the focused one, unless it is minimized. */
export function frontWindow(state: OpenWindows, placements: Placements): string | undefined {
  const visible = state.order.filter((key) => !placements[key]?.minimized);
  return state.focused && visible.includes(state.focused) ? state.focused : visible.at(-1);
}

/**
 * The next window to the front, as the keyboard shortcut does (KO-025): the one at the back of the visible windows
 * comes forward; backward, the one in front goes to the back. Minimized windows are skipped.
 */
export function cycleWindows(
  state: OpenWindows,
  placements: Placements,
  backward = false,
): OpenWindows {
  const visible = state.order.filter((key) => !placements[key]?.minimized);
  const front = frontWindow(state, placements);
  if (visible.length < 2 || !front) return state;
  if (!backward) return focusWindow(state, visible[0] as string);
  const rest = visible.filter((key) => key !== front);
  return { order: [front, ...state.order.filter((key) => key !== front)], focused: rest.at(-1) };
}

/** Where a window opens the first time: cascaded from the start margin (the right one in RTL), inside the screen. */
export function defaultPlacement(
  index: number,
  viewport: Size,
  direction: "ltr" | "rtl" = "ltr",
): Placement {
  // The first window fills the room between the top bar and the dock; the next ones cascade inside it.
  const step = (index % 6) * CASCADE;
  const width = Math.max(MIN_SIZE.width, viewport.width - START_INSET - END_MARGIN - step);
  const height = Math.max(MIN_SIZE.height, viewport.height - TOP_INSET - BOTTOM_INSET - step);
  const fromStart = START_INSET + step;
  const x = direction === "rtl" ? viewport.width - fromStart - width : fromStart;
  const frame = clampFrame({ x, y: TOP_INSET + step, width, height }, viewport);
  return { ...frame, fullScreen: false, minimized: false };
}

/**
 * Whether a window can shrink to leave Koklo's panel room and stay usable. Below that, Koklo stays a side panel
 * rather than cover the window it is meant to leave whole.
 */
export function besideFits(viewport: Size): boolean {
  return (
    viewport.width - BESIDE_RESERVE - END_MARGIN >= MIN_SIZE.width &&
    viewport.height - TOP_INSET - BOTTOM_INSET >= MIN_SIZE.height
  );
}

/**
 * The frame a window is drawn in while Koklo stands beside it: from the screen's start margin to the panel, at the
 * panel's height, so no part of it is covered. It is only drawn: the window's own placement is left alone, which is
 * how it gets back its exact previous frame.
 */
export function besideFrame(viewport: Size, direction: "ltr" | "rtl" = "ltr"): Frame {
  const width = viewport.width - BESIDE_RESERVE - END_MARGIN;
  return {
    x: direction === "rtl" ? BESIDE_RESERVE : END_MARGIN,
    y: TOP_INSET,
    width,
    height: viewport.height - TOP_INSET - BOTTOM_INSET,
  };
}

export function placementOf(
  placements: Placements,
  key: string,
  index: number,
  viewport: Size,
  direction: "ltr" | "rtl" = "ltr",
): Placement {
  return placements[key] ?? defaultPlacement(index, viewport, direction);
}

/** Keeps a window at least its minimum size and grabbable: its title bar stays on screen. */
export function clampFrame(frame: Frame, viewport: Size): Frame {
  const width = Math.max(MIN_SIZE.width, Math.round(frame.width));
  const height = Math.max(MIN_SIZE.height, Math.round(frame.height));
  const x = clamp(Math.round(frame.x), GRAB_MARGIN - width, viewport.width - GRAB_MARGIN);
  const y = clamp(Math.round(frame.y), 0, Math.max(0, viewport.height - 48));
  return { x, y, width, height };
}

export function moveFrame(frame: Frame, dx: number, dy: number, viewport: Size): Frame {
  return clampFrame({ ...frame, x: frame.x + dx, y: frame.y + dy }, viewport);
}

/** The physical sides a resize handle drags. */
export interface ResizeEdges {
  readonly left?: boolean;
  readonly right?: boolean;
  readonly bottom?: boolean;
}

/** Resizes from the dragged sides; dragging the left side moves the window so its right side stays put. */
export function resizeFrame(
  frame: Frame,
  edges: ResizeEdges,
  dx: number,
  dy: number,
  viewport: Size,
): Frame {
  let { x, width, height } = frame;
  if (edges.right) width = Math.max(MIN_SIZE.width, width + dx);
  if (edges.left) {
    const next = Math.max(MIN_SIZE.width, width - dx);
    x += width - next;
    width = next;
  }
  if (edges.bottom) height = Math.max(MIN_SIZE.height, height + dy);
  return clampFrame({ ...frame, x, width, height }, viewport);
}

export function updatePlacement(
  placements: Placements,
  key: string,
  base: Placement,
  change: Partial<Placement>,
): Placements {
  return { ...placements, [key]: { ...(placements[key] ?? base), ...change } };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), Math.max(min, max));
}
