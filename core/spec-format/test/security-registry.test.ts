import { describe, expect, it } from "vitest";
import { parseSpecFiles, rgpdRegistry, SecurityDataSchema, securityContext } from "../src/index.ts";
import { securityFiles } from "./security-helpers.ts";
import { STACK_PATH, STACK_YAML } from "./technical-helpers.ts";

/** TK-117 batch A (case 6, B809): record of processing activities in Markdown, context taken from the technical specification. */
const data = SecurityDataSchema.parse({
  donnees: [
    {
      donnee: "Nom | <script>\\ [lien](x)",
      champs: ["user.nom"],
      categorie: "personnelle",
      acces: ["Gérante"],
    },
    {
      donnee: "E-mail",
      champs: ["user.email"],
      categorie: "contact",
      conservation: "3 ans",
      protection: "Chiffré\nmasqué",
    },
    { donnee: "Jeton", champs: ["user.jeton"], categorie: "secret" },
  ],
});

describe("registre RGPD", () => {
  const registry = rgpdRegistry({
    projectName: "Atelier Lumière",
    projectSlug: "atelier-lumiere",
    data,
    context: { hosting: ["Scaleway · Paris"], subprocessors: [], transfers: undefined },
  });

  it("safe file name and legal review notice", () => {
    expect(registry.filename).toBe("registre-rgpd-atelier-lumiere.md");
    expect(registry.markdown).toContain("à faire relire par un juriste");
    expect(registry.markdown).toContain("# Registre des traitements · Atelier Lumière");
    const hostile = rgpdRegistry({
      projectName: "x",
      projectSlug: '../../Étoile "x"',
      data,
      context: { hosting: [], subprocessors: [], transfers: undefined },
    });
    expect(hostile.filename).toBe("registre-rgpd-etoile-x.md");
  });

  it("personal, contact and sensitive data only, « À décider » without a duration", () => {
    expect(registry.markdown).toContain("| E-mail | user.email | Contact | 3 ans |");
    expect(registry.markdown).toMatch(/\| user\.nom \| Personnelle \| À décider \| Gérante \|/);
    expect(registry.markdown).not.toContain("Jeton");
  });

  it("escapes all text: no injected cell or tag", () => {
    expect(registry.markdown).toContain("Nom \\| &lt;script&gt;\\\\ \\[lien\\](x)");
    expect(registry.markdown).toContain("Chiffré masqué");
    expect(registry.markdown).not.toContain("<script>");
  });

  it("hosting from the technical specification; what is missing is « À préciser », without an invented legal basis", () => {
    expect(registry.markdown).toContain("- Hébergement : Scaleway · Paris");
    expect(registry.markdown).toContain("- Sous-traitants : À préciser");
    expect(registry.markdown).toContain("- Transferts hors de l'Union européenne : À préciser");
    expect(registry.markdown).not.toMatch(/base légale/i);
  });

  it("no personal data: the table says so", () => {
    const empty = rgpdRegistry({
      projectName: "x",
      projectSlug: "x",
      data: undefined,
      context: { hosting: [], subprocessors: [], transfers: undefined },
    });
    expect(empty.markdown).toContain("Aucune donnée personnelle classée.");
  });
});

describe("hosting context", () => {
  it("environments and chosen external services from the specification; transfers from the data file", () => {
    const chosen = STACK_YAML.replace("statut: a_trancher", "statut: choisi\nchoix: Brevo");
    const { spec } = parseSpecFiles(securityFiles({ [STACK_PATH]: chosen }));
    expect(
      securityContext({
        environments: spec.environments[0]?.value,
        stacks: spec.stacks.map((s) => s.value),
        data: spec.securityData[0]?.value,
      }),
    ).toEqual({
      hosting: ["Scaleway · Paris"],
      subprocessors: ["Brevo (Fournisseur SMS)"],
      transfers: "Aucun transfert hors de l'Union européenne.",
    });
  });

  it("nothing invented: a choice still open is not a processor", () => {
    const { spec } = parseSpecFiles(securityFiles());
    const stacks = spec.stacks.map((s) => s.value);
    expect(securityContext({ stacks })).toEqual({
      hosting: [],
      subprocessors: [],
      transfers: undefined,
    });
  });
});
