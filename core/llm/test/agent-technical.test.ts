import { llmCredential, trusted } from "@koklo/domain";
import { describe, expect, it } from "vitest";
import { type DraftRequest, type ProposalCompleter, runDraft } from "../src/index.ts";
import {
  KOKLO_PROPOSAL_ANSWERS,
  SIMULATED_MODEL,
  SimulatedLlm,
  TECHNICAL_INSTRUCTIONS_MARK,
} from "../src/testing/index.ts";

/** KO-1308: the simulated AI proposes the salon's technique, so the stack and the tests propose without a key. */

const base: DraftRequest = {
  moduleInstructions: trusted`You propose the technical stack of a web product: roles.`,
  usage: "spec_deliverables",
  request: "",
  schema: {},
  budget: {
    maxOutputTokens: 4000,
    timeoutMs: 30_000,
    maxPromptChars: 60_000,
    maxCostMicroUsd: 500_000,
  },
  correlationId: "draft-1",
};

describe("the simulated technique (KO-1308)", () => {
  it("proposes the salon's stack, API, requirements and environments on the simulated AI, the SMS to settle (KO-1308, KO-1309)", async () => {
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
    const { moduleInstructions } = base;
    expect(TECHNICAL_INSTRUCTIONS_MARK).toBe("You propose the technical stack of a web product");
    const essential = await runDraft(complete, { ...base, moduleInstructions, schema: {} });
    if (essential.status !== "draft") throw new Error("expected a draft");
    const sections = essential.output.sections as Record<
      string,
      { groups?: { id: string }[]; items: Record<string, unknown>[] }
    >;
    expect(sections.stack?.groups?.map((group) => group.id)).toEqual([
      "interface",
      "serveur",
      "donnees",
      "externes",
    ]);
    expect(sections.stack?.items).toHaveLength(8);
    expect(sections.stack?.items.find((item) => item.id === "sms")).toMatchObject({
      status: "open",
      choice: "",
      options: ["Brevo", "Twilio"],
    });
    // The API's 8 operations in 4 zones, each field linked to the Data field it carries (KO-1309).
    expect(sections.api?.groups?.map((group) => group.id)).toEqual([
      "creneaux",
      "rendez-vous",
      "paiement",
      "salon",
    ]);
    expect(sections.api?.items.map((item) => item.call)).toEqual([
      "GET /creneaux",
      "POST /rendez-vous",
      "GET /rendez-vous/:id",
      "POST /rendez-vous/:id/annuler",
      "POST /acomptes",
      "POST /webhooks/stripe",
      "GET /salon/agenda",
      "PUT /salon/horaires",
    ]);
    expect(sections.api?.items.find((item) => item.id === "rdv.create")?.input).toContainEqual({
      name: "creneau_id",
      field: "rendez_vous.creneau_id",
      type: "",
      required: true,
    });
    expect(sections.requirements?.items.map((item) => item.id)).toEqual([
      "NFR-001",
      "NFR-002",
      "NFR-003",
      "NFR-004",
      "NFR-005",
      "NFR-006",
    ]);
    const environments = sections.environments?.items ?? [];
    expect(environments.map((item) => item.address)).toEqual([
      "localhost:5173",
      "recette.salon-lumiere.fr",
      "reserver.salon-lumiere.fr",
    ]);
    // Secrets are names, never values.
    for (const environment of environments) {
      for (const secret of environment.secrets as string[])
        expect(secret).toMatch(/^[A-Z][A-Z0-9_]*$/);
    }
    const full = await runDraft(complete, {
      ...base,
      moduleInstructions,
      schema: {},
      depth: "complete",
    });
    if (full.status !== "draft") throw new Error("expected a draft");
    expect((full.output.sections as typeof sections).stack?.items).toHaveLength(9);
  });
});
