// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/** Where interface code lives: the shell, the UI kit, the web app and the modules. */
const ROOT = join(import.meta.dirname, "../../..");
const FOLDERS = ["core/shell/src", "core/ui/src", "apps/web/src", "modules"];
const SKIP = new Set(["node_modules", "dist", "generated", "coverage"]);

function sourceFiles(folder: string): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) return SKIP.has(entry.name) ? [] : sourceFiles(path);
    return /\.(tsx?|css)$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

/**
 * The rule is about locked apps. Two marks may still draw a padlock, as their boards do: the note under the AI key says
 * the key is encrypted (FinMiseEnRouteIA, KO-104), only that `.aistep-lock` paragraph of that file; and a feature of a
 * signed version, which no longer changes (FinParFicheModif, KO-604), only that `signed` mark of the sheet.
 */
const EXCEPTIONS: Readonly<Record<string, RegExp>> = {
  "apps/web/src/account/ai-key-step.tsx": /<p className="aistep-lock">[\s\S]*?<\/p>/,
  "modules/functional/src/ui/app/feature.tsx":
    /\{signed \? \(\s*<span[^>]*>\s*<Icon name="lock"[^>]*\/>\s*<\/span>\s*\) : null\}/,
};

/** The file's text, without the one mark that may draw a padlock. */
function textToCheck(file: string): string {
  const text = readFileSync(file, "utf8");
  const exception = Object.entries(EXCEPTIONS).find(([path]) => file.endsWith(path));
  return exception ? text.replace(exception[1], "") : text;
}

/** Material Symbols padlocks: `lock`, `lock_open`, `lock_outline`, `lock_clock`, `lock_person`… */
const PADLOCK = /["'`]lock(?:_[a-z]+)?["'`]/;

describe("no padlocks (KO-012, ux-rules.md)", () => {
  it("draws no padlock icon anywhere in the interface", () => {
    const files = FOLDERS.flatMap((folder) => sourceFiles(join(ROOT, folder)));
    expect(files.length).toBeGreaterThan(20);
    const padlocks = files.filter((file) => PADLOCK.test(textToCheck(file)));
    expect(padlocks.map((file) => file.slice(ROOT.length + 1))).toEqual([]);
  });
});
