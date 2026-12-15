import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { parseFeatureMarkdown } from "../src/index.ts";
import { splitFrontMatter } from "../src/parse/frontmatter.ts";
import { validFile } from "./helpers.ts";

/**
 * TK-53a: `splitFrontMatter` leaves `parse/feature-markdown.ts` for a shared module
 * `src/parse/frontmatter.ts` (reused by the future business rule parser, TK-53c).
 * Signature: `splitFrontMatter(content: string): { front: string; body: string[] } | undefined`.
 * Behaviour IDENTICAL to the old one: BOM removed, line separator `\r?\n`, `---` delimiters
 * tolerating trailing spaces, `undefined` if absent or not terminated, never throws.
 */
describe("splitFrontMatter: behaviour kept", () => {
  it("separates the front matter from the body, empty body line kept", () => {
    expect(splitFrontMatter("---\nid: F-1\ntitre: T\n---\n\n## Description\nx\n")).toEqual({
      front: "id: F-1\ntitre: T",
      body: ["", "## Description", "x", ""],
    });
  });

  it("accepts CRLF", () => {
    expect(splitFrontMatter("---\r\nid: x\r\n---\r\ncorps\r\n")).toEqual({
      front: "id: x",
      body: ["corps", ""],
    });
  });

  it("removes a leading BOM", () => {
    expect(splitFrontMatter("﻿---\nid: x\n---\ncorps")).toEqual({
      front: "id: x",
      body: ["corps"],
    });
  });

  it("tolerates spaces after the delimiters", () => {
    expect(splitFrontMatter("---  \nid: x\n---\t\ncorps")).toEqual({
      front: "id: x",
      body: ["corps"],
    });
  });

  it("empty front matter", () => {
    expect(splitFrontMatter("---\n---\ncorps")).toEqual({ front: "", body: ["corps"] });
  });

  it("stops at the first closing delimiter and keeps the following `---` in the body", () => {
    expect(splitFrontMatter("---\na: 1\n---\ntexte\n---\nsuite")).toEqual({
      front: "a: 1",
      body: ["texte", "---", "suite"],
    });
  });

  it.each([
    ["contenu vide", ""],
    ["pas de front matter", "## Description\nx\n"],
    ["ligne vide avant le délimiteur", "\n---\na: 1\n---\n"],
    ["délimiteur indenté", " ---\na: 1\n---\n"],
    ["délimiteur suivi de texte", "--- x\na: 1\n---\n"],
    ["front matter non terminé", "---\na: 1\nb: 2\n"],
    ["un seul délimiteur", "---"],
  ])("undefined : %s", (_label, content) => {
    expect(splitFrontMatter(content)).toBeUndefined();
  });

  it("never throws on absurd content", () => {
    for (const junk of ["\u0000", "---\n\u0000\n---", "﻿", "---\r", "\r\n---\r\n---"]) {
      expect(() => splitFrontMatter(junk)).not.toThrow();
    }
  });
});

describe("splitFrontMatter: shared module", () => {
  const source = (file: string) =>
    readFileSync(resolve(import.meta.dirname, "../src", file), "utf8");

  it("is no longer defined in feature-markdown.ts, which imports it from the shared module", () => {
    const feature = source("parse/feature-markdown.ts");
    expect(feature).not.toMatch(/function\s+splitFrontMatter/);
    expect(feature).toMatch(
      /import\s*\{[^}]*\bsplitFrontMatter\b[^}]*\}\s*from\s*"\.\/frontmatter\.ts"/,
    );
  });
});

describe("non-regression of parseFeatureMarkdown (behaviour unchanged by the extraction)", () => {
  const PATH = "features/F-001-inscription.md";
  const fixture = validFile(PATH);

  it("CRLF and BOM give the same feature as LF", () => {
    const lf = parseFeatureMarkdown(PATH, fixture);
    const crlf = parseFeatureMarkdown(PATH, fixture.replace(/\n/g, "\r\n"));
    const bom = parseFeatureMarkdown(PATH, `﻿${fixture}`);
    expect(lf.ok).toBe(true);
    expect(crlf).toEqual(lf);
    expect(bom).toEqual(lf);
  });

  it("missing or unterminated front matter: STRUCT_FRONT_MATTER_MISSING without a pointer", () => {
    for (const content of ["## Description\nx\n", "---\nid: F-001\n## Description\nx\n"]) {
      const res = parseFeatureMarkdown(PATH, content);
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.issues).toMatchObject([
          { code: "STRUCT_FRONT_MATTER_MISSING", path: PATH, pointer: "", severity: "error" },
        ]);
      }
    }
  });
});
