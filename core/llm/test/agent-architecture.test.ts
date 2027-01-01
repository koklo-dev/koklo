import { llmCredential, trusted } from "@koklo/domain";
import { describe, expect, it } from "vitest";
import { type DraftRequest, type ProposalCompleter, runDraft } from "../src/index.ts";
import {
  ARCHITECTURE_INSTRUCTIONS_MARK,
  ARCHITECTURE_SUMMARY_MARK,
  KOKLO_PROPOSAL_ANSWERS,
  SIMULATED_MODEL,
  SimulatedLlm,
  settledChoicesOf,
} from "../src/testing/index.ts";

/**
 * KO-1310: the simulated AI proposes the salon's architecture, so the stack and the tests propose without a key: its
 * components by layer, one decision per settled choice of the stack it reads, its 3 flows.
 */

const base: DraftRequest = {
  moduleInstructions: trusted`You propose the architecture of a web product: components, decisions, flows.`,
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

/** The stack as the Architecture module tells it, the SMS settled or not. */
const stack = (sms: string | null) =>
  [
    "# The technical stack",
    "- api · API (serveur): Hono + oRPC",
    "## The settled choices (one decision each)",
    "- api: API → Hono + oRPC",
    "- base: Base → PostgreSQL 16",
    "- hebergement: Hébergement → VPS + Dokploy",
    "- paiement: Paiement → Stripe",
    "- reservation: Site de réservation → React + Vite",
    "- salon: Espace du salon → React + Vite",
    ...(sms ? [`- sms: SMS → ${sms}`] : []),
    "- taches: Tâches → pg-boss",
    ...(sms ? [] : ["## Still to settle (no decision)", "- sms: SMS"]),
  ].join("\n");

function completer(): ProposalCompleter {
  const llm = new SimulatedLlm(KOKLO_PROPOSAL_ANSWERS);
  return (call) =>
    llm.complete({
      model: SIMULATED_MODEL,
      credential: llmCredential("simulated-credential-01"),
      prompt: call.prompt,
      output: call.output,
      budget: call.budget,
      trace: call.trace,
    });
}

type Sections = Record<string, { groups?: { id: string }[]; items: Record<string, unknown>[] }>;

describe("the simulated architecture (KO-1310)", () => {
  it("proposes the salon's components by layer, one decision per settled choice and 3 flows", async () => {
    expect(ARCHITECTURE_INSTRUCTIONS_MARK).toBe("You propose the architecture of a web product");
    const out = await runDraft(completer(), { ...base, sources: [stack(null)] });
    if (out.status !== "draft") throw new Error("expected a draft");
    const sections = out.output.sections as Sections;
    expect(sections.components?.groups?.map((group) => group.id)).toEqual([
      "utilisateurs",
      "applications",
      "services",
      "donnees",
    ]);
    expect(sections.components?.items).toHaveLength(10);
    // Six distinct settled choices (the two applications share React + Vite), none for the SMS still to settle.
    expect(sections.decisions?.items.map((item) => [item.id, item.title])).toEqual([
      ["ADR-001", "Une API typée dont le contrat est généré"],
      ["ADR-002", "PostgreSQL range tout"],
      ["ADR-003", "Hébergé sur le serveur de l’agence"],
      ["ADR-004", "L’acompte est payé chez Stripe"],
      ["ADR-005", "Une seule application pour les clientes et le salon"],
      ["ADR-006", "Les tâches de fond vivent dans la base"],
    ]);
    expect(sections.components?.items.find((item) => item.id === "sms")?.technology).toBe("");
    expect(sections.flows?.items.map((item) => item.title)).toEqual([
      "Réserver un créneau avec acompte",
      "Rappel SMS la veille",
      "Annulation",
    ]);
    // Every link and step names a component of the answer.
    const ids = new Set(sections.components?.items.map((item) => item.id));
    for (const item of sections.components?.items ?? []) {
      for (const link of item.links as { to: string }[]) expect(ids.has(link.to)).toBe(true);
    }
    for (const flow of sections.flows?.items ?? []) {
      for (const step of flow.steps as { from: string; to: string }[]) {
        expect([ids.has(step.from), ids.has(step.to)]).toEqual([true, true]);
      }
    }
    expect((out.output.leftOut as { title: string }[]).map((entry) => entry.title)).toContain(
      "SMS",
    );
  });

  it("writes a decision for the SMS once settled, and monitoring in Complet", async () => {
    const out = await runDraft(completer(), {
      ...base,
      sources: [stack("Brevo")],
      depth: "complete",
    });
    if (out.status !== "draft") throw new Error("expected a draft");
    const sections = out.output.sections as Sections;
    expect(sections.decisions?.items.map((item) => item.title)).toContain(
      "Les SMS partent par Brevo",
    );
    expect(sections.decisions?.items).toHaveLength(7);
    expect(sections.components?.items.find((item) => item.id === "sms")?.technology).toBe("Brevo");
    expect(sections.components?.items.map((item) => item.id)).toContain("surveillance");
  });

  it("reads no decision without a stack, and the settled choices only once each", async () => {
    const out = await runDraft(completer(), base);
    if (out.status !== "draft") throw new Error("expected a draft");
    expect((out.output.sections as Sections).decisions?.items).toEqual([]);
    expect(settledChoicesOf(stack(null)).map((choice) => choice.choice)).toEqual([
      "Hono + oRPC",
      "PostgreSQL 16",
      "VPS + Dokploy",
      "Stripe",
      "React + Vite",
      "pg-boss",
    ]);
  });

  it("writes Marie's summary of the architecture", async () => {
    const out = await runDraft(completer(), {
      ...base,
      moduleInstructions: trusted`You write the plain-language summary of one deliverable. The deliverable is the architecture.`,
    });
    if (out.status !== "draft") throw new Error("expected a draft");
    expect(ARCHITECTURE_SUMMARY_MARK).toBe("The deliverable is the architecture");
    expect((out.output.points as { title: string }[]).map((point) => point.title)).toEqual([
      "Deux portes, un seul site",
      "Une réservation, pas à pas",
      "Le rappel part tout seul",
      "Tout chez l’agence",
    ]);
  });
});
