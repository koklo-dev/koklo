/**
 * Pure rules of the screen check (sprint 9, KO-908): a built screen is compared with the mockup Marie validated, box by
 * box. The same browser measured both at the support's size (`koklo tickets screen push TK-112`): the box of every
 * element carrying a `data-k` key of the mockup, in the page's coordinates. For each key, the move and resize of its box;
 * a key missing from the built page fails; the drift is the largest, compared with the Design's `driftLimit` (4 px).
 * Only boxes are compared, never texts or colours.
 */

/** The supports a screen is validated on (the Design's sheet). */
export const SUPPORTS = ["desktop", "phone", "tablet"] as const;
export type Support = (typeof SUPPORTS)[number];

/** What an element is, so a person reads `le bouton « Continuer »` rather than its key. */
export const ELEMENT_ROLES = [
  "button",
  "link",
  "heading",
  "field",
  "image",
  "text",
  "other",
] as const;
export type ElementRole = (typeof ELEMENT_ROLES)[number];

/** How an element drifted: moved down, up, right or left, or drawn wider, narrower, taller or shorter. */
export const DRIFT_KINDS = [
  "down",
  "up",
  "right",
  "left",
  "wider",
  "narrower",
  "taller",
  "shorter",
] as const;
export type DriftKind = (typeof DRIFT_KINDS)[number];

/** The box of one keyed element, in CSS pixels from the page's top left corner, with what names it. */
export interface KeyBox {
  readonly key: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly role?: ElementRole | undefined;
  /** The start of its text (`Continuer`), when it writes one. */
  readonly text?: string | undefined;
}

/** One element's drift: how far it moved or was resized, the largest way first. */
export interface ElementDrift {
  readonly key: string;
  readonly role: ElementRole;
  /** Its text, else its key: what names it. */
  readonly text: string;
  readonly kind: DriftKind;
  readonly pixels: number;
  readonly dx: number;
  readonly dy: number;
  readonly dw: number;
  readonly dh: number;
}

export interface MissingElement {
  readonly key: string;
  readonly role: ElementRole;
  readonly text: string;
}

/** The comparison of one support. */
export interface ScreenComparison {
  /** The largest drift of an element found in both pages, rounded to the pixel. */
  readonly drift: number;
  /** The elements drifting beyond the limit, the largest first. */
  readonly drifts: readonly ElementDrift[];
  /** The mockup's keys the built page lacks, in the mockup's order. */
  readonly missing: readonly MissingElement[];
  readonly limit: number;
  readonly passed: boolean;
}

const round = (value: number) => Math.round(value * 100) / 100;

/** The name of an element: its text, else its key. */
const nameOf = (box: KeyBox) => {
  const text = box.text?.replace(/\s+/g, " ").trim() ?? "";
  return text.length > 0 ? text : box.key;
};

/** An element's drift between its box on the mockup and on the built page, the largest way of the four. */
export function driftOf(mockup: KeyBox, built: KeyBox): ElementDrift {
  const dx = round(built.x - mockup.x);
  const dy = round(built.y - mockup.y);
  const dw = round(built.width - mockup.width);
  const dh = round(built.height - mockup.height);
  const ways: readonly [DriftKind, number][] = [
    [dy >= 0 ? "down" : "up", Math.abs(dy)],
    [dx >= 0 ? "right" : "left", Math.abs(dx)],
    [dw >= 0 ? "wider" : "narrower", Math.abs(dw)],
    [dh >= 0 ? "taller" : "shorter", Math.abs(dh)],
  ];
  const [kind, size] = ways.reduce((largest, way) => (way[1] > largest[1] ? way : largest));
  return {
    key: mockup.key,
    role: mockup.role ?? "other",
    text: nameOf(mockup),
    kind,
    pixels: Math.round(size),
    dx,
    dy,
    dw,
    dh,
  };
}

/**
 * Compares the built page's boxes with the mockup's (KO-908). A key of the mockup missing from the built page fails;
 * the drift is the largest of the elements found in both; it passes while no element drifts more than `limit` px. A
 * key drawn twice counts by its first box.
 */
export function compareScreens(
  mockup: readonly KeyBox[],
  built: readonly KeyBox[],
  limit: number,
): ScreenComparison {
  const builtByKey = new Map<string, KeyBox>();
  for (const box of built) if (!builtByKey.has(box.key)) builtByKey.set(box.key, box);
  const seen = new Set<string>();
  const found: ElementDrift[] = [];
  const missing: MissingElement[] = [];
  for (const box of mockup) {
    if (seen.has(box.key)) continue;
    seen.add(box.key);
    const other = builtByKey.get(box.key);
    if (other) found.push(driftOf(box, other));
    else missing.push({ key: box.key, role: box.role ?? "other", text: nameOf(box) });
  }
  const drift = found.reduce((largest, item) => Math.max(largest, item.pixels), 0);
  const drifts = found
    .filter((item) => item.pixels > limit)
    .sort((a, b) => b.pixels - a.pixels || a.key.localeCompare(b.key));
  return { drift, drifts, missing, limit, passed: missing.length === 0 && drifts.length === 0 };
}

/** One support's verdict as the pull request keeps it. */
export interface SupportVerdict {
  readonly passed: boolean;
  readonly drift: number;
  readonly worst: ElementDrift | null;
  readonly missing: MissingElement | null;
}

/** The last screen pushed for the pull request's head commit, support by support. */
export interface ScreenFact {
  readonly screen: string;
  readonly limit: number;
  /** The supports the screen was validated on: each must be pushed. */
  readonly expected: readonly Support[];
  readonly supports: Readonly<Partial<Record<Support, SupportVerdict>>>;
}

export const verdictOf = (comparison: ScreenComparison): SupportVerdict => ({
  passed: comparison.passed,
  drift: comparison.drift,
  worst: comparison.drifts[0] ?? null,
  missing: comparison.missing[0] ?? null,
});

/** The largest drift of the supports that failed on a drift, in pixels; null when none did. */
export function failedDrift(
  verdicts: readonly { readonly passed: boolean; readonly drift: number }[],
): number | null {
  const failed = verdicts.filter((verdict) => !verdict.passed && verdict.drift > 0);
  return failed.length === 0 ? null : Math.max(...failed.map((verdict) => verdict.drift));
}

/** The largest size a capture of the built page may have, in bytes (PNG). */
export const CAPTURE_MAX_BYTES = 2 * 1024 * 1024;

/** How many keyed elements one page may hold. */
export const BOXES_MAX = 600;

const PNG_SIGNATURE = "iVBORw0KGgo";

/** A capture's size in bytes from its base64, and whether it is a PNG. */
export function captureOf(base64: string): { readonly bytes: number; readonly png: boolean } {
  const clean = base64.replace(/\s+/g, "");
  const padding = clean.endsWith("==") ? 2 : clean.endsWith("=") ? 1 : 0;
  return {
    bytes: Math.floor((clean.length * 3) / 4) - padding,
    png: clean.startsWith(PNG_SIGNATURE),
  };
}
