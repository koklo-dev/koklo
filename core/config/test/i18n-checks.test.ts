import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  catalogIssues,
  findCatalogDirs,
  findJsxLiterals,
  findScreenFiles,
  hardCodedTexts,
} from "../src/i18n-checks.ts";

const repoRoot = fileURLToPath(new URL("../../..", import.meta.url));
const fixtures = fileURLToPath(new URL("../fixtures/i18n/", import.meta.url));

describe("message catalogs: same keys in every language (KO-013)", () => {
  it("names a key present in fr.json and missing in en.json, and the other way round", () => {
    const issues = catalogIssues(`${fixtures}missing-key/src/messages`, fixtures);
    expect(issues).toContain(
      'missing-key/src/messages/en.json: missing key "idea.publish.done" (present in fr.json)',
    );
    expect(issues).toContain(
      'missing-key/src/messages/en.json: extra key "idea.publish.extra" (absent from fr.json)',
    );
    expect(issues).toContain(
      'missing-key/src/messages/fr.json: key "Idea title" is not module.area.meaning',
    );
    expect(issues).toHaveLength(3);
  });

  it("finds the catalogs of the repository, the Kit's and the shell's included", () => {
    const dirs = findCatalogDirs(repoRoot).map((dir) => dir.slice(repoRoot.length));
    expect(dirs).toEqual(
      expect.arrayContaining([
        "apps/web/src/messages",
        "core/kit/src/messages",
        "core/shell/src/messages",
      ]),
    );
  });

  it("every catalog of the repository has the keys of fr.json, and only them", () => {
    const issues = findCatalogDirs(repoRoot).flatMap((dir) => catalogIssues(dir, repoRoot));
    expect(issues).toEqual([]);
  });
});

describe("no hard-coded text in a screen (KO-013)", () => {
  it("names the file and the line of a <p>Bonjour</p> in modules/idea/src/ui", () => {
    const files = findScreenFiles(`${fixtures}hard-coded`);
    expect(files.map((file) => file.slice(fixtures.length))).toEqual([
      "hard-coded/modules/idea/src/ui/greeting.tsx",
    ]);
    expect(hardCodedTexts(`${fixtures}hard-coded`, files)).toEqual([
      'modules/idea/src/ui/greeting.tsx:6:10 "Bonjour"',
      'modules/idea/src/ui/greeting.tsx:10:26 "Votre nom"',
      'modules/idea/src/ui/greeting.tsx:11:20 "plusieurs"',
      'modules/idea/src/ui/greeting.tsx:12:23 "critères"',
    ]);
  });

  it("lets punctuation, digits, symbols and non-text attributes through", () => {
    const code = `export const A = () => (
      <div className="row between" data-testid="list" role="status">
        {a} · {b} — 3/4 + … {"·"}
        <img alt="" src="/logo.svg" />
      </div>
    );`;
    expect(findJsxLiterals("a.tsx", code)).toEqual([]);
  });

  it("finds texts in fragments, logical expressions and text attributes", () => {
    const code = `export const A = ({ ok }: { ok: boolean }) => (
      <>
        {ok && "Saved"}
        <button aria-label={ok ? "Close" : label} type="button" />
      </>
    );`;
    expect(findJsxLiterals("a.tsx", code).map(({ line, text }) => `${line} ${text}`)).toEqual([
      "3 Saved",
      "4 Close",
    ]);
  });

  it("the screens of the repository have no hard-coded text", () => {
    const files = findScreenFiles(repoRoot).map((file) => file.slice(repoRoot.length));
    expect(files.length).toBeGreaterThan(5);
    expect(files).toContain("core/shell/src/components/dock.tsx");
    // The module template's screens are copied into every new module (KO-015).
    expect(files).toContain("templates/module/src/ui/app/module-template-screen.tsx");
    expect(hardCodedTexts(repoRoot)).toEqual([]);
  });
});
