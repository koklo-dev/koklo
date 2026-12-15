import { spawnSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";
import { findForbiddenTestingImports } from "../src/forbidden-testing-imports.ts";

/**
 * Guard of the LLM port's fakes (TK-54a, ADR 0011, review 50c no. 1). `FakeLlm` (`@koklo/domain/testing`)
 * and the simulated transport (`@koklo/llm/testing`) are wired only by the tests and the e2e
 * stack launcher; they must never enter the shipped code. Model: `e2e-stack-guard.test.ts`.
 */
const repoRoot = fileURLToPath(new URL("../../..", import.meta.url));
const SOURCE = /\.(ts|tsx|mts|cts|js|mjs|cjs)$/;
const TEST_FILE = /\.(test|spec)\.[cm]?[jt]sx?$/;
const SKIPPED = new Set(["node_modules", "dist", ".next", ".turbo", "coverage"]);

function productionRoots(): string[] {
  return ["apps", "core", "modules", "connectors", "packages"].flatMap((group) =>
    readdirSync(join(repoRoot, group), { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => join(repoRoot, group, entry.name, "src"))
      .filter((dir) => statSync(dir, { throwIfNoEntry: false })?.isDirectory()),
  );
}

function* walk(dir: string): Generator<string> {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!SKIPPED.has(entry.name)) yield* walk(path);
    } else if (SOURCE.test(entry.name)) yield path;
  }
}

/** Production = `src/` outside the `testing/` folder (published tooling) and outside test files. */
const isProduction = (file: string): boolean =>
  !/\/src\/(?:.*\/)?testing\//.test(file) && !TEST_FILE.test(file);

describe("the fake LLM stays out of production code", () => {
  it("no production code imports @koklo/domain/testing or @koklo/llm/testing", () => {
    const offenders = productionRoots()
      .flatMap((dir) => [...walk(dir)])
      .filter(isProduction)
      .filter((file) => findForbiddenTestingImports(readFileSync(file, "utf8")).length > 0)
      .map((file) => relative(repoRoot, file));
    expect(offenders).toEqual([]);
  });

  it("does scan the sources (guard against an empty guard)", () => {
    const files = productionRoots()
      .flatMap((dir) => [...walk(dir)])
      .filter(isProduction);
    expect(files.length).toBeGreaterThan(50);
    expect(files.some((f) => f.endsWith("core/llm/src/anthropic/anthropic-provider.ts"))).toBe(
      true,
    );
  });
});

/** Keeps the deep import guard from reading these examples as real imports. */
const importFrom = (specifier: string): string => `import { x } from "${specifier}";`;

describe("forbidden imports detector", () => {
  it.each([
    ['import { FakeLlm } from "@koklo/domain/testing";', "@koklo/domain/testing"],
    ["import { FakeLlm } from '@koklo/domain/testing';", "@koklo/domain/testing"],
    ['import type { Subject } from "@koklo/domain/testing";', "@koklo/domain/testing"],
    ['export * from "@koklo/llm/testing";', "@koklo/llm/testing"],
    ['export { SimulatedAnthropicTransport } from "@koklo/llm/testing";', "@koklo/llm/testing"],
    ['const m = await import("@koklo/domain/testing");', "@koklo/domain/testing"],
    ["const m = await import('@koklo/llm/testing');", "@koklo/llm/testing"],
    ['const m = require("@koklo/domain/testing");', "@koklo/domain/testing"],
    ['import fake = require("@koklo/llm/testing");', "@koklo/llm/testing"],
    ['import "@koklo/domain/testing";', "@koklo/domain/testing"],
    ['import {\n  FakeLlm,\n} from\n  "@koklo/domain/testing";', "@koklo/domain/testing"],
    [importFrom("@koklo/domain/testing/fake-llm.ts"), "@koklo/domain/testing/fake-llm.ts"],
    [
      'import { x } from "../../domain/src/testing/fake-llm.ts";',
      "../../domain/src/testing/fake-llm.ts",
    ],
    ['import { x } from "../../llm/dist/testing/index.js";', "../../llm/dist/testing/index.js"],
    [importFrom("@koklo/domain/dist/testing/index.js"), "@koklo/domain/dist/testing/index.js"],
  ])("detects %j", (source, specifier) => {
    expect(findForbiddenTestingImports(source)).toEqual([specifier]);
  });

  it.each([
    'import { llmCredential } from "@koklo/domain";',
    'import { AnthropicProvider } from "@koklo/llm";',
    'import { x } from "./testing-helpers.ts";',
    'import { x } from "@koklo/github/testing";',
    '// import { FakeLlm } from "@koklo/domain/testing";',
    'const doc = "voir @koklo/domain/testing dans la doc";',
  ])("ignore %j", (source) => {
    expect(findForbiddenTestingImports(source)).toEqual([]);
  });

  it("reports each occurrence of a file that has several", () => {
    const source = [
      'import { FakeLlm } from "@koklo/domain/testing";',
      'import { SimulatedAnthropicTransport } from "@koklo/llm/testing";',
    ].join("\n");
    expect(findForbiddenTestingImports(source)).toEqual([
      "@koklo/domain/testing",
      "@koklo/llm/testing",
    ]);
  });
});

describe("Biome rule noRestrictedImports (second net)", () => {
  const FAKE = 'import { FakeLlm } from "@koklo/domain/testing";\nexport const f = FakeLlm;\n';
  const SIM =
    'import { SimulatedAnthropicTransport } from "@koklo/llm/testing";\nexport const t = SimulatedAnthropicTransport;\n';
  const biome = join(repoRoot, "core/config/node_modules/.bin/biome");
  const workdirs: string[] = [];

  afterAll(() => {
    for (const dir of workdirs) rmSync(dir, { recursive: true, force: true });
  });

  /** Temporary project that reuses the root Biome config (the inheritance points to the repository). */
  function lint(path: string, source: string) {
    const dir = mkdtempSync(join(tmpdir(), "koklo-biome-guard-"));
    workdirs.push(dir);
    const root = JSON.parse(readFileSync(join(repoRoot, "biome.json"), "utf8"));
    root.extends = [join(repoRoot, "core/config/biome.json")];
    root.plugins = root.plugins?.map((plugin: string) => join(repoRoot, plugin));
    writeFileSync(join(dir, "biome.json"), JSON.stringify(root));
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), source);
    const result = spawnSync(biome, ["lint", path], { cwd: dir, encoding: "utf8" });
    return { status: result.status, output: result.stdout + result.stderr };
  }

  it.each([
    ["apps/api/src/llm/llm.module.ts", FAKE],
    ["apps/worker/src/main.ts", SIM],
    ["packages/delivery/src/runner.ts", FAKE],
  ])("refuses importing the fake in %s", (path, source) => {
    const result = lint(path, source);
    expect(result.output).toContain("noRestrictedImports");
    expect(result.status).not.toBe(0);
  });

  it.each([
    ["apps/api/test/ai.test.ts", FAKE],
    ["core/llm/test/anthropic.test.ts", SIM],
    ["packages/domain/src/testing/other.ts", FAKE],
    ["core/llm/src/testing/index.ts", SIM],
    ["e2e/scripts/stack.ts", FAKE],
  ])("allows importing the fake in %s", (path, source) => {
    const result = lint(path, source);
    expect(result.output).not.toMatch(/noRestrictedImports|configuration/);
    expect(result.status).toBe(0);
  });

  it("keeps the icon rule (lucide) in place", () => {
    // Built dynamically: the design test forbids this string in every file of the repository.
    const icons = ["lucide", "react"].join("-");
    const result = lint(
      "apps/web/src/x.ts",
      `import { Home } from "${icons}";\nexport const h = Home;\n`,
    );
    expect(result.output).toContain("noRestrictedImports");
  });
});
