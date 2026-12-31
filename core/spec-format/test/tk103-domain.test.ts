import { describe, expect, it } from "vitest";
import {
  type BusinessRule,
  checkSpec,
  emitFlowYaml,
  emitRolesYaml,
  emitRuleMarkdown,
  flowProposalSchema,
  isFlowPath,
  kindOf,
  type LegacyFlow,
  parseRuleMarkdown,
  parseSpecFiles,
  roleProposalSchema,
  ruleProposalSchema,
} from "../src/index.ts";
import { codes, withFiles } from "./helpers.ts";

/** TK-103 batch A: enriched rules, roles with restrictions, YAML journeys, rule 4 references, agent payloads. */
const FLOW_PATH = "design/flows/P-inscription.yaml";
const flowYaml = (extra = "") => `id: P-inscription
titre: Inscription
acteur: Visiteur
depart:
  libelle: Ouvrir la page
  ecran: S-register
etapes:
  - libelle: Remplir le formulaire
    ecran: S-register
  - libelle: Voir la confirmation
    ecran: S-register-success
erreurs:
  - etape: 1
    texte: Email déjà utilisé
fonctionnalites: [F-001]
${extra}`;

describe("user flows: paths and kind", () => {
  it("kindOf recognizes design/flows/P-*.yaml; isFlowPath accepts .yaml and .json", () => {
    expect(kindOf(FLOW_PATH)).toBe("flow");
    expect(kindOf("design/flows/P-001.json")).toBeUndefined();
    expect(isFlowPath(FLOW_PATH)).toBe(true);
    expect(isFlowPath("design/flows/P-001.json")).toBe(true);
    expect(isFlowPath("design/flows/_layout.yaml")).toBe(false);
  });
});

describe("user flows: reading, emission, references", () => {
  it("a valid YAML journey is read into spec.flows", () => {
    const { spec, issues } = parseSpecFiles([{ path: FLOW_PATH, content: flowYaml() }]);
    expect(issues).toEqual([]);
    expect(spec.flows[0]?.value).toMatchObject({
      id: "P-inscription",
      acteur: "Visiteur",
      depart: { libelle: "Ouvrir la page", ecran: "S-register" },
    });
    expect((spec.flows[0]?.value as LegacyFlow | undefined)?.etapes).toHaveLength(2);
  });

  it("a journey of the Design spec (format 4, KO-701) is read too, its screens left to the Design module", () => {
    const content =
      "id: P-reserver\ntitle: Réserver\ndescription: De l’accueil à la confirmation.\nposition: 1\nscreens:\n  - S-01\n";
    const { spec, issues } = parseSpecFiles([{ path: "design/flows/P-reserver.yaml", content }]);
    expect(issues).toEqual([]);
    expect(spec.flows[0]?.value).toEqual({
      id: "P-reserver",
      title: "Réserver",
      description: "De l’accueil à la confirmation.",
      position: 1,
      screens: ["S-01"],
    });
    expect(checkSpec(withFiles({ "design/flows/P-reserver.yaml": content })).issues).toEqual(
      checkSpec(withFiles({})).issues,
    );
  });

  it("an invalid journey is dropped with a diagnostic, never an exception", () => {
    const { spec, issues } = parseSpecFiles([
      { path: FLOW_PATH, content: "id: P-inscription\ntitre: x\n" },
    ]);
    expect(spec.flows).toEqual([]);
    expect(codes(issues)).toContain("STRUCT_SCHEMA_VIOLATION");
  });

  it("emitFlowYaml is read back identically and idempotent", () => {
    const flow = parseSpecFiles([{ path: FLOW_PATH, content: flowYaml() }]).spec.flows[0]
      ?.value as LegacyFlow;
    const text = emitFlowYaml(flow);
    const again = parseSpecFiles([{ path: FLOW_PATH, content: text }]).spec.flows[0]?.value;
    expect(again).toEqual(flow);
    expect(emitFlowYaml(again as LegacyFlow)).toBe(text);
  });

  it("reference: a journey citing S-absent or F-999 is refused by rule 4", () => {
    const bad = flowYaml().replace("S-register-success", "S-absent").replace("F-001", "F-999");
    const report = checkSpec(withFiles({ [FLOW_PATH]: bad }));
    expect(codes(report.issues)).toEqual(
      expect.arrayContaining(["R4_UNKNOWN_SCREEN", "R4_UNKNOWN_FEATURE"]),
    );
    expect(report.ok).toBe(false);
  });

  it("a journey with known references produces no error", () => {
    const report = checkSpec(withFiles({ [FLOW_PATH]: flowYaml() }));
    expect(report.issues.filter((i) => i.severity === "error")).toEqual([]);
  });
});

describe("rules: title, states, features", () => {
  const rule: BusinessRule = {
    id: "R-010",
    titre: "Annulation tardive",
    type: "workflow",
    tables: [],
    endpoints: [],
    etats: ["Brouillon", "Validée", "Archivée"],
    fonctionnalites: ["F-001"],
    enonce: "Une réservation suit un cycle.",
    exemples: ["Brouillon puis Validée."],
  };

  it("emitRuleMarkdown is read back identically and idempotent", () => {
    const text = emitRuleMarkdown(rule);
    const parsed = parseRuleMarkdown("domain/rules/R-010-annulation-tardive.md", text);
    expect(parsed).toEqual({ ok: true, value: rule });
    expect(emitRuleMarkdown(rule)).toBe(text);
  });

  it("an old rule (without title, states or features) stays valid", () => {
    const { issues } = parseSpecFiles(withFiles({}));
    expect(issues).toEqual([]);
  });

  it("reference: a rule citing F-999 is refused (R4_UNKNOWN_FEATURE)", () => {
    const path = "domain/rules/R-010-annulation-tardive.md";
    const text = emitRuleMarkdown({ ...rule, fonctionnalites: ["F-999"] });
    const report = checkSpec(withFiles({ [path]: text }));
    expect(codes(report.issues)).toContain("R4_UNKNOWN_FEATURE");
  });

  it("emitRuleMarkdown refuses a statement that opens a section", () => {
    expect(() => emitRuleMarkdown({ ...rule, enonce: "a\n## Exemples\nb" })).toThrow();
  });
});

describe("roles: restrictions, label, business names", () => {
  const roles = `roles:
  - id: RL-gestionnaire
    nom: Gestionnaire
    description: Gère l'agenda.
    permissions: [PM-agenda.lire, PM-agenda.modifier]
    restrictions:
      PM-agenda.modifier: les siennes
permissions:
  - id: PM-agenda.lire
    libelle: Consulter l'agenda
    ressource: agenda
    action: lire
  - id: PM-agenda.modifier
    ressource: agenda
    action: modifier
`;

  it("reads restrictions, libelle and a business resource or action; rule 4 does not check T-/E- without a prefix", () => {
    const files = withFiles({ "domain/roles.yaml": roles });
    const parsed = parseSpecFiles(files);
    expect(parsed.issues).toEqual([]);
    const file = parsed.spec.roles[0]?.value;
    expect(file?.roles[0]?.restrictions).toEqual({ "PM-agenda.modifier": "les siennes" });
    expect(file?.permissions[0]?.libelle).toBe("Consulter l'agenda");
    const own = checkSpec(files).issues.filter(
      (i) => i.path === "domain/roles.yaml" && i.severity === "error",
    );
    expect(own).toEqual([]);
  });

  it("a T-absent resource is still refused", () => {
    const bad = roles.replace("ressource: agenda", "ressource: T-absent");
    const report = checkSpec(withFiles({ "domain/roles.yaml": bad }));
    expect(codes(report.issues)).toContain("R4_UNKNOWN_TABLE");
  });

  it("a role citing an undefined permission is refused", () => {
    const bad = roles.replace("PM-agenda.modifier]", "PM-agenda.modifier, PM-absente.lire]");
    const report = checkSpec(withFiles({ "domain/roles.yaml": bad }));
    expect(codes(report.issues)).toContain("R4_UNKNOWN_PERMISSION");
  });

  it("emitRolesYaml is read back identically and idempotent, without overwriting existing fields", () => {
    const file = parseSpecFiles([{ path: "domain/roles.yaml", content: roles }]).spec.roles[0]
      ?.value;
    if (!file) throw new Error("fixture");
    const text = emitRolesYaml(file);
    const again = parseSpecFiles([{ path: "domain/roles.yaml", content: text }]).spec.roles[0]
      ?.value;
    expect(again).toEqual(file);
    expect(emitRolesYaml(again ?? file)).toBe(text);
  });
});

describe("enriched agent payloads, every addition optional", () => {
  it("accepts the minimal payloads of before", () => {
    expect(ruleProposalSchema.safeParse({ title: "T", statement: "E" }).success).toBe(true);
    expect(roleProposalSchema.safeParse({ name: "N", description: "" }).success).toBe(true);
    expect(flowProposalSchema.safeParse({ title: "T", steps: ["a"] }).success).toBe(true);
  });

  it("accepts the enriched fields and refuses wrong values", () => {
    expect(
      ruleProposalSchema.safeParse({
        title: "T",
        statement: "E",
        type: "workflow",
        example: "Ex",
        states: ["A", "B"],
        features: ["F-001"],
      }).success,
    ).toBe(true);
    expect(ruleProposalSchema.safeParse({ title: "T", statement: "E", type: "x" }).success).toBe(
      false,
    );
    expect(
      roleProposalSchema.safeParse({
        name: "N",
        description: "D",
        permissions: [{ id: "PM-agenda.lire", restriction: "les siennes" }],
      }).success,
    ).toBe(true);
    expect(
      roleProposalSchema.safeParse({ name: "N", description: "D", permissions: [{ id: "agenda" }] })
        .success,
    ).toBe(false);
    expect(
      flowProposalSchema.safeParse({
        title: "T",
        steps: ["a"],
        actor: "Visiteur",
        start: "Ouvrir",
        errors: [{ step: 1, text: "Échec" }],
        features: ["F-001"],
      }).success,
    ).toBe(true);
  });

  it("refuses a URL in an enriched text (plain text)", () => {
    expect(
      ruleProposalSchema.safeParse({ title: "T", statement: "E", example: "voir https://x.org" })
        .success,
    ).toBe(false);
  });
});
