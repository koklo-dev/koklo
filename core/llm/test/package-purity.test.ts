import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const pkgDir = resolve(import.meta.dirname, "..");
const repoRoot = resolve(pkgDir, "../..");
interface Manifest {
  name: string;
  private: boolean;
  type: string;
  exports: Record<string, unknown>;
  dependencies: Record<string, string>;
  devDependencies: Record<string, string>;
  peerDependencies?: Record<string, string>;
  tags?: string[];
  scripts: Record<string, string>;
}
const json = <T = Manifest>(path: string): T => JSON.parse(readFileSync(path, "utf8")) as T;

const filesUnder = (dir: string): string[] =>
  existsSync(dir)
    ? readdirSync(dir).flatMap((name) => {
        const path = resolve(dir, name);
        return statSync(path).isDirectory() ? filesUnder(path) : [path];
      })
    : [];
const productionSources = filesUnder(resolve(pkgDir, "src")).filter(
  (f) => f.endsWith(".ts") && !f.includes("/src/testing/"),
);
const allSources = filesUnder(resolve(pkgDir, "src")).filter((f) => f.endsWith(".ts"));
const importsOf = (source: string): string[] =>
  [...source.matchAll(/(?:from|import)\s*\(?\s*["']([^"']+)["']/g)].map((m) => m[1] as string);

describe("identity and dependencies of @koklo/llm", () => {
  const pkg = json(resolve(pkgDir, "package.json"));

  it("is private, ESM and exposes . and ./testing", () => {
    expect(pkg).toMatchObject({ name: "@koklo/llm", private: true, type: "module" });
    expect(Object.keys(pkg.exports).sort()).toEqual([".", "./testing"]);
  });

  it("depends on @koklo/domain and the seven SDK packages, in exact versions (ADR 0015)", () => {
    expect(Object.keys(pkg.dependencies).sort()).toEqual([
      "@ai-sdk/anthropic",
      "@ai-sdk/google",
      "@ai-sdk/mistral",
      "@ai-sdk/openai",
      "@ai-sdk/openai-compatible",
      "@koklo/domain",
      "@openrouter/ai-sdk-provider",
      "@opentelemetry/api",
      "ai",
    ]);
    expect(pkg.dependencies["@koklo/domain"]).toBe("workspace:*");
    for (const [name, version] of Object.entries(pkg.dependencies)) {
      if (name !== "@koklo/domain") {
        expect(version, name).toMatch(/^\d+\.\d+\.\d+$/);
      }
    }
    expect(pkg.peerDependencies).toBeUndefined();
  });

  it("no official Anthropic SDK (@anthropic-ai/*) is declared in the repository", () => {
    for (const dir of ["apps", "core", "modules", "connectors", "packages"].flatMap((g) =>
      readdirSync(resolve(repoRoot, g)).map((n) => resolve(repoRoot, g, n)),
    )) {
      const manifest = resolve(dir, "package.json");
      if (existsSync(manifest)) {
        expect(readFileSync(manifest, "utf8"), dir).not.toContain("@anthropic-ai/");
      }
    }
  });

  it("the devDependencies are the monorepo's common tooling, without a runtime package", () => {
    expect(Object.keys(pkg.devDependencies).sort()).toEqual([
      "@biomejs/biome",
      "@koklo/config",
      "@types/node",
      "@vitest/coverage-v8",
      "typescript",
      "vitest",
    ]);
  });

  it("exposes the lint, typecheck, test, test:real (manual) and build scripts", () => {
    expect(Object.keys(pkg.scripts).sort()).toEqual([
      "build",
      "lint",
      "test",
      "test:real",
      "typecheck",
    ]);
    expect(pkg.scripts["test:real"]).toContain("run-real");
  });

  it("carries the llm turbo tag, which only allows domain and config", () => {
    expect(json(resolve(pkgDir, "turbo.json")).tags).toEqual(["core", "llm"]);
    const rules = json<{
      boundaries: { tags: Record<string, { dependencies: { allow: string[] } }> };
    }>(resolve(repoRoot, "turbo.json")).boundaries.tags;
    expect([...(rules.llm?.dependencies.allow ?? [])].sort()).toEqual(["config", "domain"]);
  });

  it("coverage thresholds: branches 90, lines 80", () => {
    const config = readFileSync(resolve(pkgDir, "vitest.config.ts"), "utf8");
    expect(config).toMatch(/lines:\s*80/);
    expect(config).toMatch(/branches:\s*90/);
  });
});

describe("purity of the production sources", () => {
  it("does scan files (guard against an empty guard)", () => {
    expect(productionSources.length).toBeGreaterThanOrEqual(4);
  });

  it("only imports the domain, relative files and the seven SDK packages", () => {
    for (const file of productionSources) {
      for (const specifier of importsOf(readFileSync(file, "utf8"))) {
        expect(specifier, file).toMatch(
          /^(\.\.?\/|@koklo\/domain$|ai$|@ai-sdk\/(anthropic|openai|google|mistral|openai-compatible)$|@openrouter\/ai-sdk-provider$|@opentelemetry\/api$|node:dns\/promises$)/,
        );
      }
    }
  });

  it("SDK imports only exist under src/sdk and src/anthropic; node:dns only in the resolver", () => {
    for (const file of productionSources) {
      const source = readFileSync(file, "utf8");
      const specifiers = importsOf(source);
      const sdk = specifiers.some((s) => /^(ai|@ai-sdk\/.*|@openrouter\/.*)$/.test(s));
      expect(sdk && !/\/src\/sdk\//.test(file), file).toBe(false);
      expect(
        specifiers.includes("node:dns/promises") && !file.endsWith("src/common/dns-resolver.ts"),
        file,
      ).toBe(false);
    }
  });

  it("the test tooling only imports the domain, relative files and node:", () => {
    for (const file of allSources.filter((f) => f.includes("/src/testing/"))) {
      for (const specifier of importsOf(readFileSync(file, "utf8"))) {
        expect(specifier, file).toMatch(
          /^(\.\.?\/|@koklo\/domain(\/testing)?$|ai\/test$|node:[a-z/]+)/,
        );
      }
    }
  });

  it("reads neither the environment, nor the file system, nor the console", () => {
    for (const file of productionSources) {
      const code = readFileSync(file, "utf8")
        .split("\n")
        .filter((line) => !/^\s*(\/\/|\*|\/\*)/.test(line))
        .join("\n");
      for (const pattern of [
        /process\.env/,
        /\bconsole\./,
        /\brequire\s*\(/,
        /node:(?!dns\/promises)/,
        /\bimport\s*\(/,
      ]) {
        expect(code, `${file} contient ${pattern}`).not.toMatch(pattern);
      }
    }
  });

  it("the hard-coded URLs are the only provider address constants (constants.ts)", () => {
    const withUrl = productionSources.filter((f) =>
      /https?:\/\//.test(readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "")),
    );
    expect(withUrl.map((f) => f.replace(`${pkgDir}/`, ""))).toEqual([
      "src/common/provider-urls.ts",
    ]);
    expect(readFileSync(resolve(pkgDir, "src/sdk/create-model.ts"), "utf8")).not.toMatch(
      /https?:\/\//,
    );
  });

  it("no file over 300 lines", () => {
    for (const file of filesUnder(resolve(pkgDir, "src")).concat(
      filesUnder(resolve(pkgDir, "test")),
    )) {
      expect(readFileSync(file, "utf8").split("\n").length, file).toBeLessThanOrEqual(300);
    }
  });

  it("no exception to the 50-lines-per-function limit in src (shared Biome config)", () => {
    const biome = readFileSync(resolve(pkgDir, "biome.json"), "utf8");
    expect(biome).toContain('"extends": "//"');
    const overridden = json<{ overrides?: { includes: string[] }[] }>(
      resolve(pkgDir, "biome.json"),
    );
    for (const override of overridden.overrides ?? []) {
      expect(override.includes.every((glob) => glob.startsWith("test/"))).toBe(true);
    }
  });
});
