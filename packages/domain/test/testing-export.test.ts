import { existsSync, readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import * as domain from "../src/index.ts";
import * as testing from "../src/testing/index.ts";

/** TK-50c: `@koklo/domain/testing` subpath, outside the production API, pure like the rest. */
const root = resolve(import.meta.dirname, "..");
const testingDir = resolve(root, "src", "testing");
const pkg = JSON.parse(readFileSync(resolve(root, "package.json"), "utf8"));

const importsOf = (source: string) =>
  [...source.matchAll(/(?:from|import)\s*\(?\s*["']([^"']+)["']/g)].map((m) => m[1] as string);
const FORBIDDEN = [
  /\bDate\b/,
  /\bMath\.random\b/,
  /\bcrypto\b/,
  /\bprocess\b/,
  /\bfetch\s*\(/,
  /\brequire\s*\(/,
  /\bsetTimeout\b|\bsetInterval\b|\bqueueMicrotask\b/,
  /\bperformance\b/,
  /\bconsole\b/,
  /node:/,
  /\bvitest\b/,
];
const codeOf = (path: string) =>
  readFileSync(path, "utf8")
    .split("\n")
    .filter((line) => {
      const t = line.trim();
      return !(t.startsWith("//") || t.startsWith("*") || t.startsWith("/**"));
    })
    .join("\n");

const files = readdirSync(testingDir).filter((f) => f.endsWith(".ts"));

describe("export ./testing", () => {
  it("declares the ./testing subpath in package.json (types and default to dist/testing)", () => {
    expect(pkg.exports["./testing"]).toEqual({
      types: "./dist/testing/index.d.ts",
      default: "./dist/testing/index.js",
    });
    expect(pkg.exports["."]).toEqual({ types: "./dist/index.d.ts", default: "./dist/index.js" });
  });

  it("is compiled by tsconfig.build.json (all of src, without excluding testing)", () => {
    const build = JSON.parse(readFileSync(resolve(root, "tsconfig.build.json"), "utf8"));
    expect(build.include).toContain("src");
    expect(JSON.stringify(build.exclude)).not.toMatch(/testing/);
  });

  it("exports the fake, the suite and its errors", () => {
    for (const name of [
      "FakeLlm",
      "FakeLlmScriptExhaustedError",
      "runLlmConformance",
      "llmConformanceCases",
      "LlmConformanceFailure",
      "LLM_CONFORMANCE_CASE_NAMES",
      "LLM_FAILURE_TRIGGERS",
    ]) {
      expect(testing, name).toHaveProperty(name);
    }
  });

  it("keeps the fake out of the public production index", () => {
    for (const name of Object.keys(testing)) {
      expect(domain, name).not.toHaveProperty(name);
    }
    expect(readFileSync(resolve(root, "src", "index.ts"), "utf8")).not.toMatch(/testing/);
  });
});

describe("purity of src/testing", () => {
  it("holds the expected files", () => {
    expect(files.sort()).toEqual([
      "fake-llm.ts",
      "index.ts",
      "llm-conformance-hardening.ts",
      "llm-conformance.ts",
    ]);
    expect(existsSync(resolve(testingDir, "fake-llm.ts"))).toBe(true);
  });

  it.each(["fake-llm.ts", "index.ts", "llm-conformance.ts"])(
    "%s: relative imports only",
    (file) => {
      for (const spec of importsOf(readFileSync(resolve(testingDir, file), "utf8"))) {
        expect(spec.startsWith("./") || spec.startsWith("../"), `${file} importe « ${spec} »`).toBe(
          true,
        );
      }
    },
  );

  it.each(["fake-llm.ts", "index.ts", "llm-conformance.ts"])(
    "%s: no clock, no randomness, no timer, no I/O, no test engine",
    (file) => {
      const code = codeOf(resolve(testingDir, file));
      for (const pattern of FORBIDDEN) {
        expect(pattern.test(code), `${file} contient ${pattern}`).toBe(false);
      }
    },
  );

  it.each(["fake-llm.ts", "index.ts", "llm-conformance.ts"])("%s: at most 300 lines", (file) => {
    expect(readFileSync(resolve(testingDir, file), "utf8").split("\n").length).toBeLessThanOrEqual(
      300,
    );
  });

  it("the root purity test is extended: no subfolder of src escapes the check", () => {
    const walk = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
        e.isDirectory()
          ? walk(resolve(dir, e.name))
          : e.name.endsWith(".ts")
            ? [resolve(dir, e.name)]
            : [],
      );
    const all = walk(resolve(root, "src"));
    expect(all.length).toBeGreaterThan(files.length);
    for (const file of all) {
      for (const spec of importsOf(readFileSync(file, "utf8"))) {
        const ok =
          spec.startsWith("./") ||
          spec.startsWith("../") ||
          spec === "@koklo/contract" ||
          spec === "@koklo/config";
        expect(ok, `${file} importe « ${spec} »`).toBe(true);
      }
    }
  });
});
