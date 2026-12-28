import { readFileSync } from "node:fs";
import pixelmatch from "pixelmatch";
import { PNG } from "pngjs";
import type { Rect, Region } from "./screens-index.ts";

/** Colour distance under which two pixels count as the same (pixelmatch's `threshold`, 0 to 1). */
export const PIXEL_THRESHOLD = 0.1;

export interface RegionResult {
  readonly region: Region;
  readonly differing: number;
  readonly total: number;
  /** Share of the region's pixels that differ. */
  readonly ratio: number;
  readonly tolerance: number;
  /** `pass`, `fail` (a compared region above its tolerance), or `reported` (drift or pending: never fails). */
  readonly verdict: "pass" | "fail" | "reported";
}

export function readPng(file: string): PNG {
  return PNG.sync.read(readFileSync(file));
}

export function writePng(png: PNG): Buffer {
  return PNG.sync.write(png);
}

/** Clips a rectangle to the image. */
function clip(rect: Rect, image: PNG): Rect {
  const x = Math.max(0, Math.min(image.width, Math.round(rect.x)));
  const y = Math.max(0, Math.min(image.height, Math.round(rect.y)));
  const width = Math.max(0, Math.min(image.width - x, Math.round(rect.width)));
  const height = Math.max(0, Math.min(image.height - y, Math.round(rect.height)));
  return { x, y, width, height };
}

function crop(image: PNG, rect: Rect): PNG {
  const out = new PNG({ width: rect.width, height: rect.height });
  PNG.bitblt(image, out, rect.x, rect.y, rect.width, rect.height, 0, 0);
  return out;
}

/** Paints the masks the same flat colour in both images, so what they cover never counts. */
export function applyMasks(image: PNG, masks: readonly Rect[]): void {
  for (const mask of masks) {
    const { x, y, width, height } = clip(mask, image);
    for (let row = y; row < y + height; row++) {
      for (let col = x; col < x + width; col++) {
        const at = (row * image.width + col) * 4;
        image.data[at] = 255;
        image.data[at + 1] = 0;
        image.data[at + 2] = 255;
        image.data[at + 3] = 255;
      }
    }
  }
}

/** The rectangle of the built screen that holds a region's content; it must lie inside the image. */
function shifted(rect: Rect, shift: Region["shift"], image: PNG): Rect {
  const moved = { ...rect, x: rect.x + (shift?.x ?? 0), y: rect.y + (shift?.y ?? 0) };
  const inside =
    moved.x >= 0 &&
    moved.y >= 0 &&
    moved.x + moved.width <= image.width &&
    moved.y + moved.height <= image.height;
  if (!inside) throw new Error(`The shifted region at ${moved.x},${moved.y} leaves the capture`);
  return moved;
}

/** What a report says of a shifted region: "shift −20,0 · one-window-rule"; empty when it stands in its place. */
export function shiftNote({ shift, ticket }: Region): string {
  if (!shift) return "";
  const signed = (value = 0) => String(value).replace("-", "−");
  return `shift ${signed(shift.x)},${signed(shift.y)} · ${ticket}`;
}

/** Compares one region of two images of the same size. */
export function compareRegion(
  reference: PNG,
  actual: PNG,
  region: Region,
  boardTolerance: number,
): RegionResult {
  const rect = clip(region, reference);
  const total = rect.width * rect.height;
  const differing =
    total === 0
      ? 0
      : pixelmatch(
          crop(reference, rect).data,
          crop(actual, shifted(rect, region.shift, actual)).data,
          undefined,
          rect.width,
          rect.height,
          {
            threshold: PIXEL_THRESHOLD,
          },
        );
  const ratio = total === 0 ? 0 : differing / total;
  const tolerance = region.tolerance ?? boardTolerance;
  const verdict = region.status !== "compared" ? "reported" : ratio > tolerance ? "fail" : "pass";
  return { region, differing, total, ratio, tolerance, verdict };
}

const OUTLINE: Record<Region["status"], [number, number, number]> = {
  compared: [22, 163, 74],
  drift: [217, 54, 62],
  pending: [148, 148, 160],
};

function outline(image: PNG, rect: Rect, colour: readonly [number, number, number]): void {
  const { x, y, width, height } = clip(rect, image);
  const paint = (col: number, row: number) => {
    if (col < 0 || row < 0 || col >= image.width || row >= image.height) return;
    const at = (row * image.width + col) * 4;
    [image.data[at], image.data[at + 1], image.data[at + 2], image.data[at + 3]] = [...colour, 255];
  };
  for (let t = 0; t < 2; t++) {
    for (let col = x; col < x + width; col++) {
      paint(col, y + t);
      paint(col, y + height - 1 - t);
    }
    for (let row = y; row < y + height; row++) {
      paint(x + t, row);
      paint(x + width - 1 - t, row);
    }
  }
}

/**
 * The drift picture: reference, actual and their overlay side by side, like the FinTicketsComparer screen. The overlay
 * is the reference faded with the differing pixels in red; each region is outlined (green compared, red known drift,
 * grey pending). On the actual panel, a shifted region is outlined where it is compared, not where the board draws it.
 */
export function sideBySide(
  reference: PNG,
  actual: PNG,
  regions: readonly Region[],
): { diff: PNG; strip: PNG } {
  const { width, height } = reference;
  const diff = new PNG({ width, height });
  pixelmatch(reference.data, actual.data, diff.data, width, height, {
    threshold: PIXEL_THRESHOLD,
    alpha: 0.2,
    diffColor: [230, 30, 50],
    diffColorAlt: [30, 120, 230],
  });
  const gap = 16;
  const strip = new PNG({ width: width * 3 + gap * 2, height });
  strip.data.fill(255);
  const panels = [reference, actual, diff].map((image, index) => {
    const copy = new PNG({ width, height });
    image.data.copy(copy.data);
    for (const region of regions) {
      const rect = index === 1 ? shifted(region, region.shift, actual) : region;
      outline(copy, rect, OUTLINE[region.status]);
    }
    return copy;
  });
  panels.forEach((panel, index) => {
    PNG.bitblt(panel, strip, 0, 0, width, height, index * (width + gap), 0);
  });
  return { diff, strip };
}
