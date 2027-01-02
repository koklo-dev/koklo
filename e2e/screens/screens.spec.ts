import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { PNG } from "pngjs";
import {
  applyMasks,
  compareRegion,
  type RegionResult,
  readPng,
  shiftNote,
  sideBySide,
  writePng,
} from "./compare.ts";
import { openBoardState } from "./demo-states.ts";
import {
  type BoardEntry,
  loadIndex,
  REPORT_DIR as REPORT,
  type Rect,
  type Region,
  referencePath,
  type Variant,
} from "./screens-index.ts";

/**
 * Each built screen against its board (KO-014): the screen opens in the board's demo state, is captured at the
 * board's size and compared region by region with `docs/screens/<Board>.<variant>.png`. A compared region above its
 * tolerance fails; known drifts and parts not built yet are reported, never hidden. The report, with reference,
 * actual and overlay side by side, is written to `e2e/screens-report/`.
 *
 * `KOKLO_BOARD=FinBarres` (or `pnpm e2e:screens FinBarres`) runs one board. `KOKLO_CPU_THROTTLE=8` slows the browser's
 * CPU down that many times, as a busy CI machine does, to reproduce a screen that is only flaky there (KO-913).
 */

const only = process.env.KOKLO_BOARD?.split(",").filter(Boolean) ?? [];
const index = loadIndex();

interface Outcome {
  readonly board: string;
  readonly variant: Variant;
  readonly status: BoardEntry["status"];
  readonly note?: string;
  readonly results: readonly RegionResult[];
}

async function capture(page: Page, entry: BoardEntry, variant: Variant): Promise<PNG> {
  const rate = Number(process.env.KOKLO_CPU_THROTTLE ?? 1);
  if (rate > 1) {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate });
  }
  await openBoardState(page, entry, variant);
  return PNG.sync.read(await page.screenshot({ animations: "disabled", caret: "hide" }));
}

async function maskRects(page: Page, entry: BoardEntry): Promise<Rect[]> {
  const rects: Rect[] = [];
  for (const mask of entry.masks ?? []) {
    if ("selector" in mask) {
      for (const element of await page.locator(mask.selector).all()) {
        const box = await element.boundingBox();
        if (box) rects.push(box);
      }
    } else rects.push(mask);
  }
  return rects;
}

function report(name: string, results: readonly RegionResult[], entry: BoardEntry): string {
  const rows = results
    .map(
      ({ region, ratio, tolerance, verdict }) =>
        `<tr class="${verdict}"><td>${region.name}</td><td>${region.status}</td><td>${(ratio * 100).toFixed(2)} %</td>` +
        `<td>${(tolerance * 100).toFixed(2)} %</td><td>${verdict}</td><td>${shiftNote(region)}</td><td>${[region.ticket, region.reason].filter(Boolean).join(" · ")}</td></tr>`,
    )
    .join("\n");
  return `<!doctype html><meta charset="utf-8"><title>${name}</title>
<style>body{font:14px system-ui;margin:24px}img{max-width:100%;border:1px solid #ddd}td,th{padding:4px 8px;text-align:start}
.fail{background:#fdecec}.reported{color:#5f5c72}</style>
<h1>${name}</h1><p>${entry.title} · ${entry.module} · ${entry.tickets.join(", ")} · status ${entry.status}${entry.reason ? ` (${entry.reason})` : ""}</p>
<p>Reference · actual · overlay (red: differing pixels). Outlines: green compared, red known drift, grey pending; on the actual, a shifted region is outlined where it is compared.</p>
<img src="${name}.side-by-side.png" alt="${name}: reference, actual and overlay">
<table><tr><th>Region</th><th>Status</th><th>Differs</th><th>Tolerance</th><th>Verdict</th><th>Shift</th><th>Note</th></tr>${rows}</table>`;
}

/** Writes the board's report (JSON, actual, overlay, side by side, HTML); returns the side-by-side picture's path. */
function writeReport(
  name: string,
  outcome: Outcome,
  entry: BoardEntry,
  images: { reference: PNG; actual: PNG; regions: readonly Region[] },
): string {
  mkdirSync(REPORT, { recursive: true });
  writeFileSync(join(REPORT, `${name}.json`), `${JSON.stringify(outcome, null, 2)}\n`);
  const { diff, strip } = sideBySide(images.reference, images.actual, images.regions);
  writeFileSync(join(REPORT, `${name}.actual.png`), writePng(images.actual));
  writeFileSync(join(REPORT, `${name}.diff.png`), writePng(diff));
  writeFileSync(join(REPORT, `${name}.side-by-side.png`), writePng(strip));
  writeFileSync(join(REPORT, `${name}.html`), report(name, outcome.results, entry));
  return join(REPORT, `${name}.side-by-side.png`);
}

for (const [board, entry] of Object.entries(index.boards)) {
  if (only.length > 0 && !only.includes(board)) continue;
  for (const variant of entry.variants) {
    const name = `${board}.${variant}`;
    test(name, async ({ page }, info) => {
      test.skip(!entry.demoState, `${board} is pending: ${entry.reason} (${entry.ticket})`);
      const file = referencePath(board, variant);
      expect(existsSync(file), `${file} is missing: export it with screens:export`).toBe(true);
      const reference = readPng(file);
      const actual = await capture(page, entry, variant);
      expect([actual.width, actual.height]).toEqual([reference.width, reference.height]);
      const masks = await maskRects(page, entry);
      applyMasks(reference, masks);
      applyMasks(actual, masks);

      const regions = (entry.regions ?? []).filter(
        (region) => !region.variants || region.variants.includes(variant),
      );
      const results = regions.map((region) =>
        compareRegion(
          reference,
          actual,
          entry.status === "pending" ? { ...region, status: "pending" } : region,
          entry.tolerance,
        ),
      );
      const outcome: Outcome = {
        board,
        variant,
        status: entry.status,
        results,
        note: entry.reason,
      };
      const strip = writeReport(name, outcome, entry, { reference, actual, regions });
      await info.attach(`${name}.side-by-side`, { path: strip, contentType: "image/png" });

      for (const result of results) {
        if (result.verdict === "reported")
          info.annotations.push({
            type: result.region.status,
            description: `${result.region.name}: ${(result.ratio * 100).toFixed(2)} % differs${result.region.ticket ? ` (${result.region.ticket})` : ""}`,
          });
      }
      const failing = results.filter((result) => result.verdict === "fail");
      expect(
        failing.map(
          ({ region, ratio, tolerance }) =>
            `${region.name}: ${(ratio * 100).toFixed(2)} % > ${(tolerance * 100).toFixed(2)} %`,
        ),
        `${name} drifts from its board: see e2e/screens-report/${name}.html`,
      ).toEqual([]);
    });
  }
}

/** The summary of every board compared in this run (a failed test restarts the worker: read them all from disk). */
test.afterAll(() => {
  if (!existsSync(REPORT)) return;
  const outcomes = readdirSync(REPORT)
    .filter((file) => file.endsWith(".json") && file !== "results.json")
    .sort()
    .map((file) => JSON.parse(readFileSync(join(REPORT, file), "utf8")) as Outcome);
  const rows = outcomes
    .flatMap(({ board, variant, results }) =>
      results.map(
        ({ region, ratio, tolerance, verdict }) =>
          `<tr class="${verdict}"><td><a href="${board}.${variant}.html">${board}.${variant}</a></td><td>${region.name}</td>` +
          `<td>${region.status}</td><td>${(ratio * 100).toFixed(2)} %</td><td>${(tolerance * 100).toFixed(2)} %</td><td>${verdict}</td>` +
          `<td>${region.ticket ?? ""}</td><td>${shiftNote(region)}</td></tr>`,
      ),
    )
    .join("\n");
  writeFileSync(
    join(REPORT, "index.html"),
    `<!doctype html><meta charset="utf-8"><title>Screens against boards</title>
<style>body{font:14px system-ui;margin:24px}td,th{padding:4px 8px;text-align:start}.fail{background:#fdecec}.reported{color:#5f5c72}</style>
<h1>Screens against boards (KO-014)</h1>
<table><tr><th>Board</th><th>Region</th><th>Status</th><th>Differs</th><th>Tolerance</th><th>Verdict</th><th>Ticket</th><th>Shift</th></tr>${rows}</table>`,
  );
  writeFileSync(join(REPORT, "results.json"), `${JSON.stringify(outcomes, null, 2)}\n`);
});

/** Known drifts and pending parts in the console too, so a run never reads as "all matches" when it does not. */
test.afterAll(() => {
  if (!existsSync(join(REPORT, "results.json"))) return;
  const outcomes = JSON.parse(readFileSync(join(REPORT, "results.json"), "utf8")) as Outcome[];
  const drifts = outcomes.flatMap(({ board, variant, results }) =>
    results
      .filter(({ region, verdict }) => verdict !== "pass" && region.status !== "pending")
      .map(
        ({ region, ratio, verdict }) =>
          `  ${verdict === "fail" ? "FAIL " : "drift"} ${board}.${variant} › ${region.name}: ${(ratio * 100).toFixed(2)} %${region.ticket ? ` (${region.ticket})` : ""}`,
      ),
  );
  const shifts = outcomes.flatMap(({ board, variant, results }) =>
    results
      .filter(({ region }) => region.shift)
      .map(({ region }) => `  ${board}.${variant} › ${region.name}: ${shiftNote(region)}`),
  );
  const sections = [
    ...(drifts.length > 0 ? [`Screens against boards, drifts:\n${drifts.join("\n")}`] : []),
    ...(shifts.length > 0
      ? [`Screens against boards, compared where a rule moved them:\n${shifts.join("\n")}`]
      : []),
  ];
  if (sections.length > 0)
    console.log(`\n${sections.join("\n")}\nReport: ${join(REPORT, "index.html")}`);
});
