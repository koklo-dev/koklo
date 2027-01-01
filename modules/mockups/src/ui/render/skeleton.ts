import type { SupportId } from "../../domain/screens.ts";

/** A pale block of the skeleton, in the page's own px: left, top, width, height. */
type Block = readonly [number, number, number, number];

/**
 * The page a support shows while an agent draws it and nothing is pushed yet (KO-804, board FinMaquettesEnCours): pale
 * blocks where a header, a title, fields and the main button will be. A static document with no text, rendered in the
 * same sandboxed frame as a mockup.
 */
const BLOCKS: Record<SupportId, readonly Block[]> = {
  phone: [
    [26, 34, 120, 14],
    [290, 34, 74, 14],
    [26, 84, 240, 30],
    [26, 128, 190, 14],
    [26, 178, 110, 14],
    [26, 202, 338, 62],
    [26, 284, 338, 62],
    [26, 366, 338, 62],
    [26, 748, 338, 62],
  ],
  tablet: [
    [48, 48, 200, 18],
    [48, 120, 420, 36],
    [48, 176, 300, 18],
    [48, 240, 672, 72],
    [48, 336, 672, 72],
    [48, 432, 672, 72],
    [48, 900, 672, 72],
  ],
  desktop: [
    [96, 40, 220, 20],
    [1124, 40, 220, 20],
    [96, 150, 560, 44],
    [96, 214, 420, 20],
    [96, 290, 640, 72],
    [96, 390, 640, 72],
    [96, 490, 640, 72],
    [840, 290, 504, 272],
    [96, 620, 300, 64],
  ],
};

export function skeletonDocument(support: SupportId): string {
  const blocks = BLOCKS[support]
    .map(
      ([left, top, width, height]) =>
        `<div style="left:${left}px;top:${top}px;width:${width}px;height:${height}px"></div>`,
    )
    .join("");
  return `<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;background:#fbf6f1}
div{position:absolute;border-radius:12px;background:#f1e9e5}
</style></head><body>${blocks}</body></html>`;
}
