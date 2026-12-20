import type { KeyValueStorage } from "./placement-storage.ts";

/**
 * Koklo's small window (KO-207): where it stands among the four corners of the desktop, and whether the person left
 * Koklo as a small window rather than a side panel. Kept per person in the browser, like the windows' places.
 * Corners are logical (start and end of a line), so the window follows the reading direction.
 */
export type KokloBlock = "top" | "bottom";
export type KokloInline = "start" | "end";

export interface KokloCorner {
  readonly block: KokloBlock;
  readonly inline: KokloInline;
}

export interface KokloWindow {
  /** Koklo is a small floating window instead of the side panel. */
  readonly small: boolean;
  readonly corner: KokloCorner;
}

/** As on FinKokloPetite: the small window waits at the bottom end, above the dock. */
export const DEFAULT_KOKLO_WINDOW: KokloWindow = {
  small: false,
  corner: { block: "bottom", inline: "end" },
};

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
    const { small, corner } = parsed as { small?: unknown; corner?: unknown };
    const { block, inline } = (corner ?? {}) as { block?: unknown; inline?: unknown };
    return {
      small: small === true,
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
