import { describe, expect, it } from "vitest";
import { docGapsOf, sectionNumber, selectedSectionOf } from "../src/lib/architecture-document.ts";
import { sectionOperation } from "../src/lib/section-edit.ts";

/** TK-111 lot C (maquette 13 l.273-325, 750-800) : lecture du document, ordre, manques de la colonne Agent. */
const section = (num: number, slug: string, status: string, markdown = "") => ({
  specId: `DOC-${slug}`,
  slug,
  num,
  path: `architecture/overview/${String(num).padStart(2, "0")}-${slug}.md`,
  title: slug,
  status: status as "validee",
  markdown,
  updatedAt: null,
  lastAuthor: null,
});

describe("sections", () => {
  const sections = [
    section(1, "contexte", "validee"),
    section(2, "principes", "a_relire", "# P"),
    section(3, "sauvegarde", "a_rediger"),
  ];

  it("numéro sur deux chiffres", () => {
    expect(sectionNumber(7)).toBe("07");
    expect(sectionNumber(12)).toBe("12");
  });

  it("la section ouverte est celle de ?s=, sinon la première", () => {
    expect(selectedSectionOf(sections, "principes")?.slug).toBe("principes");
    expect(selectedSectionOf(sections, "inconnue")?.slug).toBe("contexte");
    expect(selectedSectionOf(sections, undefined)?.slug).toBe("contexte");
    expect(selectedSectionOf([], undefined)).toBeUndefined();
  });

  it("« Ce qui manque encore » liste les sections à rédiger", () => {
    expect(docGapsOf(sections)).toEqual(["sauvegarde : section vide."]);
    expect(docGapsOf([section(1, "a", "validee")])).toEqual([]);
  });

  it("« Marquer comme validée » : doc.section.update du statut seul", () => {
    expect(sectionOperation("DOC-principes", { status: "validee" })).toEqual({
      kind: "doc.section.update",
      specId: "DOC-principes",
      status: "validee",
    });
  });
});
