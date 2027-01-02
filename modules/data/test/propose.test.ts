import {
  type AnyOperation,
  type KitAgent,
  type KitDraftRequest,
  type OperationContext,
  parseOperationInput,
  runParsedOperation,
  withAgent,
} from "@koklo/kit";
import { describe, expect, it } from "vitest";
import { data, dataRuns } from "../koklo.module.ts";
import { dataInstructions } from "../src/agent/instructions.ts";
import { SALON_DOMAINS, SALON_TABLES } from "../src/demo/salon.ts";
import { PROJECT, world } from "./context.ts";

/**
 * KO-1305: Koklo proposes the data model in proportion. The model is a fake here (the simulated AI of the development
 * stack is checked in `@koklo/llm` and over Postgres in the API's tests): these tests check what Data reads, what it
 * asks and what the Kit's helper keeps.
 */

// biome-ignore lint/suspicious/noExplicitAny: each test reads the shape its operation returns.
type Json = Record<string, any>;

/** A Functional spec of 6 groups, as `functional.list` gives it. */
const FUNCTIONAL = {
  version: "0.1.0",
  groups: [
    ["prestations", "Prestations"],
    ["reservation", "Réservation d’un créneau"],
    ["acompte", "Paiement de l’acompte"],
    ["rappels", "Rappels"],
    ["agenda", "Agenda du salon"],
    ["connexion", "Connexion de l’équipe du salon"],
  ].map(([id, title]) => ({ id, title })),
  features: [
    ["F-001", "prestations", "Voir les prestations"],
    ["F-004", "reservation", "Choisir un créneau"],
    ["F-016", "acompte", "Payer l’acompte"],
    ["F-020", "rappels", "Recevoir un rappel"],
    ["F-023", "agenda", "Voir l’agenda du jour"],
    ["F-027", "connexion", "Se connecter par lien"],
  ].map(([id, group, title]) => ({ id, group, title, summary: "", state: "written" })),
};

/** A table as Koklo writes it: every key given, empty strings for none. */
function modelTable(id: string, group: string, references: string[] = []) {
  return {
    id,
    group,
    why: `La fonctionnalité qui a besoin de ${id}.`,
    title: id,
    role: `Une ligne de ${id}`,
    fields: [
      {
        name: "id",
        type: "uuid",
        primary: true,
        required: true,
        note: "",
        reference: "",
        personal: false,
      },
      ...references.map((target) => ({
        name: `${target}_id`,
        type: "uuid",
        primary: false,
        required: true,
        note: "",
        reference: target,
        personal: false,
      })),
    ],
    relations: references.map((target) => ({ target, cardinality: "n-1" })),
    sources: ["F-004", "pas un id"],
  };
}

function setup(answer: Json, calls: Record<string, unknown> = {}) {
  const w = world();
  const asked: KitDraftRequest[] = [];
  const agent: KitAgent = {
    propose: () => Promise.reject(new Error("not a card proposal")),
    draft: async (request) => {
      asked.push(request);
      return { status: "draft", output: answer, depth: request.depth ?? "essential", notices: [] };
    },
  };
  const answers: Record<string, unknown> = {
    "functional.list": FUNCTIONAL,
    "idea.get": {
      pages: [{ id: "besoin", contentMd: "Les clientes réservent en ligne.", dismissed: false }],
    },
    ...calls,
  };
  const ctx: OperationContext = withAgent(
    {
      ...w.ctx,
      call: (async (operation: string) => {
        if (!(operation in answers)) throw new Error(`${operation} is off`);
        const found = answers[operation];
        return typeof found === "function" ? found() : found;
      }) as OperationContext["call"],
    },
    agent,
  );
  const perform = async (name: string, input: Json = {}): Promise<Json> => {
    const operation = data.operations.find((op) => op.id === `data.${name}`) as
      | AnyOperation
      | undefined;
    if (!operation) throw new Error(`no data.${name}`);
    const parsed = await parseOperationInput(operation, { projectId: PROJECT, ...input } as never);
    const prepared = await operation.prepare?.({ input: parsed as never, ctx });
    return runParsedOperation(operation, parsed, ctx, prepared) as Promise<Json>;
  };
  return { ...w, asked, perform };
}

describe("data.propose (KO-1305)", () => {
  it("is declared on the module with data.write, asks Koklo, and the run table is data_runs", () => {
    const propose = data.operations.find((op) => op.id === "data.propose");
    expect(propose).toMatchObject({ permission: "data.write", effect: "write", asksKoklo: true });
    expect(data.operations.find((op) => op.id === "data.proposal")?.permission).toBe("data.read");
    expect(data.tables).toContain(dataRuns);
    expect(dataRuns.name).toBe("data_runs");
  });

  it("reads the Functional spec, the idea and the Design's data shown, and tells Koklo in English", async () => {
    const { perform, asked } = setup(
      { sections: { tables: { groups: [], items: [] }, samples: { items: [] } }, leftOut: [] },
      {
        "design.screenList": {
          rows: [
            { id: "S-05", title: "Choix du créneau", dismissed: null },
            { id: "S-09", title: "Écarté", dismissed: { by: "awa" } },
          ],
        },
        "design.brief": { data: { fields: ["créneau", "employée"] } },
      },
    );
    await perform("propose", { instruction: "Pas de compte cliente" });
    const request = asked[0] as KitDraftRequest;
    expect(String(request.instructions)).toContain(String(dataInstructions).slice(0, 40));
    expect(request.request).toBe("Pas de compte cliente");
    const sources = (request.sources ?? []).join("\n");
    expect(sources).toContain("# The Functional spec of version 0.1.0 (being written)");
    expect(sources).toContain("## Réservation d’un créneau");
    expect(sources).toContain("- F-004 Choisir un créneau");
    expect(sources).toContain("Les clientes réservent en ligne.");
    expect(sources).toContain("- S-05 Choix du créneau: créneau, employée");
    expect(sources).not.toContain("Écarté");
    expect(sources).toContain("tables: at most 8 items");
  });

  it("keeps at most 8 tables for L'essentiel from a Functional spec of 6 groups, all to review, the rest left out", async () => {
    const names = Array.from({ length: 11 }, (_, index) => `table_${index + 1}`);
    const answer = {
      sections: {
        tables: {
          groups: [{ id: "tout", title: "Tout", description: "" }],
          items: names.map((name, index) => modelTable(name, "tout", index > 0 ? ["table_1"] : [])),
        },
        samples: { items: [] },
      },
      leftOut: [],
    };
    const { perform, rows } = setup(answer);
    const out = await perform("propose");
    const tables = rows.filter((row) => row.kind === "data.table");
    expect(tables).toHaveLength(8);
    expect(
      tables.every((row) => row.data.toReview === true && row.data.proposedBy === "koklo"),
    ).toBe(true);
    expect(out.run.leftOut.map((entry: Json) => entry.title)).toEqual([
      "table_9",
      "table_10",
      "table_11",
    ]);
    const first = tables.find((row) => row.key === "table_2")?.data as Json | undefined;
    expect(first).toMatchObject({
      group: "tout",
      proposedWhy: "La fonctionnalité qui a besoin de table_2.",
      sources: ["F-004"],
      fields: [
        { name: "id", type: "uuid", primary: true, required: true, personal: false },
        { name: "table_1_id", type: "uuid", reference: "table_1", required: true },
      ],
    });
    expect(first?.fields[0].note).toBeUndefined();
    expect(first?.fields[0].reference).toBeUndefined();
    const overview = await perform("overview");
    expect(overview).toMatchObject({ items: 8, toReview: 8, proposable: true });
  });

  it("writes the salon's model with its domains when Koklo answers it", async () => {
    const answer = {
      sections: {
        tables: {
          groups: SALON_DOMAINS.map((domain) => ({ ...domain })),
          items: SALON_TABLES.map((table) => ({
            ...table,
            why: "Pour la réservation.",
            sources: [],
            // Koklo writes no list of values: an enum of the demo is proposed as text.
            fields: table.fields.map(({ values: _values, ...field }: Json) => ({
              note: "",
              reference: "",
              primary: false,
              ...field,
              ...(field.type === "enum" ? { type: "text" } : {}),
            })),
          })),
        },
        samples: { items: [] },
      },
      leftOut: [],
    };
    const { perform } = setup(answer);
    // The 12 tables are more than "L'essentiel" holds: the whole model is asked.
    const out = await perform("propose", { depth: "complete" });
    expect(out.items.map((item: Json) => item.id).sort()).toEqual(
      SALON_TABLES.map((table) => table.id).sort(),
    );
    expect(out.groups).toBe(5);
    const diagram = await perform("diagram");
    expect(diagram.domains.map((domain: Json) => domain.title)).toEqual([
      "Clientes",
      "Réservations",
      "Salon",
      "Messages",
      "Paiements",
    ]);
  });

  it("refuses a second proposal while Koklo writes the data model", async () => {
    const { perform, runs } = setup({});
    runs.push({
      id: "run-0",
      projectId: PROJECT,
      depth: "essential",
      state: "writing",
      written: 0,
      leftOut: [],
      createdAt: new Date(),
    });
    await expect(perform("propose")).rejects.toMatchObject({
      messageKey: "kit.deliverable.proposal.error.writing",
    });
    expect((await perform("framingState", { version: "0.1.0" })).writing).toBe(true);
  });
});
