import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/** TK-50b: the port's files are pure (relative imports, no clock, no randomness, no I/O). */
const srcDir = resolve(import.meta.dirname, "..", "src");
const FILES = [
  "llm-budget.ts",
  "llm-credential.ts",
  "llm-provider.ts",
  "llm-provider-errors.ts",
  "llm-provider-id.ts",
  "llm-request.ts",
  "llm-errors.ts",
  "llm-output.ts",
  "llm-prompt.ts",
  "untrusted.ts",
  "trusted.ts",
];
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
];
const codeOf = (file: string) =>
  readFileSync(resolve(srcDir, file), "utf8")
    .split("\n")
    .filter((line) => {
      const t = line.trim();
      return !(t.startsWith("//") || t.startsWith("*") || t.startsWith("/**"));
    })
    .join("\n");

describe("purity of the LLM port", () => {
  it.each(FILES)("%s: relative imports only", (file) => {
    for (const spec of importsOf(readFileSync(resolve(srcDir, file), "utf8"))) {
      expect(spec.startsWith("./"), `${file} importe « ${spec} »`).toBe(true);
    }
  });

  it.each(FILES)("%s: no clock, no randomness, no I/O, no node module", (file) => {
    const code = codeOf(file);
    for (const pattern of FORBIDDEN) {
      expect(pattern.test(code), `${file} contient ${pattern}`).toBe(false);
    }
  });

  it.each(FILES)("%s: at most 300 lines", (file) => {
    expect(readFileSync(resolve(srcDir, file), "utf8").split("\n").length).toBeLessThanOrEqual(300);
  });
});
