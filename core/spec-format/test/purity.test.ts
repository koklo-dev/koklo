import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = resolve(import.meta.dirname, "..");
const srcDir = resolve(root, "src");

function sources(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory()
      ? sources(join(dir, e.name))
      : e.name.endsWith(".ts")
        ? [join(dir, e.name)]
        : [],
  );
}
const stripComments = (code: string) =>
  code.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");

const FORBIDDEN: [string, RegExp][] = [
  ["import node:*", /(?:from\s+|import\s*\(\s*|require\s*\(\s*)["']node:/],
  [
    "import d'un module Node nu (fs, path, crypto…)",
    /(?:from\s+|require\s*\(\s*)["'](?:fs|path|crypto|child_process|os|http|https|net|url|util|stream)(?:\/[\w/]+)?["']/,
  ],
  ["fetch", /\bfetch\b/],
  ["process", /\bprocess\b/],
  ["Date", /\bDate\b/],
  ["Math.random", /\bMath\s*\.\s*random\b/],
  // API usage only: "performance" is also a requirement category (TK-115).
  ["performance", /\bperformance\s*(?:\??\.|\[)/],
  ["crypto.random*", /\bcrypto\b/],
  ["console", /\bconsole\b/],
];

describe("CA9 purity of src/", () => {
  it("src/index.ts exists and src/ contains code", () => {
    expect(existsSync(resolve(srcDir, "index.ts"))).toBe(true);
    expect(sources(srcDir).length).toBeGreaterThanOrEqual(5);
  });

  it.each(FORBIDDEN)("no use of %s in src/", (_name, pattern) => {
    const files = sources(srcDir);
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      expect(stripComments(readFileSync(file, "utf8")), file).not.toMatch(pattern);
    }
  });
});

describe("CA11 package", () => {
  const pkg = JSON.parse(readFileSync(resolve(root, "package.json"), "utf8"));

  it("depends at run time only on zod and yaml, exact versions", () => {
    expect(pkg.name).toBe("@koklo/schema");
    expect(pkg.dependencies).toEqual({ yaml: "2.9.1", zod: "4.6.7" });
  });

  it("@koklo/config is a development dependency, no other internal dependency", () => {
    expect(pkg.devDependencies["@koklo/config"]).toBe("workspace:*");
    const all = { ...pkg.dependencies, ...pkg.devDependencies, ...pkg.peerDependencies };
    expect(
      Object.keys(all)
        .filter((n) => n.startsWith("@koklo/"))
        .sort(),
    ).toEqual(["@koklo/config"]);
  });

  it("all versions are pinned (no ^ or ~)", () => {
    for (const version of Object.values({
      ...pkg.dependencies,
      ...pkg.devDependencies,
    }) as string[]) {
      expect(version).not.toMatch(/^[\^~]/);
    }
  });

  it("the turbo tag is schema", () => {
    const turbo = JSON.parse(readFileSync(resolve(root, "turbo.json"), "utf8"));
    expect(turbo.tags).toEqual(["core", "schema"]);
  });

  it("the lint/typecheck/test/build/schemas:generate scripts exist", () => {
    for (const s of ["lint", "typecheck", "test", "build", "schemas:generate"])
      expect(pkg.scripts).toHaveProperty(s);
  });

  it("src/ imports no other @koklo package", () => {
    for (const file of sources(srcDir))
      expect(readFileSync(file, "utf8"), file).not.toMatch(/@koklo\//);
  });
});
