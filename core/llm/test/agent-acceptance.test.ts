import { llmCredential, trusted } from "@koklo/domain";
import { describe, expect, it } from "vitest";
import { type DraftRequest, type ProposalCompleter, runDraft } from "../src/index.ts";
import {
  CLASS_INSTRUCTIONS_MARK,
  classAnswer,
  KOKLO_PROPOSAL_ANSWERS,
  SIMULATED_MODEL,
  SimulatedLlm,
  TRIALS_INSTRUCTIONS_MARK,
  trialsAnswer,
} from "../src/testing/index.ts";

const BUDGET = {
  maxOutputTokens: 4000,
  timeoutMs: 30_000,
  maxPromptChars: 60_000,
  maxCostMicroUsd: 500_000,
};

const base: DraftRequest = {
  moduleInstructions: trusted`You propose the class of a return found while the client tries the built version.`,
  usage: "spec_deliverables",
  request: "",
  schema: {},
  budget: BUDGET,
  correlationId: "draft-acceptance",
};

const llm = new SimulatedLlm(KOKLO_PROPOSAL_ANSWERS);
const complete: ProposalCompleter = (call) =>
  llm.complete({
    model: SIMULATED_MODEL,
    credential: llmCredential("simulated-credential-01"),
    prompt: call.prompt,
    output: call.output,
    budget: call.budget,
    trace: call.trace,
  });

const returnSource = (words: string) =>
  JSON.stringify({ return: { title: "Un retour", words }, trial: null, criteria: [] });

describe("the simulated Acceptance answers (sprint 10)", () => {
  it("proposes a change request for Marie's wish on the simulated AI (KO-1007)", async () => {
    const draft = await runDraft(complete, {
      ...base,
      sources: [
        returnSource("J’aimerais pouvoir choisir le montant de l’acompte selon la prestation."),
      ],
    });
    if (draft.status !== "draft") throw new Error("expected a draft");
    expect(draft.output.class).toBe("change");
    expect(CLASS_INSTRUCTIONS_MARK).toBe("You propose the class of a return");
  });

  it("reads a broken promise as blocking, anything else as minor", () => {
    expect(classAnswer(returnSource("Le rappel est arrivé à 17 h, pas à 18 h."))).toMatchObject({
      class: "blocking",
    });
    expect(classAnswer(returnSource("Le bouton est un peu petit."))).toMatchObject({
      class: "minor",
    });
    expect(classAnswer("plain text")).toMatchObject({ class: "minor" });
  });

  it("writes one trial per group from its first feature (KO-1002)", () => {
    const groups = JSON.stringify([
      {
        group: "acompte",
        title: "Paiement de l’acompte",
        features: [
          {
            id: "F-016",
            title: "Payer un acompte",
            criteria: ["Le montant s’affiche.", "Le paiement passe par Stripe.", "Un reçu arrive."],
          },
        ],
      },
      { group: "vide", title: "Vide", features: [] },
    ]);
    expect(trialsAnswer(JSON.stringify({ sources: [groups] }))).toEqual({
      trials: [
        {
          group: "acompte",
          features: ["F-016"],
          title: "Payer un acompte",
          steps: ["Ouvrez la version de test.", "Essayez : payer un acompte."],
          expected: ["Le montant s’affiche.", "Le paiement passe par Stripe."],
          minutes: 3,
        },
      ],
    });
    expect(trialsAnswer("{not json")).toEqual({ trials: [] });
    expect(TRIALS_INSTRUCTIONS_MARK).toBe("You write the few trials the client plays");
  });
});
