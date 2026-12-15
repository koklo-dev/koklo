import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import * as domain from "../src/index.ts";

/**
 * TK-50a: the marking files are pure: relative imports only, no I/O, no clock
 * and no randomness (the nonce is given by the caller).
 */
const srcDir = resolve(import.meta.dirname, "..", "src");
const FILES = ["untrusted.ts", "trusted.ts", "llm-prompt.ts", "llm-output.ts", "llm-errors.ts"];
const importsOf = (source: string) =>
  [...source.matchAll(/(?:from|import)\s*\(?\s*["']([^"']+)["']/g)].map((m) => m[1] as string);
const FORBIDDEN = [
  /\bDate\b/,
  /\bMath\.random\b/,
  /\bcrypto\b/,
  /\bprocess\b/,
  /\bfetch\s*\(/,
  /\brequire\s*\(/,
  /\bsetTimeout\b|\bsetInterval\b/,
  /\bperformance\b/,
  /\bconsole\b/,
];
const codeOf = (file: string) =>
  readFileSync(resolve(srcDir, file), "utf8")
    .split("\n")
    .filter((line) => {
      const t = line.trim();
      return !(t.startsWith("//") || t.startsWith("*") || t.startsWith("/**"));
    })
    .join("\n");

describe("purity of untrusted data marking", () => {
  it.each(FILES)("%s: relative imports only", (file) => {
    for (const spec of importsOf(readFileSync(resolve(srcDir, file), "utf8"))) {
      expect(spec.startsWith("./"), `${file} importe « ${spec} »`).toBe(true);
    }
  });

  it.each(FILES)("%s: no clock, no randomness, no I/O", (file) => {
    const code = codeOf(file);
    for (const pattern of FORBIDDEN) {
      expect(pattern.test(code), `${file} contient ${pattern}`).toBe(false);
    }
  });

  it.each(FILES)("%s: at most 300 lines", (file) => {
    expect(readFileSync(resolve(srcDir, file), "utf8").split("\n").length).toBeLessThanOrEqual(300);
  });

  it("exports the public API of marking", () => {
    for (const name of [
      "UNTRUSTED_ORIGINS",
      "Untrusted",
      "revealUntrusted",
      "Trusted",
      "trusted",
      "revealTrusted",
      "UNTRUSTED_DATA_POLICY",
      "FramedPrompt",
      "framePrompt",
      "unvalidated",
      "validateLlmOutput",
      "InvalidUntrustedOriginError",
      "TrustedInterpolationError",
      "InvalidPromptNonceError",
      "UntrustedDelimiterCollisionError",
      "LlmInvalidOutputError",
    ]) {
      expect(domain, name).toHaveProperty(name);
    }
  });
});
