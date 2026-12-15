import { describe, expect, it } from "vitest";
import {
  abuseCases,
  RightsFileSchema,
  type RolesFile,
  RolesFileSchema,
  rightsFileOf,
  rightsMatrix,
} from "../src/index.ts";

/** TK-117 batch A (case 2, B794): rights matrix, merge of restrictions, abuse cells. */
const roles: RolesFile = RolesFileSchema.parse({
  roles: [
    {
      id: "RL-cliente",
      nom: "Cliente",
      permissions: ["PM-rdv.lire", "PM-rdv.annuler"],
      restrictions: { "PM-rdv.lire": "Les siens" },
    },
    { id: "RL-gerante", nom: "Gérante", permissions: ["PM-rdv.lire", "PM-rdv.exporter"] },
  ],
  permissions: [
    { id: "PM-rdv.lire", libelle: "Voir des rendez-vous", action: "lire", ressource: "rdv" },
    { id: "PM-rdv.annuler", libelle: "Annuler", action: "modifier", ressource: "rdv" },
    { id: "PM-rdv.exporter", action: "executer", ressource: "rdv" },
  ],
});
const restrictions = [
  { role: "RL-cliente", permission: "PM-rdv.lire", restriction: "À venir seulement" },
  { role: "RL-gerante", permission: "PM-rdv.exporter", restriction: "Avec second facteur" },
  /** Never a grant: the client does not have the permission, the restriction does not give it. */
  { role: "RL-cliente", permission: "PM-rdv.exporter", restriction: "Les siens" },
];

describe("rights matrix", () => {
  const matrix = rightsMatrix(roles, restrictions);

  it("actions = permissions, columns = roles, in the order of the Features deliverable", () => {
    expect(matrix.map((row) => row.action)).toEqual([
      "PM-rdv.lire",
      "PM-rdv.annuler",
      "PM-rdv.exporter",
    ]);
    expect(matrix[0]?.cases.map((c) => c.role)).toEqual(["RL-cliente", "RL-gerante"]);
  });

  it("absent = non; restrictions of the role and of Security merged; otherwise oui", () => {
    expect(matrix.map((row) => row.cases.map((c) => [c.acces, c.restriction]))).toEqual([
      [
        ["restreint", "Les siens · À venir seulement"],
        ["oui", undefined],
      ],
      [
        ["oui", undefined],
        ["non", undefined],
      ],
      [
        ["non", undefined],
        ["restreint", "Avec second facteur"],
      ],
    ]);
  });

  it("label of the permission, otherwise action and resource; identical texts not repeated", () => {
    expect(matrix[2]?.libelle).toBe("executer rdv");
    const twice = rightsMatrix(roles, [restrictions[0] as never, restrictions[0] as never]);
    expect(twice[0]?.cases[0]?.restriction).toBe("Les siens · À venir seulement");
  });

  it("blank label or restriction: file still valid, cell still restricted", () => {
    const blank = RolesFileSchema.parse({
      roles: [
        {
          id: "RL-a",
          nom: "A",
          permissions: ["PM-x.lire"],
          restrictions: { "PM-x.lire": " " },
        },
      ],
      permissions: [{ id: "PM-x.lire", libelle: " ", action: "lire", ressource: "x" }],
    });
    const file = rightsFileOf(blank);
    expect(file.matrice[0]).toEqual({
      action: "PM-x.lire",
      libelle: "lire x",
      cases: [{ role: "RL-a", acces: "restreint" }],
    });
    expect(RightsFileSchema.safeParse(file).success).toBe(true);
  });

  it("one abuse case per non or restricted cell", () => {
    expect(abuseCases(matrix).map((c) => `${c.role} ${c.action} ${c.acces}`)).toEqual([
      "RL-cliente PM-rdv.lire restreint",
      "RL-cliente PM-rdv.exporter non",
      "RL-gerante PM-rdv.annuler non",
      "RL-gerante PM-rdv.exporter restreint",
    ]);
  });
});

describe("generated rights file", () => {
  it("regenerates the matrix and keeps restrictions and ownership", () => {
    const previous = RightsFileSchema.parse({
      matrice: [],
      restrictions,
      propriete: ["Chacun ne voit que ses données."],
    });
    const file = rightsFileOf(roles, previous);
    expect(file.restrictions).toEqual(restrictions);
    expect(file.propriete).toEqual(["Chacun ne voit que ses données."]);
    expect(file.matrice).toEqual(rightsMatrix(roles, restrictions));
    expect(RightsFileSchema.safeParse(file).success).toBe(true);
  });

  it("without a previous file: no hard-coded restriction or rule", () => {
    const file = rightsFileOf(roles);
    expect(file.restrictions).toEqual([]);
    expect(file.propriete).toEqual([]);
  });

  it("joined restrictions bounded to the size the file accepts", () => {
    const many = Array.from({ length: 12 }, (_, i) => ({
      role: "RL-gerante",
      permission: "PM-rdv.lire",
      restriction: `${i} ${"x".repeat(290)}`,
    }));
    expect(
      RightsFileSchema.safeParse(
        rightsFileOf(roles, { ...rightsFileOf(roles), restrictions: many }),
      ).success,
    ).toBe(true);
  });
});
