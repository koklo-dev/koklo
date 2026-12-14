// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const dir = join(import.meta.dirname, "../src/styles");
const files = readdirSync(dir).filter((file) => file.endsWith(".css"));
const read = (file: string) =>
  readFileSync(join(dir, file), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^@import .*$/gm, "");

function rules(css: string): { selectors: string[]; body: string }[] {
  return [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((match) => ({
    selectors: (match[1] ?? "").split(",").map((selector) => selector.trim()),
    body: match[2] ?? "",
  }));
}

describe("stylesheet", () => {
  it("turns off every animation and transition under prefers-reduced-motion", () => {
    const motion = read("motion.css");
    expect(motion).toContain("@media (prefers-reduced-motion: reduce)");
    const reduced = new Set(rules(motion).flatMap((rule) => rule.selectors));
    const animated = files
      .filter((file) => file !== "motion.css")
      .flatMap((file) => rules(read(file)))
      .filter((rule) => /(?:^|;)\s*(?:animation|transition)\s*:(?!\s*none)/.test(rule.body))
      .flatMap((rule) => rule.selectors);
    expect(animated.length).toBeGreaterThan(0);
    expect(animated.filter((selector) => !reduced.has(selector))).toEqual([]);
  });

  it("prefixes every class with ko- so the sheet can sit next to an app's own", () => {
    const classes = files.flatMap((file) =>
      [...read(file).matchAll(/(?<![\w.])\.([a-z][\w-]*)/gi)].map((m) => m[1]),
    );
    const foreign = classes.filter((name) => !name?.startsWith("ko-"));
    expect(foreign).toEqual([]);
  });
});
