import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { DEMO_STATES } from "./demo-states.ts";
import {
  type BoardEntry,
  loadIndex,
  referencePath,
  SCREENS_DIR,
  viewportOf,
} from "./screens-index.ts";

/** Never more: a looser tolerance would hide a real drift. */
const MAX_TOLERANCE = 0.02;
/** A shift is a block a layout rule moved (the sidebar inside the window), not a free search for matching pixels. */
const MAX_SHIFT = 40;
/** Only a rule younger than the boards justifies a shift; any other difference is a `drift` with its follow-up. */
const SHIFT_TICKETS = ["one-window-rule", "full-width-rule"];

/** Consistency of `docs/screens/index.json` with the tickets and the captures (KO-014). */

const ROADMAP = resolve(SCREENS_DIR, "../roadmap");
const index = loadIndex();

/** Every `Fin*` board a ticket of the sprint file cites, with the tickets citing it. */
export function citedBoards(markdown: string): Map<string, Set<string>> {
  const cited = new Map<string, Set<string>>();
  for (const section of markdown.split(/^### /m).slice(1)) {
    const ticket = /^(KO-\d+)/.exec(section)?.[1];
    if (!ticket) continue;
    for (const [board] of section.matchAll(/\bFin[A-Z][A-Za-z0-9]*/g)) {
      cited.set(board, (cited.get(board) ?? new Set()).add(ticket));
    }
  }
  return cited;
}

test("every board cited by a sprint 0 ticket is in index.json", () => {
  const cited = citedBoards(readFileSync(join(ROADMAP, "sprint-00-foundation.md"), "utf8"));
  assert.ok(cited.size > 0, "no board found in the sprint 0 tickets");
  const missing = [...cited]
    .filter(([board]) => !index.boards[board])
    .map(([board, tickets]) => `${board} (${[...tickets].join(", ")})`);
  assert.deepEqual(
    missing,
    [],
    "add these boards to docs/screens/index.json, as pending if not exported",
  );
});

test("finds the boards of a ticket, and only in ticket sections", () => {
  const cited = citedBoards(
    "# Sprint\nFinIntro\n### KO-900 · A ticket\n**Screens**: `FinUn`, `FinDeux*`.\n",
  );
  assert.deepEqual([...cited.keys()], ["FinUn", "FinDeux"]);
  assert.deepEqual([...(cited.get("FinUn") ?? [])], ["KO-900"]);
});

test("a board not compared says why and which ticket builds it", () => {
  for (const [board, entry] of Object.entries(index.boards)) {
    if (entry.status === "compared") continue;
    assert.ok(entry.reason && entry.ticket, `${board} is pending: give a reason and a ticket`);
  }
});

function checkCompared(board: string, entry: BoardEntry) {
  assert.ok(
    entry.demoState && DEMO_STATES[entry.demoState],
    `${board}: unknown demo state ${entry.demoState}`,
  );
  const regions = entry.regions ?? [];
  assert.ok(
    regions.some((region) => region.status === "compared"),
    `${board} compares nothing`,
  );
  for (const variant of entry.variants) {
    assert.ok(existsSync(referencePath(board, variant)), `${board}.${variant}.png is missing`);
    const { width, height } = viewportOf(entry, variant);
    for (const { name, x, y, width: w, height: h } of regions) {
      const inside = x >= 0 && y >= 0 && x + w <= width && y + h <= height;
      assert.ok(inside, `${board}: region ${name} leaves the ${width} × ${height} capture`);
    }
  }
}

function checkRegions(board: string, entry: BoardEntry) {
  for (const region of entry.regions ?? []) {
    const moved = Math.max(Math.abs(region.shift?.x ?? 0), Math.abs(region.shift?.y ?? 0));
    assert.ok(moved <= MAX_SHIFT, `${board}: ${region.name} is shifted more than ${MAX_SHIFT} px`);
    if (region.shift)
      assert.ok(
        SHIFT_TICKETS.includes(region.ticket ?? ""),
        `${board}: ${region.name} is shifted for ${region.ticket}: only ${SHIFT_TICKETS.join(" or ")} may`,
      );
    if (region.status !== "compared" || region.shift)
      assert.ok(
        region.reason && region.ticket,
        `${board}: ${region.name} needs a reason and a ticket`,
      );
    const tolerance = region.tolerance ?? entry.tolerance;
    assert.ok(tolerance <= MAX_TOLERANCE, `${board}: ${region.name} tolerance above 2 %`);
  }
}

test("a compared board has a demo state, its captures and regions on the capture", () => {
  for (const [board, entry] of Object.entries(index.boards))
    if (entry.status === "compared") checkCompared(board, entry);
});

test("drifts, shifts and pending parts say why and who fixes them; no tolerance above 2 %", () => {
  for (const [board, entry] of Object.entries(index.boards)) checkRegions(board, entry);
});

test("every capture in docs/screens belongs to a board of index.json", () => {
  const strays = readdirSync(SCREENS_DIR)
    .filter((file) => file.endsWith(".png"))
    .filter((file) => {
      const [board, variant] = file.split(".");
      return !index.boards[board ?? ""]?.variants.includes(variant as never);
    });
  assert.deepEqual(strays, []);
});
