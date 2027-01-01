// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * KO-009 acceptance: no text below 4.5:1, in light and in dark mode. axe cannot measure contrast in jsdom, so the
 * token pairs the components use are checked here, straight from tokens.css.
 */
const css = readFileSync(new URL("../src/styles/tokens.css", import.meta.url), "utf8");

type Mode = "light" | "dark";
type Rgba = [number, number, number, number];

function tokenValue(name: string, mode: Mode): string {
  const match = new RegExp(`--ko-${name}:\\s*([^;]+);`).exec(css);
  if (!match?.[1]) throw new Error(`token --ko-${name} not found`);
  const value = match[1].trim();
  const pair = /^light-dark\((.+),\s*(#[0-9a-f]{6}|rgb\([^)]*\))\)$/i.exec(value);
  if (!pair?.[1] || !pair[2]) return value;
  return mode === "light" ? pair[1].trim() : pair[2].trim();
}

function parseColor(value: string): Rgba {
  const hex = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(value);
  if (hex)
    return [
      Number.parseInt(hex[1] ?? "", 16),
      Number.parseInt(hex[2] ?? "", 16),
      Number.parseInt(hex[3] ?? "", 16),
      1,
    ];
  const rgb = /^rgb\((\d+) (\d+) (\d+)(?: \/ (\d+)%)?\)$/.exec(value);
  if (rgb)
    return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3]), rgb[4] ? Number(rgb[4]) / 100 : 1];
  throw new Error(`unsupported colour ${value}`);
}

function over(top: Rgba, bottom: Rgba): Rgba {
  const a = top[3];
  return [0, 1, 2].map((i) => (top[i] ?? 0) * a + (bottom[i] ?? 0) * (1 - a)).concat(1) as Rgba;
}

function luminance([r, g, b]: Rgba): number {
  const channel = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

/** Contrast of `fg` on `bg`, where a translucent `bg` sits on `base` (a raised surface by default). */
function contrast(fg: string, bg: string, mode: Mode, base = "raised"): number {
  const ground = over(parseColor(tokenValue(bg, mode)), parseColor(tokenValue(base, mode)));
  const text = over(parseColor(tokenValue(fg, mode)), ground);
  const [hi, lo] = [luminance(text), luminance(ground)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

const pairs: [fg: string, bg: string][] = [
  ...["bg", "raised", "sunken", "chip", "selected"].flatMap((bg) => [
    ["text", bg] as [string, string],
    ["muted", bg] as [string, string],
  ]),
  ["on-ink", "ink"],
  ["on-koklo", "koklo"],
  ["on-danger", "danger"],
  ["danger-text", "raised"],
  ["danger-text", "sunken"],
  ["koklo-text", "raised"],
  ["koklo-text", "koklo-bg"],
  ["green-text", "green-bg"],
  ["amber-text", "amber-bg"],
  ["red-text", "red-bg"],
  ["red-text", "raised"],
  ["blue-text", "blue-bg"],
];

describe("token contrast (WCAG AA, 4.5:1)", () => {
  for (const mode of ["light", "dark"] as const) {
    it.each(pairs)(`${mode}: %s on %s`, (fg, bg) => {
      expect(contrast(fg, bg, mode)).toBeGreaterThanOrEqual(4.5);
    });
  }
});
