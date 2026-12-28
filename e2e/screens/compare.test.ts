import assert from "node:assert/strict";
import { test } from "node:test";
import { PNG } from "pngjs";
import { compareRegion, shiftNote, sideBySide } from "./compare.ts";
import type { Region } from "./screens-index.ts";

/** A light desktop-like background with a dark 120 × 40 button whose left edge is at `x`. */
function screenWithButton(x: number): PNG {
  const image = new PNG({ width: 400, height: 200 });
  for (let row = 0; row < image.height; row++) {
    for (let col = 0; col < image.width; col++) {
      const inButton = col >= x && col < x + 120 && row >= 80 && row < 120;
      const at = (row * image.width + col) * 4;
      const value = inButton ? 22 : 230;
      image.data[at] = value;
      image.data[at + 1] = value;
      image.data[at + 2] = inButton ? 31 : 238;
      image.data[at + 3] = 255;
    }
  }
  return image;
}

const toolbar: Region = {
  name: "toolbar",
  x: 0,
  y: 60,
  width: 400,
  height: 80,
  status: "compared",
};

test("a screen identical to its board passes", () => {
  const result = compareRegion(screenWithButton(100), screenWithButton(100), toolbar, 0.01);
  assert.equal(result.differing, 0);
  assert.equal(result.verdict, "pass");
});

test("a button 6 px off its board fails the check", () => {
  const result = compareRegion(screenWithButton(100), screenWithButton(106), toolbar, 0.01);
  assert.equal(result.differing, 6 * 40 * 2);
  assert.ok(result.ratio > 0.01, `${result.ratio} should be above the tolerance`);
  assert.equal(result.verdict, "fail");
});

test("a known drift is reported, never failing, and keeps its measured share", () => {
  const drift: Region = { ...toolbar, status: "drift", ticket: "follow-up", reason: "test" };
  const result = compareRegion(screenWithButton(100), screenWithButton(106), drift, 0.01);
  assert.equal(result.verdict, "reported");
  assert.ok(result.ratio > 0.01);
});

test("a region's own tolerance wins over the board's", () => {
  const loose: Region = { ...toolbar, tolerance: 0.5 };
  assert.equal(
    compareRegion(screenWithButton(100), screenWithButton(106), loose, 0.01).verdict,
    "pass",
  );
});

test("a shifted region is compared where the built screen holds it", () => {
  const moved: Region = {
    ...toolbar,
    x: 50,
    width: 300,
    shift: { x: -20 },
    ticket: "one-window-rule",
    reason: "test",
  };
  const result = compareRegion(screenWithButton(100), screenWithButton(80), moved, 0.01);
  assert.equal(result.differing, 0);
  assert.equal(result.verdict, "pass");
});

test("a shift that leaves the capture is refused", () => {
  const out: Region = { ...toolbar, shift: { x: -20 } };
  assert.throws(
    () => compareRegion(screenWithButton(100), screenWithButton(100), out, 0.01),
    /leaves the capture/,
  );
});

test("a shifted region is named in the report and outlined on the actual where it is compared", () => {
  const moved: Region = {
    ...toolbar,
    width: 300,
    x: 40,
    shift: { x: -20 },
    ticket: "one-window-rule",
  };
  assert.equal(shiftNote(moved), "shift −20,0 · one-window-rule");
  const { strip } = sideBySide(screenWithButton(100), screenWithButton(80), [moved]);
  const green = (x: number) => strip.data[(60 * strip.width + x) * 4 + 1] === 163;
  const actual = 400 + 16;
  assert.ok(green(40), "board panel: at the board's place");
  assert.ok(green(actual + 20), "actual panel: at the shifted place");
  assert.ok(!green(actual + 330), "actual panel: not at the board's place");
});
