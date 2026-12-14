import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = resolve(import.meta.dirname, "..");
const pkg = JSON.parse(readFileSync(resolve(root, "package.json"), "utf8"));
const FORBIDDEN = /^(?:hono|@hono\/|drizzle-orm|drizzle-kit|react|react-dom|@orpc\/|pg$|kysely)/;

/** Every bare import reachable from a source file, following relative imports. */
function importGraph(entry: string): { files: string[]; packages: Set<string> } {
  const files: string[] = [];
  const packages = new Set<string>();
  const pending = [entry];
  while (pending.length > 0) {
    const file = pending.pop() as string;
    if (files.includes(file)) continue;
    files.push(file);
    const code = readFileSync(file, "utf8");
    for (const match of code.matchAll(/(?:from|import)\s*\(?\s*["']([^"']+)["']/g)) {
      const specifier = match[1] as string;
      if (specifier.startsWith(".")) pending.push(resolve(dirname(file), specifier));
      else packages.add(specifier);
    }
  }
  return { files, packages };
}

describe("purity of the server entry (KO-002)", () => {
  it("the server entry is src/index.ts", () => {
    expect(pkg.exports["."].default).toBe("./dist/index.js");
    expect(existsSync(resolve(root, "src/index.ts"))).toBe(true);
  });

  it("depends on zod alone at runtime, with no Hono, Drizzle or React", () => {
    expect(pkg.dependencies).toEqual({ zod: "4.6.7" });
    expect(pkg.peerDependencies).toBeUndefined();
    const all = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies });
    expect(all.filter((name) => FORBIDDEN.test(name))).toEqual([]);
  });

  it("imports only zod from its whole import graph", () => {
    const { files, packages } = importGraph(resolve(root, "src/index.ts"));
    expect(files.length).toBeGreaterThan(5);
    expect([...packages]).toEqual(["zod"]);
  });

  it("is tagged for turbo boundaries", () => {
    const turbo = JSON.parse(readFileSync(resolve(root, "turbo.json"), "utf8"));
    expect(turbo.tags).toEqual(["core", "kit"]);
  });
});
