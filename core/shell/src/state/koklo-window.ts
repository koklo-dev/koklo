import type { KeyValueStorage } from "./placement-storage.ts";

/**
 * How Koklo stands on the desktop, kept per person in the browser like the windows' places (KO-207, KO-209):
 * - `panel`: the side panel opened from the dock;
 * - `small`: a small window in one of the four corners (FinKokloPetite);
 * - `beside`: docked at the end side next to the window in front, which shrinks to leave it room (FinKokloACote).
 * The modes exclude each other, as on the boards: one value, never a combination of flags. Corners are logical (start
 * and end of a line), so the small window follows the reading direction.
 */
export type KokloMode = "panel" | "small" | "beside";

/**
 * What the panel shows: a mode, or the panel enlarged over the desktop (FinKokloPleinEcran). The enlarged view is
 * never kept: Koklo goes back to its mode when it shrinks or closes.
 */
export type KokloView = KokloMode | "expanded";

export type KokloBlock = "top" | "bottom";
export type KokloInline = "start" | "end";

export interface KokloCorner {
  readonly block: KokloBlock;
  readonly inline: KokloInline;
}

export interface KokloWindow {
  readonly mode: KokloMode;
  /** Where the small window stands; kept while Koklo is in another mode. */
  readonly corner: KokloCorner;
}

/** As on FinKokloPetite: the small window waits at the bottom end, above the dock. */
export const DEFAULT_KOKLO_WINDOW: KokloWindow = {
  mode: "panel",
  corner: { block: "bottom", inline: "end" },
};

const isMode = (value: unknown): value is KokloMode =>
  value === "panel" || value === "small" || value === "beside";

export type Direction = "ltr" | "rtl";

/** A corner as the screen sees it, whatever the reading direction. */
export interface PhysicalCorner {
  readonly vertical: "top" | "bottom";
  readonly horizontal: "left" | "right";
}

export const kokloWindowKey = (personId: string) => `koklo.shell.kokloWindow.${personId}`;

const isBlock = (value: unknown): value is KokloBlock => value === "top" || value === "bottom";
const isInline = (value: unknown): value is KokloInline => value === "start" || value === "end";

export function loadKokloWindow(
  storage: KeyValueStorage | undefined,
  personId: string,
): KokloWindow {
  try {
    const raw = storage?.getItem(kokloWindowKey(personId));
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    if (typeof parsed !== "object" || parsed === null) return DEFAULT_KOKLO_WINDOW;
    const { mode, small, corner } = parsed as { mode?: unknown; small?: unknown; corner?: unknown };
    const { block, inline } = (corner ?? {}) as { block?: unknown; inline?: unknown };
    return {
      // KO-207 kept `{ small, corner }`; that shape is read as a mode.
      mode: isMode(mode) ? mode : small === true ? "small" : "panel",
      corner: isBlock(block) && isInline(inline) ? { block, inline } : DEFAULT_KOKLO_WINDOW.corner,
    };
  } catch {
    return DEFAULT_KOKLO_WINDOW;
  }
}

export function saveKokloWindow(
  storage: KeyValueStorage | undefined,
  personId: string,
  value: KokloWindow,
): void {
  try {
    storage?.setItem(kokloWindowKey(personId), JSON.stringify(value));
  } catch {
    // Storage full or refused: the window is simply not remembered.
  }
}

export function toPhysical(corner: KokloCorner, direction: Direction): PhysicalCorner {
  const start = direction === "ltr" ? "left" : "right";
  const end = direction === "ltr" ? "right" : "left";
  return {
    vertical: corner.block,
    horizontal: corner.inline === "start" ? start : end,
  };
}

export function fromPhysical(corner: PhysicalCorner, direction: Direction): KokloCorner {
  const startSide = direction === "ltr" ? "left" : "right";
  return {
    block: corner.vertical,
    inline: corner.horizontal === startSide ? "start" : "end",
  };
}

/** The corner nearest to a point of the viewport: what a released drag snaps to. */
export function snapCorner(
  point: { x: number; y: number },
  viewport: { width: number; height: number },
  direction: Direction,
): KokloCorner {
  return fromPhysical(
    {
      vertical: point.y < viewport.height / 2 ? "top" : "bottom",
      horizontal: point.x < viewport.width / 2 ? "left" : "right",
    },
    direction,
  );
}

export type Arrow = "ArrowLeft" | "ArrowRight" | "ArrowUp" | "ArrowDown";

export const isArrow = (key: string): key is Arrow =>
  key === "ArrowLeft" || key === "ArrowRight" || key === "ArrowUp" || key === "ArrowDown";

/** An arrow key sends the window to the corner on that side; at the edge it stays where it is. */
export function cornerAfterArrow(
  corner: KokloCorner,
  key: Arrow,
  direction: Direction,
): KokloCorner {
  const physical = toPhysical(corner, direction);
  switch (key) {
    case "ArrowLeft":
      return fromPhysical({ ...physical, horizontal: "left" }, direction);
    case "ArrowRight":
      return fromPhysical({ ...physical, horizontal: "right" }, direction);
    case "ArrowUp":
      return { ...corner, block: "top" };
    case "ArrowDown":
      return { ...corner, block: "bottom" };
  }
}

/** The corner after this one, for a screen reader's activation of the grip: clockwise from the top start. */
export function nextCorner(corner: KokloCorner): KokloCorner {
  if (corner.block === "top") {
    return corner.inline === "start"
      ? { block: "top", inline: "end" }
      : { block: "bottom", inline: "end" };
  }
  return corner.inline === "end"
    ? { block: "bottom", inline: "start" }
    : { block: "top", inline: "start" };
}
