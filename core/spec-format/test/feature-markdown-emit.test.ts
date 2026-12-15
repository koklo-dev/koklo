import { describe, expect, it } from "vitest";
import {
  checkSpec,
  EmitFeatureError,
  emitFeatureMarkdown,
  type Feature,
  parseFeatureMarkdown,
} from "../src/index.ts";
import { deepFreeze, validFile, withFiles } from "./helpers.ts";

/**
 * TK-44a: canonical Markdown emitter of a feature (TK-40 Q1, "out of ticket" until now).
 * Contract: `emitFeatureMarkdown(feature: Feature): string`, pure function; throws
 * `EmitFeatureError` (property `path`: JSON pointer of the refused value, like
 * `CanonicalizeError`) when the feature is invalid or cannot be serialized without
 * ambiguity. Format: the one of appendix A §4.2 (fixture F-001 reproduced byte for byte).
 */
const PATH = "features/F-001-inscription.md";
const fixture = validFile(PATH);

function parsed(path: string, content: string): Feature {
  const result = parseFeatureMarkdown(path, content);
  if (!result.ok) throw new Error(`parse en échec : ${JSON.stringify(result.issues)}`);
  return result.value;
}

const base = (overrides: Partial<Feature> = {}): Feature => ({
  id: "F-010",
  titre: "Exemple",
  statut: "brouillon",
  priorite: "should",
  tables: [],
  endpoints: [],
  ecrans: [],
  roles: [],
  regles: [],
  nfr: [],
  description: "",
  criteres: [],
  ...overrides,
});

const criterion = (id: string, titre: string, texte = "x") => ({
  id,
  titre,
  etapes: [{ type: "quand" as const, texte }],
});

function failure(feature: Feature): EmitFeatureError {
  try {
    emitFeatureMarkdown(feature);
  } catch (error) {
    expect(error).toBeInstanceOf(EmitFeatureError);
    return error as EmitFeatureError;
  }
  throw new Error("l'émission aurait dû être refusée");
}

describe("TK-44a format canonique", () => {
  it("emits the F-001 fixture of appendix A again byte for byte", () => {
    expect(emitFeatureMarkdown(parsed(PATH, fixture))).toBe(fixture);
  });

  it("minimal feature: empty inline lists, sections present, a single final \\n", () => {
    expect(emitFeatureMarkdown(base())).toBe(
      [
        "---",
        "id: F-010",
        "titre: Exemple",
        "statut: brouillon",
        "priorite: should",
        "tables: []",
        "endpoints: []",
        "ecrans: []",
        "roles: []",
        "regles: []",
        "nfr: []",
        "---",
        "",
        "## Description",
        "",
        "## Critères d'acceptation",
        "",
      ].join("\n"),
    );
  });

  it("front matter keys in the fixed order id, titre, statut, priorite, tables, endpoints, ecrans, roles, regles, nfr", () => {
    const text = emitFeatureMarkdown(base({ tables: ["T-b", "T-a"] }));
    const keys = text
      .split("\n")
      .slice(1, text.split("\n").indexOf("---", 1))
      .map((line) => line.split(":")[0]);
    expect(keys).toEqual([
      "id",
      "titre",
      "statut",
      "priorite",
      "tables",
      "endpoints",
      "ecrans",
      "roles",
      "regles",
      "nfr",
    ]);
  });

  it("does not sort the link lists or the criteria: the submitted order is kept", () => {
    const feature = base({
      tables: ["T-b", "T-a"],
      criteres: [criterion("AC-3", "Troisième"), criterion("AC-1", "Premier")],
    });
    const text = emitFeatureMarkdown(feature);
    expect(text).toContain("tables: [T-b, T-a]");
    expect(text.indexOf("### AC-3")).toBeLessThan(text.indexOf("### AC-1"));
  });

  it("the order of the input object's properties does not change the output", () => {
    const feature = parsed(PATH, fixture);
    const shuffled = Object.fromEntries(Object.entries(feature).reverse()) as Feature;
    expect(emitFeatureMarkdown(shuffled)).toBe(emitFeatureMarkdown(feature));
  });

  it("end of file: a single \\n, no \\r, no BOM, no trailing space", () => {
    const text = emitFeatureMarkdown(parsed(PATH, fixture));
    expect(text.endsWith("\n")).toBe(true);
    expect(text.endsWith("\n\n")).toBe(false);
    expect(text).not.toContain("\r");
    expect(text.charCodeAt(0)).not.toBe(0xfeff);
    expect(text).not.toMatch(/[ \t]+$/m);
  });

  it("keeps the AC-n identifiers, gaps included, and the 4 step types", () => {
    const feature = base({
      criteres: [
        {
          id: "AC-2",
          titre: "Avec trous",
          etapes: [
            { type: "etant_donne", texte: "un contexte" },
            { type: "quand", texte: "une action" },
            { type: "alors", texte: "un résultat" },
            { type: "et", texte: "un autre résultat" },
          ],
        },
        criterion("AC-7", "Sauté"),
      ],
    });
    const text = emitFeatureMarkdown(feature);
    expect(text).toContain("### AC-2 — Avec trous");
    expect(text).toContain("### AC-7 — Sauté");
    expect(text).toContain(
      "- **Étant donné** un contexte\n- **Quand** une action\n- **Alors** un résultat\n- **Et** un autre résultat\n",
    );
  });

  it("does not modify the (frozen) input and returns the same string on each call", () => {
    const feature = deepFreeze(parsed(PATH, fixture));
    const snapshot = JSON.stringify(feature);
    expect(emitFeatureMarkdown(feature)).toBe(emitFeatureMarkdown(feature));
    expect(JSON.stringify(feature)).toBe(snapshot);
  });
});

const SAMPLES: Record<string, Feature> = {
  "fixture F-001": parsed(PATH, fixture),
  minimale: base(),
  "description multi-paragraphes avec liste et sous-titre": base({
    description: "Premier paragraphe.\n\n### Sous-titre\n- puce un\n- puce deux\n\nDernier : fin.",
  }),
  "critère sans étape": base({ criteres: [{ id: "AC-1", titre: "Sans étape", etapes: [] }] }),
  "tous les liens": base({
    statut: "specifiee",
    tables: ["T-user", "T-order-line"],
    endpoints: ["E-auth-register"],
    ecrans: ["S-register"],
    roles: ["RL-visiteur"],
    regles: ["R-003"],
    nfr: ["NFR-001"],
  }),
  "texte accentué et guillemets": base({
    titre: "Créer un compte « rapide » 🎉",
    criteres: [
      criterion(
        "AC-1",
        "Mot de passe d'au moins 12 caractères",
        "le bouton « Créer » reste inactif",
      ),
    ],
  }),
};

describe("TK-44a round trip parse -> emit -> parse", () => {
  for (const [name, feature] of Object.entries(SAMPLES)) {
    it(`${name}: parse(emit(f)) returns f`, () => {
      expect(parsed(PATH, emitFeatureMarkdown(feature))).toEqual(feature);
    });

    it(`${name}: emit(parse(emit(f))) == emit(f) byte for byte (idempotent)`, () => {
      const once = emitFeatureMarkdown(feature);
      const twice = emitFeatureMarkdown(parsed(PATH, once));
      expect(twice).toBe(once);
    });
  }

  it("the fixture parse -> emit -> parse is identical to the parsed fixture", () => {
    const first = parsed(PATH, fixture);
    expect(parsed(PATH, emitFeatureMarkdown(first))).toEqual(first);
  });

  it("an emitted feature fits into the valid spec without a new validation error", () => {
    const feature = parsed(PATH, fixture);
    const extended: Feature = {
      ...feature,
      statut: "specifiee",
      // TK-53a: from `specifiee` on, a criterion must have Given, When, Then (R5_CRITERION_INCOMPLETE).
      criteres: [
        ...feature.criteres,
        {
          id: "AC-4",
          titre: "Nouveau critère",
          etapes: [
            { type: "etant_donne" as const, texte: "x" },
            { type: "quand" as const, texte: "x" },
            { type: "alors" as const, texte: "x" },
          ],
        },
      ],
    };
    const report = checkSpec(withFiles({ [PATH]: emitFeatureMarkdown(extended) }));
    expect(report.counts.error).toBe(0);
    expect(report.issues.filter((i) => i.severity === "error")).toEqual([]);
  });
});

describe("TK-44a free text: no dangerous escaping", () => {
  const TITLES = [
    "Connexion: avec deux-points",
    "Titre # pas un commentaire",
    "\"entre guillemets\" et 'apostrophes'",
    "- commence par un tiret",
    "---",
    "&ancre",
    "*alias",
    "!!str étiquette",
    "|bloc",
    ">replié",
    "{a: b}",
    "[x, y]",
    "null",
    "true",
    "123",
    "~",
    "titre avec \\ antislash",
    "@réservé",
    "`backtick`",
    "%directive",
    " espaces autour ",
  ];

  for (const titre of TITLES) {
    it(`title ${JSON.stringify(titre)}: exact round trip, no key added to the front matter`, () => {
      const feature = base({ titre });
      const text = emitFeatureMarkdown(feature);
      expect(parsed(PATH, text)).toEqual(feature);
      expect(emitFeatureMarkdown(parsed(PATH, text))).toBe(text);
      const frontMatter = text.split("\n").slice(1, text.split("\n").indexOf("---", 1));
      expect(frontMatter).toHaveLength(10);
    });
  }

  it("title on several lines (front matter injection): EmitFeatureError on /titre", () => {
    const error = failure(base({ titre: "Gentil\n---\nstatut: adoptee\npriorite: must" }));
    expect(error.path).toBe("/titre");
    expect(error.message).toContain("/titre");
  });

  it("title with a carriage return or a NUL character: refused", () => {
    expect(failure(base({ titre: "a\rb" })).path).toBe("/titre");
    expect(failure(base({ titre: "a\u0000b" })).path).toBe("/titre");
  });

  it("criterion title on several lines: refused on /criteres/1/titre", () => {
    const error = failure(
      base({ criteres: [criterion("AC-1", "ok"), criterion("AC-2", "a\n## Description")] }),
    );
    expect(error.path).toBe("/criteres/1/titre");
  });

  it("step text on several lines: refused on /criteres/0/etapes/1/texte", () => {
    const error = failure(
      base({
        criteres: [
          {
            id: "AC-1",
            titre: "t",
            etapes: [
              { type: "quand", texte: "ok" },
              { type: "alors", texte: "a\n### AC-9 — injecté" },
            ],
          },
        ],
      }),
    );
    expect(error.path).toBe("/criteres/0/etapes/1/texte");
  });

  it("criterion title and steps that look like structural Markdown stay text", () => {
    const feature = base({
      criteres: [
        {
          id: "AC-1",
          titre: "## Pirate — et un tiret long",
          etapes: [
            { type: "alors", texte: "## Critères d'acceptation" },
            { type: "et", texte: "**Quand** imbriqué" },
            { type: "et", texte: "---" },
          ],
        },
      ],
    });
    const result = parsed(PATH, emitFeatureMarkdown(feature));
    expect(result).toEqual(feature);
  });

  it.each([
    ["un titre de section", "avant\n## Critères d'acceptation\n### AC-9 — fantôme"],
    ["une autre section de niveau 2", "avant\n## Autre section\naprès"],
    ["une ligne ---", "avant\n---\nstatut: adoptee"],
  ])("description containing %s: refused on /description", (_label, description) => {
    expect(failure(base({ description })).path).toBe("/description");
  });

  it("description refused: no partial file (the exception is thrown, nothing is returned)", () => {
    expect(() => emitFeatureMarkdown(base({ description: "x\n## Y" }))).toThrow(EmitFeatureError);
  });
});

describe("TK-44a typed errors", () => {
  it("EmitFeatureError is a named Error, with a JSON pointer", () => {
    const error = failure(base({ id: "X-1" }));
    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe("EmitFeatureError");
    expect(error.path).toBe("/id");
  });

  it.each([
    ["identifiant de feature invalide", base({ id: "F-1" }), "/id"],
    ["statut hors énumération", base({ statut: "fini" as Feature["statut"] }), "/statut"],
    ["priorité hors énumération", base({ priorite: "urgent" as Feature["priorite"] }), "/priorite"],
    ["titre vide", base({ titre: "" }), "/titre"],
    ["lien de table invalide", base({ tables: ["user"] }), "/tables/0"],
    [
      "identifiant de critère invalide",
      base({ criteres: [criterion("AC-x", "t")] }),
      "/criteres/0/id",
    ],
    [
      "identifiants de critères dupliqués",
      base({ criteres: [criterion("AC-1", "a"), criterion("AC-1", "b")] }),
      "/criteres/1/id",
    ],
    ["titre de critère vide", base({ criteres: [criterion("AC-1", "")] }), "/criteres/0/titre"],
    [
      "texte d'étape vide",
      base({ criteres: [{ id: "AC-1", titre: "t", etapes: [{ type: "quand", texte: "" }] }] }),
      "/criteres/0/etapes/0/texte",
    ],
  ])("%s: EmitFeatureError on %s", (_label, feature, path) => {
    expect(failure(feature).path).toBe(path);
  });

  it("a value that is not an object is refused at the root", () => {
    expect(() => emitFeatureMarkdown(null as unknown as Feature)).toThrow(EmitFeatureError);
  });
});

describe("TK-102 optional zone (plain text of 1 to 80 characters)", () => {
  it("emits `zone` after `priorite` when it is set, and reads it back without loss", () => {
    const feature = base({ zone: "Authentification" });
    const text = emitFeatureMarkdown(feature);
    expect(text).toContain("priorite: should\nzone: Authentification\ntables: []");
    expect(parsed("features/F-010-exemple.md", text)).toEqual(feature);
    expect(emitFeatureMarkdown(parsed("features/F-010-exemple.md", text))).toBe(text);
  });

  it("emits no `zone` line without a zone: existing files stay identical", () => {
    expect(emitFeatureMarkdown(base())).not.toContain("zone");
    expect(emitFeatureMarkdown(parsed(PATH, fixture))).toBe(fixture);
  });

  it("a zone with special characters survives the parse / emit round", () => {
    const feature = base({ zone: "Accès : « rôles » # 2" });
    const text = emitFeatureMarkdown(feature);
    expect(parsed("features/F-010-exemple.md", text).zone).toBe("Accès : « rôles » # 2");
  });

  it("refuses an empty zone, one of 81 characters or one on several lines", () => {
    expect(failure(base({ zone: "" })).path).toBe("/zone");
    expect(failure(base({ zone: "x".repeat(81) })).path).toBe("/zone");
    expect(failure(base({ zone: "Haut\nBas" })).path).toBe("/zone");
  });

  it("accepts 80 characters on parse and refuses 81 (STRUCT)", () => {
    const front = (zone: string) =>
      `---\nid: F-010\ntitre: T\nstatut: brouillon\npriorite: should\nzone: ${zone}\ntables: []\nendpoints: []\necrans: []\nroles: []\nregles: []\nnfr: []\n---\n\n## Description\n\n## Critères d'acceptation\n`;
    expect(parseFeatureMarkdown("features/F-010-t.md", front("x".repeat(80))).ok).toBe(true);
    expect(parseFeatureMarkdown("features/F-010-t.md", front("x".repeat(81))).ok).toBe(false);
  });
});
