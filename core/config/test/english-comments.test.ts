import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "@babel/parser";
import { describe, expect, it } from "vitest";

/**
 * KO-020: comments are written in English. A search for common French words (whole words) in the comments of every
 * workspace finds nothing, outside the message catalogs (`messages/`) and the French UI copy that comments quote on
 * purpose, listed below.
 */
const repoRoot = fileURLToPath(new URL("../../..", import.meta.url));
const GROUPS = ["apps", "core", "connectors", "modules", "templates", "packages", "e2e"];
const SOURCE = /\.(ts|tsx|mts|cts|js|jsx|mjs|cjs)$/;
const SKIPPED = new Set([
  "node_modules",
  "dist",
  ".turbo",
  "coverage",
  "generated",
  "messages",
  "test-results",
  "playwright-report",
  "screens-report",
]);
const FRENCH_WORDS =
  /(?<![\p{L}\p{N}_'’-])(le|la|les|des|une|est|pour|avec|dans)(?![\p{L}\p{N}_'’-])/giu;

/**
 * French texts a comment may quote: UI copy from the boards (Fin*) or the message catalogs, and the French demo
 * world. Each entry is removed from a comment before the search, so a quote never hides the rest of the comment.
 */
const QUOTED_FRENCH = [
  "Ici, Marie et l’équipe essaient la version avant sa mise en ligne.",
  "Figer le Fonctionnel pour v0.1.0 ?",
  "Effacer la recherche",
  "Pagination des critères",
  "Chargement des tickets",
  "Rechercher une fonctionnalité",
  "Modifier les widgets",
  "Ajouter une app",
  "Pourquoi Koklo le propose",
  "Valider la charte",
  "La charte",
  "Modifier la charte",
];

function* walk(dir: string): Generator<string> {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!SKIPPED.has(entry.name) && !entry.name.startsWith("dist")) yield* walk(path);
    } else if (SOURCE.test(entry.name)) yield path;
  }
}

/** The French words a comment still holds once code spans (`…`) and the allowed quotes are removed. */
function frenchWordsIn(comment: string): string[] {
  let prose = comment.replace(/`[^`\n]*`/g, " ");
  for (const quote of QUOTED_FRENCH) prose = prose.replaceAll(quote, " ");
  return [...prose.matchAll(FRENCH_WORDS)].map((match) => match[0]);
}

function commentsOf(file: string): { line: number; text: string }[] {
  const ast = parse(readFileSync(file, "utf8"), {
    sourceType: "unambiguous",
    plugins: /x$/.test(file) ? ["typescript", "jsx"] : ["typescript"],
    errorRecovery: true,
  });
  return (ast.comments ?? []).map((comment) => ({
    line: comment.loc?.start.line ?? 0,
    text: comment.value,
  }));
}

describe("comments are in English (KO-020)", () => {
  it("no comment outside messages/ holds a common French word", () => {
    const files = GROUPS.flatMap((group) => [...walk(join(repoRoot, group))]);
    expect(files.length).toBeGreaterThan(500);
    const offenders = files.flatMap((file) =>
      commentsOf(file)
        .filter((comment) => frenchWordsIn(comment.text).length > 0)
        .map((comment) => `${relative(repoRoot, file)}:${comment.line}: ${comment.text.trim()}`),
    );
    expect(offenders).toEqual([]);
  });

  it.each([
    ["// Rejoué : refusé, la clé est la même.", ["la", "est", "la"]],
    ["/** Les données des projets, pour une personne. */", ["Les", "des", "pour", "une"]],
    ["/* Dans la file d'attente avec le reste */", ["Dans", "la", "avec", "le"]],
  ])("finds the French words of %j", (comment, words) => {
    expect(frenchWordsIn(comment)).toEqual(words);
  });

  it.each([
    '/** The question: "Figer le Fonctionnel pour v0.1.0 ?" */',
    "// Reads `## Contexte` and `statut: est-ce` as code, not prose.",
    "// l'adresse, d'une, l’idée: elisions are not whole words",
    "/** The best place for a test; the latest one wins. */",
  ])("lets %j through", (comment) => {
    expect(frenchWordsIn(comment)).toEqual([]);
  });
});
