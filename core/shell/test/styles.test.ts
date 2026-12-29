// @vitest-environment node
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(join(import.meta.dirname, "../src/styles/index.css"), "utf8").replace(
  /\/\*[\s\S]*?\*\//g,
  "",
);
const REDUCED = "@media (prefers-reduced-motion: reduce)";

function rules(text: string): { selectors: string[]; body: string }[] {
  return [...text.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((match) => ({
    selectors: (match[1] ?? "").split(",").map((selector) => selector.trim()),
    body: match[2] ?? "",
  }));
}

describe("shell stylesheet", () => {
  it("stops every slide, growth and animation under prefers-reduced-motion", () => {
    const [main = "", reducedBlock = ""] = css.split(REDUCED);
    expect(reducedBlock).not.toBe("");
    const reduced = new Set(rules(reducedBlock).flatMap((rule) => rule.selectors));
    const animated = rules(main)
      .filter((rule) => /(?:^|;)\s*(?:animation|transition)\s*:(?!\s*none)/.test(rule.body))
      .flatMap((rule) => rule.selectors);
    expect(animated.length).toBeGreaterThan(0);
    expect(animated.filter((selector) => !reduced.has(selector))).toEqual([]);
  });

  it("prefixes every class with ko-shell- (or reuses a @koklo/ui one)", () => {
    const classes = [...css.matchAll(/(?<![\w.-])\.([a-z][\w-]*)/gi)].map((match) => match[1]);
    const foreign = classes.filter(
      (name) =>
        !name?.startsWith("ko-shell") &&
        // @koklo/ui's menu, restyled under a ko-shell- class (the badge's menu of versions, KO-603).
        !name?.startsWith("ko-menu") &&
        !["ko-surface", "is-hidden", "is-current", "is-dragging", "is-full-screen"].includes(
          name ?? "",
        ),
    );
    expect(foreign).toEqual([]);
  });

  it("sizes the small window from its side inset, so it never overflows a narrow screen", () => {
    const small = rules(css).find((rule) => rule.selectors.includes(".ko-shell-panel.is-small"));
    expect(small?.body).toContain("100% - 2 * var(--ko-koklo-small-side)");
  });

  it("plays the panel's entrance only while it is marked as entering", () => {
    const panel = rules(css).find((rule) => rule.selectors.includes(".ko-shell-panel"));
    expect(panel?.body).not.toContain("animation");
  });
});
