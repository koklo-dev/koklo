import { describe, expect, it } from "vitest";
import {
  criteriaProposalSchema,
  FeatureSchema,
  featureProposalSchema,
  flowProposalSchema,
  isSafeText,
  PROPOSAL_SCHEMAS,
  roleProposalSchema,
  ruleProposalSchema,
  safeText,
} from "../src/index.ts";

/** TK-99a: Zod schemas per proposal type (model output = hostile data) and plain text policy. */
const CRITERION = {
  title: "Affichage de la liste",
  steps: [
    { type: "etant_donne", text: "un visiteur connecté" },
    { type: "quand", text: "il ouvre la liste" },
    { type: "alors", text: "il voit les éléments" },
  ],
};
const FEATURE = {
  title: "Export CSV",
  priority: "should",
  description: "Exporter.",
  criteria: [CRITERION],
};

describe("plain text policy (moved from the API)", () => {
  it("refuses link, tag, image, markdown link, control and direction", () => {
    for (const bad of [
      "voir https://exemple.fr",
      "<a href=x>",
      "![x](y)",
      "[x](http://y)",
      "a‮b",
      "a\u0007b",
    ]) {
      expect(isSafeText(bad, true), bad).toBe(false);
    }
    expect(isSafeText("a < b et « citation »", false)).toBe(true);
    expect(isSafeText("deux\nlignes", false)).toBe(false);
    expect(isSafeText("deux\nlignes", true)).toBe(true);
    expect(safeText({ min: 1, max: 5 }).safeParse("ok").success).toBe(true);
  });
});

describe("proposal schemas per type", () => {
  it("exposes one schema per type, in the order of the vocabulary", () => {
    expect(Object.keys(PROPOSAL_SCHEMAS)).toEqual([
      "feature",
      "criteria",
      "rule",
      "role",
      "flow",
      "table",
      "relations",
      "fixtures",
      "component",
      "archflow",
      "adr",
      "doc_section",
      "stack",
      "op",
      "nfr",
      "env",
      "threat",
      "sensitive",
      "right",
      "asvs",
      "summary",
    ]);
  });

  it("feature: accepts a valid proposal and refuses unknown field, link, tag, misordered criteria", () => {
    expect(featureProposalSchema.safeParse(FEATURE).success).toBe(true);
    expect(featureProposalSchema.safeParse({ ...FEATURE, extra: 1 }).success).toBe(false);
    expect(
      featureProposalSchema.safeParse({ ...FEATURE, title: "Voir https://x.fr" }).success,
    ).toBe(false);
    expect(
      featureProposalSchema.safeParse({ ...FEATURE, description: "<b>gras</b>" }).success,
    ).toBe(false);
    const misordered = {
      ...CRITERION,
      steps: [CRITERION.steps[2], CRITERION.steps[0], CRITERION.steps[1]],
    };
    expect(featureProposalSchema.safeParse({ ...FEATURE, criteria: [misordered] }).success).toBe(
      false,
    );
    expect(featureProposalSchema.safeParse({ ...FEATURE, criteria: [] }).success).toBe(false);
  });

  it("feature: parity with the specification's FeatureSchema (the proposal becomes a valid feature)", () => {
    const parsed = featureProposalSchema.parse(FEATURE);
    const asFeature = {
      id: "F-001",
      titre: parsed.title,
      statut: "brouillon",
      priorite: parsed.priority,
      description: parsed.description,
      criteres: parsed.criteria.map((c, i) => ({
        id: `AC-${i + 1}`,
        titre: c.title,
        etapes: c.steps.map((s) => ({ type: s.type, texte: s.text })),
      })),
    };
    expect(FeatureSchema.safeParse(asFeature).success).toBe(true);
  });

  it("criteria: an F-nnn feature identifier and valid criteria", () => {
    expect(
      criteriaProposalSchema.safeParse({ specId: "F-012", criteria: [CRITERION] }).success,
    ).toBe(true);
    expect(criteriaProposalSchema.safeParse({ specId: "x", criteria: [CRITERION] }).success).toBe(
      false,
    );
    expect(criteriaProposalSchema.safeParse({ specId: "F-012", criteria: [] }).success).toBe(false);
  });

  it("rule, role, flow: ready (bounded plain text), unknown fields refused", () => {
    expect(
      ruleProposalSchema.safeParse({ title: "Annulation", statement: "Sous 24 h." }).success,
    ).toBe(true);
    expect(ruleProposalSchema.safeParse({ title: "A", statement: "[x](http://y)" }).success).toBe(
      false,
    );
    expect(
      roleProposalSchema.safeParse({ name: "Gestionnaire", description: "Gère." }).success,
    ).toBe(true);
    expect(roleProposalSchema.safeParse({ name: "G", description: "d", x: 1 }).success).toBe(false);
    expect(
      flowProposalSchema.safeParse({ title: "Réserver", steps: ["Choisir", "Payer"] }).success,
    ).toBe(true);
    expect(flowProposalSchema.safeParse({ title: "Réserver", steps: [] }).success).toBe(false);
  });
});
