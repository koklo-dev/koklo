/**
 * Exports the reference captures of the mockup boards into `docs/screens/<Board>.<variant>.png` (KO-014).
 *
 * The mockups are private design source and are not in the repository: point `KOKLO_MOCKUPS` at a local copy of the
 * mockup folder (the one holding `engine.html`, `boards.json` and the static `<Board>.dc.html` boards). The boards to
 * export, their variants and their viewports come from `docs/screens/index.json`.
 *
 *   KOKLO_MOCKUPS=/path/to/finition pnpm --filter @koklo/e2e screens:export            # every exported board
 *   KOKLO_MOCKUPS=/path/to/finition pnpm --filter @koklo/e2e screens:export FinBarres  # one board
 *
 * Fonts come from the same `@fontsource` packages as the app, so a difference in a capture is never a font fallback.
 */
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { type Browser, chromium } from "@playwright/test";
import {
  type BoardEntry,
  CAPTURE_BROWSER_ARGS,
  loadIndex,
  referencePath,
  SCREENS_DIR,
  type Variant,
  viewportOf,
} from "./screens-index.ts";

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, "../..");
const ORIGIN = "http://mockups.invalid";

interface EngineBoard {
  readonly title: string;
  readonly preset?: Record<string, unknown>;
  readonly dark?: boolean;
}

function fontFaces(): string {
  const fontsource = join(repo, "core/ui/node_modules/@fontsource");
  const inline = (css: string, dir: string) =>
    css.replace(/url\(\.\/files\/([^)]+)\)/g, (_, file: string) => {
      const type = file.endsWith(".woff2") ? "woff2" : "woff";
      const data = readFileSync(join(dir, "files", file)).toString("base64");
      return `url(data:font/${type};base64,${data})`;
    });
  const faces: string[] = [];
  for (const [pkg, weights] of [
    ["instrument-sans", [400, 500, 600, 700]],
    ["jetbrains-mono", [400, 500]],
  ] as const) {
    const dir = join(fontsource, pkg);
    for (const weight of weights)
      faces.push(inline(readFileSync(join(dir, `${weight}.css`), "utf8"), dir));
  }
  // The keyboard keys the app adds to Instrument Sans (core/ui/src/styles/keys.css), so ⌘ and ↵ never come from the
  // machine's system fonts.
  const keys = join(repo, "core/ui/src/styles");
  faces.push(
    readFileSync(join(keys, "keys.css"), "utf8").replace(
      /url\(\.\.\/fonts\/([^)]+)\)/g,
      (_, file: string) =>
        `url(data:font/woff2;base64,${readFileSync(join(keys, "../fonts", file)).toString("base64")})`,
    ),
  );
  const symbols = join(
    repo,
    "core/ui/node_modules/@fontsource-variable/material-symbols-rounded/files/material-symbols-rounded-latin-full-normal.woff2",
  );
  faces.push(
    `@font-face{font-family:'Material Symbols Rounded';font-style:normal;font-weight:100 700;font-display:block;src:url(data:font/woff2;base64,${readFileSync(symbols).toString("base64")}) format('woff2-variations');}`,
  );
  return faces.join("\n");
}

/** The board's HTML, ready for the runtime: preset filled in, web fonts replaced by local ones. */
function boardHtml(mockups: string, name: string, entry: BoardEntry, fonts: string): string {
  let html: string;
  if (entry.source === "engine") {
    const boards = JSON.parse(readFileSync(join(mockups, "boards.json"), "utf8")) as Record<
      string,
      EngineBoard
    >;
    const board = boards[name];
    if (!board?.preset) throw new Error(`${name} is not in boards.json, or has no preset`);
    html = readFileSync(join(mockups, "engine.html"), "utf8")
      .replace("__PRESET__", JSON.stringify(board.preset))
      .replace("__TITLE__", board.title);
  } else {
    html = readFileSync(join(mockups, `${name}.dc.html`), "utf8");
  }
  return html
    .replace(/<link[^>]+fonts\.(googleapis|gstatic)\.com[^>]*>/g, "")
    .replace(
      '<script src="./support.js"></script>',
      `<style>${fonts}</style><script src="/runtime.js"></script>`,
    )
    .replace("<x-dc>", '<script type="text/x-dc-template">')
    .replace("</x-dc>", "</script>");
}

interface Capture {
  readonly name: string;
  readonly entry: BoardEntry;
  readonly variant: Variant;
  readonly html: string;
  readonly runtime: string;
}

/** Renders one board in one variant and writes its capture. */
async function capture(browser: Browser, { name, entry, variant, html, runtime }: Capture) {
  const dark = variant === "dark";
  const context = await browser.newContext({
    viewport: viewportOf(entry, variant),
    deviceScaleFactor: 1,
    colorScheme: dark ? "dark" : "light",
    reducedMotion: "reduce",
  });
  try {
    const page = await context.newPage();
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(String(error)));
    // The board's props, and hover handlers off: the capture shows the board's preset, whatever the pointer does.
    await page.addInitScript(
      (props) => {
        Object.assign(window, { __mockupProps: props, __mockupStill: true });
      },
      dark ? { dark: true } : {},
    );
    await page.route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== ORIGIN) return route.abort();
      if (url.pathname === "/runtime.js")
        return route.fulfill({ contentType: "text/javascript", body: runtime });
      return route.fulfill({ contentType: "text/html", body: html });
    });
    await page.mouse.move(-10, -10);
    await page.goto(`${ORIGIN}/${name}.html`);
    await page.waitForSelector("html[data-mockup-ready]");
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(300);
    if (errors.length > 0) throw new Error(`${name}: ${errors.join("\n")}`);
    const file = referencePath(name, variant);
    await page.screenshot({
      path: file,
      fullPage: entry.source === "static",
      animations: "disabled",
    });
    console.log(`${name}.${variant} → ${file.slice(repo.length + 1)}`);
  } finally {
    await context.close();
  }
}

async function main() {
  const mockups = process.env.KOKLO_MOCKUPS;
  if (!mockups || !existsSync(mockups)) {
    console.error(
      "Set KOKLO_MOCKUPS to a local copy of the mockup folder (engine.html, boards.json, *.dc.html).",
    );
    process.exit(2);
  }
  const only = process.argv.slice(2).filter((arg) => arg !== "--");
  const boards = Object.entries(loadIndex().boards).filter(
    ([name, entry]) => entry.source && (only.length === 0 || only.includes(name)),
  );
  const runtime = readFileSync(join(here, "mockup-runtime.js"), "utf8");
  const fonts = fontFaces();
  const browser = await chromium.launch({ args: [...CAPTURE_BROWSER_ARGS] });
  try {
    for (const [name, entry] of boards) {
      const html = boardHtml(mockups, name, entry, fonts);
      for (const variant of entry.variants)
        await capture(browser, { name, entry, variant, html, runtime });
    }
  } finally {
    await browser.close();
  }
  if (boards.length === 0)
    console.warn(`Nothing exported: no board of ${SCREENS_DIR}/index.json matched.`);
}

await main();
