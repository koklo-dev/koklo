import { describe, expect, it } from "vitest";
import {
  addressOf,
  ruleTrialOf,
  scenarioIdOf,
  scenariosOf,
  testEnvironmentOf,
  trialKey,
  trialNumberOf,
  trialSources,
  trialsOf,
} from "../src/domain/proposal.ts";
import { SIGNED } from "./fake.ts";

const groups = SIGNED.groups;

describe("the campaign's proposal (KO-1002)", () => {
  it("gives one scenario per criterion, TS-016-1 onwards, in the groups' order, the same every time", () => {
    const scenarios = scenariosOf(groups);
    expect(scenarios.map((scenario) => scenario.scenarioId)).toEqual([
      "TS-001-1",
      "TS-001-2",
      "TS-016-1",
      "TS-016-2",
      "TS-016-3",
      "TS-017-1",
      "TS-020-1",
    ]);
    expect(scenarios[2]).toEqual({
      scenarioId: "TS-016-1",
      featureId: "F-016",
      criterion: 1,
      text: "Payer 10 €",
      group: "acompte",
    });
    expect(scenariosOf(groups)).toEqual(scenarios);
    expect(scenarioIdOf("f-1204", 3)).toBe("TS-1204-3");
  });

  it("numbers the trials E-01 and reads their keys back", () => {
    expect(trialKey(7)).toBe("E-07");
    expect(trialKey(112)).toBe("E-112");
    expect(trialNumberOf("E-07")).toBe(7);
    expect(trialNumberOf(" e7 ")).toBe(7);
    expect(trialNumberOf("TK-7")).toBeNull();
  });

  it("makes one trial per group by the rules, from its first feature with criteria", () => {
    expect(trialsOf(groups, null)).toEqual({
      worded: false,
      trials: [
        expect.objectContaining({
          group: "prestations",
          features: ["F-001"],
          title: "Voir les prestations",
        }),
        expect.objectContaining({
          group: "acompte",
          features: ["F-016"],
          expected: ["Payer 10 €", "Reçu envoyé", "Refus de carte"],
          steps: [],
          minutes: 3,
          namedBy: "rules",
        }),
        expect.objectContaining({ group: "rappels", features: ["F-020"] }),
      ],
    });
    expect(ruleTrialOf({ id: "vide", title: "Vide", description: "", features: [] })).toBeNull();
    const noCriteria = {
      id: "g",
      title: "G",
      description: "",
      features: [{ id: "F-030", title: "Sans critère", summary: "", criteria: [] }],
    };
    expect(ruleTrialOf(noCriteria)).toMatchObject({ features: ["F-030"], expected: [] });
  });

  it("keeps at most two of Koklo's trials a group that hold, and the rules' trial where none holds", () => {
    const made = trialsOf(groups, [
      {
        group: "acompte",
        features: ["F-016"],
        title: "  Payer l’acompte de 10 €  ",
        steps: ["Choisir un créneau", "Payer", "", "Lire le reçu", "Fermer", "Encore"],
        expected: ["Le paiement passe", "Un reçu arrive"],
        minutes: 4,
      },
      {
        group: "acompte",
        features: ["F-017"],
        title: "Annuler et être remboursée",
        expected: ["L’acompte revient"],
        minutes: 90,
      },
      { group: "acompte", features: ["F-016"], title: "Un troisième", expected: ["x"] },
      // A feature of another group, an empty title, nothing expected, a title too long: dropped.
      { group: "rappels", features: ["F-016"], title: "Mauvais groupe", expected: ["x"] },
      { group: "rappels", features: ["F-020"], title: " ", expected: ["x"] },
      { group: "rappels", features: ["F-020"], title: "Rien attendu", expected: [" "] },
      { group: "rappels", features: [], title: "Sans fonctionnalité", expected: ["x"] },
      { group: "rappels", features: ["F-020"], title: "x".repeat(81), expected: ["x"] },
    ]);
    expect(made.worded).toBe(true);
    expect(made.trials.map((trial) => [trial.group, trial.title, trial.namedBy])).toEqual([
      ["prestations", "Voir les prestations", "rules"],
      ["acompte", "Payer l’acompte de 10 €", "koklo"],
      ["acompte", "Annuler et être remboursée", "koklo"],
      ["rappels", "Recevoir un rappel", "rules"],
    ]);
    expect(made.trials[1]?.steps).toEqual([
      "Choisir un créneau",
      "Payer",
      "Lire le reçu",
      "Fermer",
    ]);
    expect(made.trials[1]?.minutes).toBe(4);
    // Ninety minutes is not a trial of about three: the default is kept.
    expect(made.trials[2]?.minutes).toBe(3);
    expect(trialsOf(groups, []).worded).toBe(false);
  });

  it("hands Koklo the groups, features and criteria as one source, the summaries dropped when too long", () => {
    const [source] = trialSources(groups);
    expect(JSON.parse(source ?? "")[1]).toMatchObject({
      group: "acompte",
      features: [
        { id: "F-016", summary: "", criteria: ["Payer 10 €", "Reçu envoyé", "Refus de carte"] },
        expect.anything(),
      ],
    });
    const long = [
      {
        ...groups[0],
        features: [{ id: "F-001", title: "T", summary: "s".repeat(60_000), criteria: ["c"] }],
      },
    ] as typeof groups;
    const [short] = trialSources(long);
    expect(short).not.toContain("summary");
  });

  it("finds the test environment among the Technical deliverable's, neither development nor production", () => {
    expect(
      testEnvironmentOf([
        { id: "dev", title: "Développement", summary: "localhost:5173" },
        { id: "prod", title: "Production", summary: "portail.fr" },
        { id: "recette", title: "Recette", summary: "recette.portail.fr" },
      ]),
    ).toEqual({ name: "Recette", url: "https://recette.portail.fr" });
    expect(
      testEnvironmentOf([
        { id: "env-1", title: "Local", summary: null },
        { id: "staging", title: "Staging", summary: "http://staging.portail.fr" },
      ]),
    ).toEqual({ name: "Staging", url: "http://staging.portail.fr" });
    expect(testEnvironmentOf([{ id: "prod", title: "Prod", summary: "x" }])).toBeNull();
    expect(addressOf("  ")).toBe("");
  });
});
