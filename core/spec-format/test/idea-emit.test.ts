import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import {
  checkSpec,
  EmitIdeaError,
  emitIdeaIndex,
  emitIdeaPage,
  emitIdeaSynthesis,
  type IdeaIndex,
  type IdeaPageFile,
} from "../src/index.ts";
import { deepFreeze, validFiles } from "./helpers.ts";

/**
 * TK-89 batch B (T3): pure emitters of the files `idea/<slug>.md` and `idea/_index.yaml`
 * (handover 02 §4). The values are serialized by `yaml`: a title with `:`, `#` or
 * quotes reads back identically; a line break or a control character is refused.
 */
const page = (over: Partial<IdeaPageFile> = {}): IdeaPageFile => ({
  slug: "perimetre",
  title: "Périmètre",
  status: "draft",
  required: true,
  origin: "template",
  updatedAt: "2026-11-05T09:30:00.000Z",
  contributors: ["Awa", "Marie Lefèvre"],
  contentMd: "## Dans le périmètre\n\n- Une chose\n",
  ...over,
});

const frontmatterOf = (text: string): Record<string, unknown> => {
  const match = /^---\n([\s\S]*?)\n---\n/.exec(text);
  if (!match) throw new Error("pas d'en-tête");
  return parse(match[1] ?? "") as Record<string, unknown>;
};

describe("emitIdeaPage", () => {
  it("writes the handover's header then the title and the content", () => {
    const text = emitIdeaPage(page());
    expect(frontmatterOf(text)).toEqual({
      id: "perimetre",
      titre: "Périmètre",
      statut: "brouillon",
      requise: true,
      origine: "template",
      mis_a_jour: "2026-11-05",
      contributeurs: ["Awa", "Marie Lefèvre"],
    });
    expect(text.endsWith("---\n# Périmètre\n\n## Dans le périmètre\n\n- Une chose\n")).toBe(true);
  });

  it("translates the statuses: empty vide, draft brouillon, review a-relire, stable stable", () => {
    const statuts = (["empty", "draft", "review", "stable"] as const).map(
      (status) => frontmatterOf(emitIdeaPage(page({ status }))).statut,
    );
    expect(statuts).toEqual(["vide", "brouillon", "a-relire", "stable"]);
  });

  it("empty page: title alone, no extra line", () => {
    expect(
      emitIdeaPage(page({ contentMd: "", contributors: [] })).endsWith("---\n# Périmètre\n"),
    ).toBe(true);
  });

  it("a title with a colon, a hash and quotes reads back identically", () => {
    const title = `Risque: "coût" # 2 'x' - [a]`;
    expect(frontmatterOf(emitIdeaPage(page({ title }))).titre).toBe(title);
  });

  it("refuses a line break or a control character in the title, the slug or a contributor", () => {
    for (const over of [
      { title: "a\nb" },
      { title: "a\rb" },
      { title: "a\u0000b" },
      { title: "a\u2028b" },
      { slug: "a\nb" },
      { contributors: ["Eve\nstatut: stable"] },
    ]) {
      expect(() => emitIdeaPage(page(over))).toThrow(EmitIdeaError);
    }
  });

  it("refuses a malformed date and a NUL in the content", () => {
    expect(() => emitIdeaPage(page({ updatedAt: "hier" }))).toThrow(EmitIdeaError);
    expect(() => emitIdeaPage(page({ contentMd: "a\u0000b" }))).toThrow(EmitIdeaError);
  });

  it("is pure: the frozen input is not modified, two calls give the same text", () => {
    const input = deepFreeze(page());
    expect(emitIdeaPage(input)).toBe(emitIdeaPage(input));
  });
});

const index = (over: Partial<IdeaIndex> = {}): IdeaIndex => ({
  structure: "cadrage-par-defaut",
  pages: [
    { slug: "perimetre", title: "Périmètre", position: 1, required: true, origin: "template" },
    { slug: "vision", title: "Vision", position: 0, required: true, origin: "template" },
    {
      slug: "concurrence",
      title: "Concurrence: et alternatives",
      position: 2,
      required: false,
      origin: "agent",
    },
    { slug: "glossaire", title: "Glossaire", position: 3, required: false, origin: "user" },
  ],
  ...over,
});

describe("emitIdeaIndex", () => {
  it("sorts the pages by position, requise only when true, origine only outside the template", () => {
    const parsed = parse(emitIdeaIndex(index())) as { structure: string; pages: unknown[] };
    expect(parsed.structure).toBe("cadrage-par-defaut");
    expect(parsed.pages).toEqual([
      { slug: "vision", titre: "Vision", requise: true },
      { slug: "perimetre", titre: "Périmètre", requise: true },
      { slug: "concurrence", titre: "Concurrence: et alternatives", origine: "agent" },
      { slug: "glossaire", titre: "Glossaire", origine: "user" },
    ]);
  });

  it("one page per line, in compact notation, under a path comment", () => {
    const text = emitIdeaIndex(index());
    expect(text.startsWith("# idea/_index.yaml\n")).toBe(true);
    expect(text).toContain("  - { slug: vision, titre: Vision, requise: true }");
  });

  it("refuses a title on several lines or a duplicate slug", () => {
    expect(() =>
      emitIdeaIndex(
        index({
          pages: [{ slug: "a", title: "x\ny", position: 0, required: false, origin: "user" }],
        }),
      ),
    ).toThrow(EmitIdeaError);
    const p = { slug: "a", title: "A", position: 0, required: false, origin: "user" } as const;
    expect(() => emitIdeaIndex(index({ pages: [p, { ...p, position: 1 }] }))).toThrow(
      EmitIdeaError,
    );
  });
});

describe("checkSpec and the idea/ folder", () => {
  it("reports nothing more when idea/ is added to a valid spec", () => {
    const before = checkSpec(validFiles()).issues;
    const files = [
      ...validFiles(),
      { path: "idea/perimetre.md", content: emitIdeaPage(page()) },
      { path: "idea/_index.yaml", content: emitIdeaIndex(index()) },
    ];
    expect(checkSpec(files).issues).toEqual(before);
  });
});

describe("emitIdeaSynthesis (TK-91) : idea/_synthese.md", () => {
  const input = {
    source: "idea-v1",
    updatedAt: "2026-11-09T09:30:00.000Z",
    contentMd: "## Résumé\n\nUn outil de cadrage.\n",
  };

  it("writes a header flagged as generated (genere: true), the source, the date, then the content", () => {
    const text = emitIdeaSynthesis(input);
    expect(text.startsWith("---\n")).toBe(true);
    expect(text).toContain("genere: true");
    expect(text).toContain("source: idea-v1");
    const header = frontmatterOf(text);
    expect(header).toMatchObject({
      id: "_synthese",
      titre: "Synthèse",
      genere: true,
      source: "idea-v1",
      mis_a_jour: "2026-11-09",
    });
    expect(text).toContain("# Synthèse\n\n## Résumé\n\nUn outil de cadrage.\n");
  });

  it("is pure: same input, same text, frozen input not modified", () => {
    const frozen = deepFreeze({ ...input });
    expect(emitIdeaSynthesis(frozen)).toBe(emitIdeaSynthesis(input));
  });

  it.each(["idea-v0", "idea-v1\nx: y", "v1", "idea-v10000", ""])(
    "refuses the source %j (EmitIdeaError, pointer /source)",
    (source) => {
      expect(() => emitIdeaSynthesis({ ...input, source })).toThrow(EmitIdeaError);
      try {
        emitIdeaSynthesis({ ...input, source });
      } catch (error) {
        expect((error as EmitIdeaError).path).toBe("/source");
      }
    },
  );

  it("refuses an invalid date and a NUL in the content", () => {
    expect(() => emitIdeaSynthesis({ ...input, updatedAt: "demain" })).toThrow(EmitIdeaError);
    expect(() => emitIdeaSynthesis({ ...input, contentMd: "a\0b" })).toThrow(EmitIdeaError);
  });

  it("an empty content only writes the title", () => {
    expect(emitIdeaSynthesis({ ...input, contentMd: "  " }).endsWith("# Synthèse\n")).toBe(true);
  });

  it("checkSpec says nothing more when idea/_synthese.md is added", () => {
    const before = checkSpec(validFiles()).issues;
    const files = [
      ...validFiles(),
      { path: "idea/_synthese.md", content: emitIdeaSynthesis(input) },
    ];
    expect(checkSpec(files).issues).toEqual(before);
  });
});
