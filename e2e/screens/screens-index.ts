import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** `docs/screens`: one reference capture per board and variant, and `index.json` that describes them (KO-014). */
export const SCREENS_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "../../docs/screens");

/** Where the comparison writes its report: reference, actual and overlay of each board, uploaded by CI. */
export const REPORT_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "../screens-report");

export type Variant = "light" | "dark" | "phone";

/**
 * Chromium flags for every capture, the board exports and the screens compared with them. On Linux, Chromium takes
 * text antialiasing and hinting from the host's fontconfig, even for the bundled web fonts: the Playwright image in CI
 * asks for slight hinting and RGB subpixel text, a desktop may ask for none, and the same screen then differs on every
 * glyph. Pinned here, text is drawn grayscale and unhinted whatever the machine says.
 */
export const CAPTURE_BROWSER_ARGS: readonly string[] = [
  "--font-render-hinting=none",
  "--disable-lcd-text",
];

/** A rectangle in board pixels (the capture's coordinates). */
export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/**
 * A part of the board compared on its own. `compared` fails the check above its tolerance; `drift` is a known
 * difference with the follow-up that fixes it (reported, never failing, and its tolerance is not loosened);
 * `pending` is a part the app does not build yet.
 */
export interface Region extends Rect {
  readonly name: string;
  readonly status: "compared" | "drift" | "pending";
  /** Share of the region's pixels allowed to differ, from 0 to 1. Defaults to the board's tolerance. */
  readonly tolerance?: number;
  /** For `drift` and `pending`: the ticket or follow-up that closes the gap, and why. */
  readonly reason?: string;
  readonly ticket?: string;
  /**
   * Where the built screen holds this part, in pixels from where the board draws it: a layout rule younger than the board
   * moved it whole, and its content is still compared. `ticket` is that rule (`one-window-rule` or `full-width-rule`)
   * and `reason` says why.
   */
  readonly shift?: { readonly x?: number; readonly y?: number };
  /** Only for these variants (all when absent). */
  readonly variants?: readonly Variant[];
}

/** Painted over in both images before comparing: content that differs on purpose (dates, live counts). */
export type Mask = (Rect | { readonly selector: string }) & { readonly reason: string };

export interface BoardEntry {
  readonly title: string;
  readonly module: string;
  readonly tickets: readonly string[];
  /** Where the export script reads the board: the mockup engine (with its preset) or a static `<Board>.dc.html`. */
  readonly source?: "engine" | "static";
  readonly variants: readonly Variant[];
  readonly viewport?: { readonly width: number; readonly height: number };
  /** The scenario of `e2e/screens/demo-states.ts` that opens the screen with the board's data and panels. */
  readonly demoState?: string;
  /** The `pnpm seed --state <name>` that reproduces the board's data on a running stack, for a person. */
  readonly seedState?: string;
  /** `compared`: screenshots are taken and the compared regions must match. `pending`: reported only. */
  readonly status: "compared" | "pending";
  readonly reason?: string;
  /** For a pending board: the ticket that builds the screen. */
  readonly ticket?: string;
  readonly tolerance: number;
  readonly regions?: readonly Region[];
  readonly masks?: readonly Mask[];
}

export interface ScreensIndex {
  readonly boards: Readonly<Record<string, BoardEntry>>;
}

export function loadIndex(): ScreensIndex {
  return JSON.parse(readFileSync(join(SCREENS_DIR, "index.json"), "utf8")) as ScreensIndex;
}

export function referencePath(board: string, variant: Variant): string {
  return join(SCREENS_DIR, `${board}.${variant}.png`);
}

export function viewportOf(entry: BoardEntry, variant: Variant): { width: number; height: number } {
  if (variant === "phone") return { width: 390, height: 844 };
  return { width: entry.viewport?.width ?? 1440, height: entry.viewport?.height ?? 900 };
}

/**
 * Where the pointer rests while a screen or a board is captured: away from the edges that bring hidden bars back in
 * full screen (the pointer would otherwise sit at 0,0, on the top-left corner) and from anything with a hover state.
 */
export const POINTER_PARK = { x: 1430, y: 450 } as const;

/**
 * The boards' day and time: Thursday 12 February 2026, 10:50 in Lomé, in the middle of sprint 2 and three days after
 * Marie signed v0.1.0 ("10:42", "hier", "9 févr." on FinNotifications). Screens are captured at that time.
 */
export const BOARD_NOW = new Date("2026-02-12T10:50:00Z");
