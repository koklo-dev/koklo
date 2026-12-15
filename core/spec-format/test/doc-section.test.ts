import { describe, expect, it } from "vitest";
import {
  DOC_SECTION_DIR,
  DOC_SECTION_DIRS,
  docSectionPath,
  docSectionSlugOf,
  emitDocSection,
  parseDocSection,
} from "../src/index.ts";

/** TK-111 batch B (B508): section of the architecture document `architecture/overview/NN-<slug>.md`, without a database index. */
describe("section paths", () => {
  it("two-digit NN, slug of the title; the slug is read back from the path", () => {
    expect(DOC_SECTION_DIR).toBe("architecture/overview");
    expect(docSectionPath(3, "contexte")).toBe("architecture/overview/03-contexte.md");
    expect(docSectionPath(12, "flux")).toBe("architecture/overview/12-flux.md");
    expect(docSectionSlugOf("architecture/overview/03-contexte.md")).toEqual({
      num: 3,
      slug: "contexte",
    });
    expect(docSectionSlugOf("architecture/overview/contexte.md")).toBeUndefined();
    expect(docSectionSlugOf("architecture/overview/x/03-a.md")).toBeUndefined();
    expect(docSectionSlugOf("data/tables/03-a.md")).toBeUndefined();
  });
});

describe("sections of the technical specification (TK-115)", () => {
  it("same format, folder chosen by the deliverable", () => {
    expect(DOC_SECTION_DIRS).toEqual({
      architecture: "architecture/overview",
      technical: "tech/cahier-technique",
      security: "security/dossier",
    });
    expect(docSectionPath(1, "objet", "technical")).toBe("tech/cahier-technique/01-objet.md");
    expect(docSectionSlugOf("tech/cahier-technique/01-objet.md", "technical")).toEqual({
      num: 1,
      slug: "objet",
    });
    expect(docSectionSlugOf("tech/cahier-technique/01-objet.md")).toBeUndefined();
    expect(docSectionSlugOf("architecture/overview/01-contexte.md", "technical")).toBeUndefined();
  });
});

describe("reading a section", () => {
  it("without front matter: title of the first H1, brouillon status, body without the title", () => {
    const parsed = parseDocSection("# Architecture : contexte\n\nÀ compléter.\n");
    expect(parsed).toEqual({
      title: "Architecture : contexte",
      status: "brouillon",
      markdown: "À compléter.",
    });
  });

  it("front matter: status read; unknown status: brouillon", () => {
    expect(parseDocSection("---\nstatut: validee\n---\n# T\n\nCorps.\n").status).toBe("validee");
    expect(parseDocSection("---\nstatut: a_relire\n---\n# T\n\nCorps.\n").status).toBe("a_relire");
    expect(parseDocSection("---\nstatut: nimporte\n---\n# T\n\nCorps.\n").status).toBe("brouillon");
  });

  it("empty body: « À rédiger », even with a declared status", () => {
    expect(parseDocSection("# Titre\n").status).toBe("a_rediger");
    expect(parseDocSection("---\nstatut: validee\n---\n# Titre\n\n").status).toBe("a_rediger");
  });

  it("without an H1, the title is empty; an unreadable front matter is ignored", () => {
    expect(parseDocSection("Texte seul.\n").title).toBe("");
    expect(parseDocSection("---\nstatut: [\n---\n# T\n\nX\n").status).toBe("brouillon");
  });
});

describe("writing a section", () => {
  it("fixed front matter, title, body; identical reread, idempotent emission", () => {
    const text = emitDocSection({
      title: "Contexte",
      status: "a_relire",
      markdown: "Un texte.\n\nDeux.",
    });
    expect(text).toBe("---\nstatut: a_relire\n---\n# Contexte\n\nUn texte.\n\nDeux.\n");
    expect(parseDocSection(text)).toEqual({
      title: "Contexte",
      status: "a_relire",
      markdown: "Un texte.\n\nDeux.",
    });
    expect(emitDocSection(parseDocSection(text))).toBe(text);
  });

  it("section to write: title alone, without a status front matter", () => {
    expect(emitDocSection({ title: "Plus tard", status: "a_rediger", markdown: "" })).toBe(
      "---\nstatut: brouillon\n---\n# Plus tard\n",
    );
  });

  it("title on several lines or empty: refused", () => {
    expect(() => emitDocSection({ title: "A\nB", status: "brouillon", markdown: "x" })).toThrow();
    expect(() => emitDocSection({ title: "", status: "brouillon", markdown: "x" })).toThrow();
  });
});
