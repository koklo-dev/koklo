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
import { architecture } from "../koklo.module.ts";
import { SALON_COMPONENTS, SALON_DECISIONS, SALON_FLOWS, SALON_LAYERS } from "../src/demo/salon.ts";
import { world } from "./context.ts";

/**
 * KO-1310: Koklo proposes the architecture in proportion. The model is a fake here (the simulated AI of the
 * development stack is checked in `@koklo/llm` and over Postgres in the API's tests): these tests check what
 * Architecture reads, what it asks and what the Kit's helper keeps.
 */

// biome-ignore lint/suspicious/noExplicitAny: each test reads the shape its operation returns.
type Json = Record<string, any>;

const row = (id: string, group: string, title: string, summary: string, cells: string[]) => ({
  id,
  group,
  title,
  summary,
  cells,
});

/** The technique's stack as `technical.items` lists it (key order), the SMS still to settle. */
const STACK = [
  row("api", "serveur", "API", "Contrat typé", ["Hono + oRPC"]),
  row("base", "donnees", "Base", "", ["PostgreSQL 16"]),
  row("hebergement", "externes", "Hébergement", "", ["VPS + Dokploy"]),
  row("paiement", "externes", "Paiement", "Aucune carte chez nous", ["Stripe"]),
  row("reservation", "interface", "Site de réservation", "", ["React + Vite"]),
  row("salon", "interface", "Espace du salon", "", ["React + Vite"]),
  row("sms", "externes", "SMS", "", ["technical.cell.open"]),
  row("taches", "serveur", "Tâches", "", ["pg-boss"]),
  row("surveillance", "externes", "Surveillance", "", ["Uptime Kuma"]),
];

const API = [
  row("rdv.create", "creneaux", "Réserver un créneau", "", ["POST /rendez-vous", "Cliente"]),
];

const DIAGRAM = {
  domains: [
    { title: "Réservations", tables: [{ id: "creneaux" }, { id: "rendez_vous" }] },
    { title: "Vide", tables: [] },
  ],
  ungrouped: [],
};

/** `technical.items`, 8 a page, as the host serves it when Technical is on. */
function technicalItems(input: { section?: string; page?: number }) {
  const all = input.section === "stack" ? STACK : input.section === "api" ? API : [];
  const page = input.page ?? 1;
  return { items: all.slice((page - 1) * 8, page * 8), total: all.length, page, pageSize: 8 };
}

const plain = (value: unknown): Json => JSON.parse(JSON.stringify(value));

/** The salon's architecture as Koklo writes it: every key given, an empty technology for the people. */
function salonAnswer(extraFlowStep?: Json) {
  return {
    sections: {
      components: {
        groups: plain(SALON_LAYERS),
        items: SALON_COMPONENTS.map((component) => ({
          technology: "",
          ...plain(component),
          why: "La stack le demande.",
          links: component.links.map((link) => ({ async: false, ...link })),
        })),
      },
      decisions: {
        items: SALON_DECISIONS.filter((decision) => decision.id !== "ADR-006").map((decision) => ({
          ...plain(decision),
          why: "Un choix tranché de la stack.",
        })),
      },
      flows: {
        items: SALON_FLOWS.map((flow) => ({
          ...plain(flow),
          why: "Un parcours de la version.",
          steps: [
            ...flow.steps.map((step) => ({ async: false, ...step })),
            ...(extraFlowStep && flow.id === "annuler" ? [extraFlowStep] : []),
          ],
        })),
      },
    },
    leftOut: [{ title: "SMS", reason: "À trancher dans la Technique d’abord." }],
  };
}

function setup(answer: Json, technicalOn = true) {
  const w = world();
  const asked: KitDraftRequest[] = [];
  const agent: KitAgent = {
    propose: () => Promise.reject(new Error("not a card proposal")),
    draft: async (request) => {
      asked.push(request);
      return { status: "draft", output: answer, depth: request.depth ?? "essential", notices: [] };
    },
  };
  const ctx: OperationContext = withAgent(
    {
      ...w.ctx,
      call: (async (operation: string, input: Json = {}) => {
        if (operation === "technical.items" && technicalOn) return technicalItems(input);
        if (operation === "data.diagram") return DIAGRAM;
        throw new Error(`${operation} is off`);
      }) as OperationContext["call"],
    },
    agent,
  );
  const perform = async (name: string, input: Json = {}): Promise<Json> => {
    const operation = architecture.operations.find((op) => op.id === `architecture.${name}`) as
      | AnyOperation
      | undefined;
    if (!operation) throw new Error(`no architecture.${name}`);
    const parsed = await parseOperationInput(operation, {
      projectId: w.ctx.projectId,
      ...input,
    } as never);
    const prepared = await operation.prepare?.({ input: parsed as never, ctx });
    return runParsedOperation(operation, parsed, ctx, prepared) as Promise<Json>;
  };
  return { ...w, asked, perform };
}

describe("architecture.propose (KO-1310)", () => {
  it("is declared with architecture.write and asks Koklo", () => {
    expect(architecture.operations.find((op) => op.id === "architecture.propose")).toMatchObject({
      permission: "architecture.write",
      effect: "write",
      asksKoklo: true,
    });
  });

  it("reads the stack page by page, the API and the data model, and names the settled choices one decision each", async () => {
    const { perform, asked } = setup({ sections: {}, leftOut: [] });
    await perform("propose", { instruction: "Tout sur un seul serveur" });
    const request = asked[0] as KitDraftRequest;
    expect(request).toMatchObject({ module: "architecture", request: "Tout sur un seul serveur" });
    const sources = (request.sources ?? []).join("\n");
    expect(sources).toContain(
      "# The technical stack\n- api · API (serveur): Hono + oRPC (Contrat typé)",
    );
    expect(sources).toContain("- sms · SMS (externes): still to settle");
    // The ninth choice is on the second page of `technical.items`.
    expect(sources).toContain("- surveillance: Surveillance → Uptime Kuma");
    expect(sources).toContain(
      "## The settled choices (one decision each)\n- api: API → Hono + oRPC\n- base: Base → PostgreSQL 16",
    );
    expect(sources).toContain("## Still to settle (no decision)\n- sms: SMS");
    expect(sources).toContain(
      "# The API\n- rdv.create (creneaux): Réserver un créneau · POST /rendez-vous · called by Cliente",
    );
    expect(sources).toContain("# The data model\n- Réservations: creneaux, rendez_vous");
    expect(sources).not.toContain("Vide");
    expect(sources).toContain("components: at most 12 items");
    expect(sources).toContain("decisions: at most 10 items");
    expect(sources).toContain("flows: at most 4 items");
  });

  it("proposes without the stack when Technical is off", async () => {
    const { perform, asked } = setup({ sections: {}, leftOut: [] }, false);
    await perform("propose");
    const sources = (asked[0]?.sources ?? []).join("\n");
    expect(sources).not.toContain("# The technical stack");
    expect(sources).toContain("# The data model");
  });

  it("writes the salon's components by layer, its decisions and flows to review", async () => {
    const { perform, rows } = setup(salonAnswer());
    const out = await perform("propose");
    expect(out.run.state).toBe("done");
    const kinds = (kind: string) => rows.filter((item) => item.kind === kind);
    expect(kinds("architecture.component")).toHaveLength(10);
    expect(kinds("architecture.adr").map((item) => item.key)).toEqual([
      "ADR-001",
      "ADR-002",
      "ADR-003",
      "ADR-004",
      "ADR-005",
      "ADR-007",
    ]);
    expect(
      kinds("architecture.flow")
        .map((item) => item.key)
        .sort(),
    ).toEqual(["annuler", "rappel", "reserver"]);
    const api = kinds("architecture.component").find((item) => item.key === "api")?.data;
    expect(api).toMatchObject({ group: "services", technology: "Hono + oRPC" });
    // A synchronous link keeps no `async`, an asynchronous one says it.
    expect(api?.links).toEqual([
      { to: "base", label: "Lit et écrit" },
      { to: "stripe", label: "Crée le paiement de l’acompte" },
      { to: "taches", label: "Planifie le rappel", async: true },
    ]);
    // The people of the Utilisateurs layer have no technology.
    expect(
      kinds("architecture.component").find((item) => item.key === "clientes")?.data.technology,
    ).toBeUndefined();
    expect(
      rows
        .filter((item) => item.kind !== "architecture.group")
        .every((item) => item.data.toReview === true && item.data.proposedBy === "koklo"),
    ).toBe(true);
    const groups = rows.find((item) => item.kind === "architecture.group")?.data;
    expect(((groups?.components ?? []) as Json[]).map((group) => group.id)).toEqual([
      "utilisateurs",
      "applications",
      "services",
      "donnees",
    ]);
    expect(await perform("overview")).toMatchObject({ items: 19, toReview: 19 });
    expect(out.run.leftOut.map((entry: Json) => entry.title)).toContain("SMS");
  });

  it("leaves out a flow whose step goes to a component Koklo did not propose", async () => {
    const { perform, rows } = setup(
      salonAnswer({ from: "api", to: "comptabilite", label: "Exporte l’annulation" }),
    );
    const out = await perform("propose");
    expect(
      rows
        .filter((item) => item.kind === "architecture.flow")
        .map((item) => item.key)
        .sort(),
    ).toEqual(["rappel", "reserver"]);
    expect(out.run.leftOut.map((entry: Json) => entry.title)).toContain("Annulation");
  });
});
