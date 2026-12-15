import { describe, expect, it } from "vitest";
import {
  AsvsFileSchema,
  findSecretPaths,
  PATTERNS,
  RightsFileSchema,
  SECURITY_DOSSIER_SECTIONS,
  SecurityDataSchema,
  SecuritySummarySchema,
  SUMMARY_SECTIONS,
  ThreatSchema,
} from "../src/index.ts";

/** TK-117 batch A (case 1): closed formats of the `security/` files, one-line texts, bounds. */
const THREAT = {
  id: "SEC-T01",
  titre: "Lien intercepté",
  surfaces: ["F-001"],
  categorie: "usurpation",
  gravite: "elevee",
  risque: "Deux\nlignes permises.",
  verification: { mode: "revue_humaine" },
};
const ENTRY = { donnee: "E-mail", champs: ["user.email"], categorie: "contact" };
const SUMMARY = Object.fromEntries(SUMMARY_SECTIONS.map(({ key }) => [key, "Une phrase simple."]));

type Schema = { safeParse(value: unknown): { success: boolean } };
const accepts = (schema: Schema, value: unknown) => schema.safeParse(value).success;
const refusesAll = (schema: Schema, base: object, patches: readonly object[]) => {
  for (const patch of patches) {
    expect(accepts(schema, { ...base, ...patch }), JSON.stringify(patch)).toBe(false);
  }
};

describe("menace", () => {
  it("valid at the minimum: mitigations and links empty by default, « api » surface allowed", () => {
    const parsed = ThreatSchema.parse({ ...THREAT, surfaces: ["api"] });
    expect(parsed.parades).toEqual([]);
    expect(parsed.liens).toEqual([]);
  });

  it("closed identifier, vocabularies, surfaces and object", () => {
    refusesAll(ThreatSchema, THREAT, [
      { id: "SEC-T1" },
      { id: "SEC-01" },
      { surfaces: [] },
      { surfaces: ["API"] },
      { surfaces: ["../x"] },
      { categorie: "autre" },
      { gravite: "critique" },
      { verification: { mode: "manuel" } },
      { inconnu: 1 },
      { liens: ["../../etc/passwd"] },
      { scenario: { quand: "x" } },
    ]);
  });

  it("one line per field except `risque`; bounded texts", () => {
    refusesAll(ThreatSchema, THREAT, [
      { titre: "a\nb" },
      { parades: ["a\nb"] },
      { scenario: { quand: "a\n    Alors rien", alors: "b" } },
      { verification: { mode: "scenario", detail: "a\rb" } },
      { titre: "x".repeat(201) },
      { risque: "x".repeat(2001) },
      { risque: "a\u0000b" },
      { titre: "a\u2028b" },
    ]);
  });

  it("links: operation, table, field, role, requirement, choice, environment, screen, rule", () => {
    const liens = [
      "reservation.cancel",
      "T-user",
      "user.email",
      "RL-admin",
      "NFR-001",
      "ST-sms",
      "ENV-recette",
      "S-register",
      "R-003",
    ];
    expect(accepts(ThreatSchema, { ...THREAT, liens })).toBe(true);
    expect(PATTERNS.threat.test("SEC-T100")).toBe(true);
  });
});

describe("sensitive data", () => {
  it("empty file accepted; `protection` on several lines", () => {
    expect(SecurityDataSchema.parse({}).donnees).toEqual([]);
    const donnees = [{ ...ENTRY, protection: "a\nb", conservation: "1 an" }];
    expect(accepts(SecurityDataSchema, { donnees })).toBe(true);
  });

  it("explicit fields `<table>.<champ>`, at least one, a single entry per field", () => {
    const base = { donnees: [ENTRY] };
    refusesAll(SecurityDataSchema, base, [
      { donnees: [{ ...ENTRY, champs: [] }] },
      { donnees: [{ ...ENTRY, champs: ["user"] }] },
      { donnees: [{ ...ENTRY, champs: ["T-user.email"] }] },
      { donnees: [{ ...ENTRY, champs: ["user.email", "user.email"] }] },
      { donnees: [ENTRY, { ...ENTRY, donnee: "Autre" }] },
      { donnees: [{ ...ENTRY, categorie: "sante" }] },
      { donnees: [{ ...ENTRY, conservation: "a\nb" }] },
      { donnees: [{ ...ENTRY, duree: "1 an" }] },
    ]);
  });
});

describe("rights and ASVS", () => {
  const CELL = { role: "RL-admin", acces: "restreint", restriction: "les siens" };
  const ROW = { action: "PM-compte.creer", libelle: "Créer", cases: [CELL] };

  it("closed matrix: access oui, non or restreint", () => {
    expect(RightsFileSchema.parse({}).matrice).toEqual([]);
    expect(accepts(RightsFileSchema, { matrice: [ROW] })).toBe(true);
    refusesAll(RightsFileSchema, {}, [
      { matrice: [{ ...ROW, cases: [{ ...CELL, acces: "peut-etre" }] }] },
      { restrictions: [{ role: "RL-admin", restriction: "x" }] },
      { propriete: ["a\nb"] },
      { octrois: [] },
    ]);
  });

  it("ASVS: optional level 1 to 3, nine chapters, unique identifiers", () => {
    const requirement = { id: "V2.1.1", chapitre: "validation", titre: "t", niveau: 1 };
    expect(accepts(AsvsFileSchema, { exigences: [requirement] })).toBe(true);
    expect(AsvsFileSchema.parse({}).niveau).toBeUndefined();
    refusesAll(AsvsFileSchema, {}, [
      { niveau: 4 },
      { niveau: 0 },
      { exigences: [{ ...requirement, chapitre: "autre" }] },
      { exigences: [requirement, requirement] },
      { exigences: [{ ...requirement, id: "../x" }] },
      { secrets_et_dependances: [{ libelle: "x" }] },
    ]);
  });
});

describe("client summary and file", () => {
  it("seven fixed sections, all required", () => {
    expect(SUMMARY_SECTIONS.map((s) => s.title)).toEqual([
      "Où sont les données",
      "Ce qui est protégé",
      "Qui voit quoi",
      "Comment on se connecte",
      "Combien de temps on garde",
      "Ce qui est vérifié à chaque modification",
      "En cas d'incident",
    ]);
    expect(accepts(SecuritySummarySchema, SUMMARY)).toBe(true);
    refusesAll(SecuritySummarySchema, SUMMARY, [
      { donnees: "" },
      { donnees: undefined },
      { annexe: "x" },
      { acces: "Voir F-001" },
      { acces: "## Titre injecté" },
    ]);
  });

  it("security file: seven sections and one proposed", () => {
    expect(SECURITY_DOSSIER_SECTIONS.map((s) => [s.title, s.proposed ?? false])).toEqual([
      ["Objet et périmètre", false],
      ["Données personnelles et RGPD", false],
      ["Authentification et sessions", false],
      ["Contrôle d'accès", false],
      ["Menaces et parades", false],
      ["Secrets et dépendances", false],
      ["Réponse à un incident", false],
      ["Sauvegardes et restauration", true],
    ]);
  });
});

describe("secrets (B724): refused in every Security content", () => {
  it("the common detector finds the value in a threat, a data entry, the rights, the ASVS, the summary", () => {
    // Value made at run time: nothing that looks like a secret in the repository.
    const secret = ["sk", "live", "a".repeat(24)].join("_");
    const contents = [
      { ...THREAT, parades: [secret] },
      { donnees: [{ ...ENTRY, protection: secret }] },
      { propriete: [secret] },
      { secrets_et_dependances: [{ libelle: "Clé", valeur: secret }] },
      { ...SUMMARY, donnees: secret },
    ];
    for (const content of contents) {
      const found = findSecretPaths(content);
      expect(found.length, JSON.stringify(Object.keys(content))).toBe(1);
      expect(found[0]).not.toContain(secret);
    }
  });
});
