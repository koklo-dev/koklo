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
import { technical } from "../koklo.module.ts";
import {
  SALON_CHOICES,
  SALON_ENVIRONMENTS,
  SALON_REQUIREMENT_GROUPS,
  SALON_REQUIREMENTS,
  SALON_STACK_GROUPS,
} from "../src/demo/salon.ts";
import { world } from "./context.ts";

/**
 * KO-1308: Koklo proposes the technique in proportion. The model is a fake here (the simulated AI of the development
 * stack is checked in `@koklo/llm` and over Postgres in the API's tests): these tests check what Technical reads, what
 * it asks and what the Kit's helper keeps.
 */

// biome-ignore lint/suspicious/noExplicitAny: each test reads the shape its operation returns.
type Json = Record<string, any>;

const FUNCTIONAL = {
  version: "0.1.0",
  groups: [
    { id: "reservation", title: "Réservation d’un créneau" },
    { id: "acompte", title: "Paiement de l’acompte" },
  ],
  features: [
    {
      id: "F-004",
      group: "reservation",
      title: "Choisir un créneau",
      summary: "",
      state: "frozen",
    },
    { id: "F-016", group: "acompte", title: "Payer l’acompte", summary: "", state: "frozen" },
  ],
};

const DIAGRAM = {
  domains: [
    {
      title: "Réservations",
      description: "Les rendez-vous et les créneaux libres",
      tables: [
        { id: "creneaux", title: "Créneaux" },
        { id: "rendez_vous", title: "Rendez-vous" },
      ],
    },
    { title: "Vide", description: "", tables: [] },
  ],
  ungrouped: [],
  links: [{ from: "rendez_vous", to: "creneaux", cardinality: "n-1" }],
};

/** The salon's technique as Koklo writes it: every key given, the choice's reason in `reason`. */
function salonAnswer(secrets: (id: string) => string[] = () => []) {
  return {
    sections: {
      stack: {
        groups: SALON_STACK_GROUPS.map((group) => ({ ...group })),
        items: SALON_CHOICES.map(({ why, ...choice }) => ({
          ...choice,
          why: `Le projet a besoin de ${choice.role}.`,
          options: [],
          reason: why,
          ...(choice.id === "sms"
            ? { status: "open", choice: "", options: ["Brevo", "Twilio"] }
            : {}),
        })),
      },
      requirements: {
        groups: SALON_REQUIREMENT_GROUPS.map((group) => ({ ...group })),
        items: SALON_REQUIREMENTS.map((requirement) => ({
          ...requirement,
          why: "Mesurable.",
          statement: "",
          verification: "",
        })),
      },
      environments: {
        items: SALON_ENVIRONMENTS.map((environment) => ({
          notes: "",
          ...environment,
          why: "Où le site tourne.",
          secrets: [...environment.secrets, ...secrets(environment.id)],
        })),
      },
    },
    leftOut: [{ title: "Cache", reason: "Plus tard." }],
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
  const answers: Record<string, unknown> = { "functional.list": FUNCTIONAL, ...calls };
  const ctx: OperationContext = withAgent(
    {
      ...w.ctx,
      call: (async (operation: string) => {
        if (!(operation in answers)) throw new Error(`${operation} is off`);
        return answers[operation];
      }) as OperationContext["call"],
    },
    agent,
  );
  const perform = async (name: string, input: Json = {}): Promise<Json> => {
    const operation = technical.operations.find((op) => op.id === `technical.${name}`) as
      | AnyOperation
      | undefined;
    if (!operation) throw new Error(`no technical.${name}`);
    const parsed = await parseOperationInput(operation, {
      projectId: w.ctx.projectId,
      ...input,
    } as never);
    const prepared = await operation.prepare?.({ input: parsed as never, ctx });
    return runParsedOperation(operation, parsed, ctx, prepared) as Promise<Json>;
  };
  return { ...w, asked, perform };
}

describe("technical.propose (KO-1308)", () => {
  it("is declared with technical.write and asks Koklo", () => {
    const propose = technical.operations.find((op) => op.id === "technical.propose");
    expect(propose).toMatchObject({
      permission: "technical.write",
      effect: "write",
      asksKoklo: true,
    });
  });

  it("reads the Functional spec, the data model and the organization's defaults, and tells Koklo in English", async () => {
    const { perform, asked } = setup({ sections: {}, leftOut: [] }, { "data.diagram": DIAGRAM });
    await perform("propose", { instruction: "Hébergé chez nous" });
    const request = asked[0] as KitDraftRequest;
    expect(request).toMatchObject({ module: "technical" });
    expect(request.request).toBe("Hébergé chez nous");
    const sources = (request.sources ?? []).join("\n");
    expect(sources).toContain("# The Functional spec of version 0.1.0 (frozen)");
    expect(sources).toContain("- F-016 Payer l’acompte");
    expect(sources).toContain("# The data model");
    expect(sources).toContain("- creneaux (Créneaux), rendez_vous (Rendez-vous)");
    expect(sources).toContain("- rendez_vous → creneaux (n-1)");
    expect(sources).not.toContain("## Vide");
    expect(sources).toContain(
      "# The organization's defaults\n- Language: fr\n- Time zone: Europe/Paris",
    );
    expect(sources).toContain("stack: at most 10 items");
  });

  it("proposes without the data model when Data is off", async () => {
    const { perform, asked } = setup({ sections: {}, leftOut: [] });
    await perform("propose");
    expect((asked[0]?.sources ?? []).join("\n")).not.toContain("# The data model");
  });

  it("writes the salon's stack, requirements and environments to review, the SMS open", async () => {
    const { perform, rows } = setup(salonAnswer());
    const out = await perform("propose");
    expect(out.run.state).toBe("done");
    const kinds = (kind: string) => rows.filter((row) => row.kind === kind);
    expect(kinds("technical.choice")).toHaveLength(8);
    expect(kinds("technical.requirement").map((row) => row.key)).toEqual([
      "NFR-001",
      "NFR-002",
      "NFR-003",
      "NFR-004",
      "NFR-005",
      "NFR-006",
    ]);
    expect(kinds("technical.environment")).toHaveLength(3);
    expect(
      rows
        .filter((row) => row.kind !== "technical.group")
        .every((row) => row.data.toReview === true && row.data.proposedBy === "koklo"),
    ).toBe(true);
    expect(kinds("technical.choice").find((row) => row.key === "sms")?.data).toMatchObject({
      status: "open",
      options: ["Brevo", "Twilio"],
      why: "Tranché le 5 févr. : prix et délivrabilité en France",
      proposedWhy: "Le projet a besoin de SMS.",
    });
    expect(kinds("technical.choice").find((row) => row.key === "sms")?.data.choice).toBeUndefined();
    expect(
      kinds("technical.environment").find((row) => row.key === "prod")?.data.notes,
    ).toBeUndefined();
    const overview = await perform("overview");
    expect(overview).toMatchObject({ items: 17, toReview: 17, proposable: true });
  });

  it("leaves out an environment whose secret Koklo gave as a value, with the checks' reason", async () => {
    const pasted = ["sk", "live", "4eC39HqLyjWDarjtT1zdp7dc"].join("_");
    const { perform, rows } = setup(salonAnswer((id) => (id === "prod" ? [pasted] : [])));
    const out = await perform("propose");
    const environments = rows.filter((row) => row.kind === "technical.environment");
    expect(environments.map((row) => row.key).sort()).toEqual(["dev", "recette"]);
    expect(JSON.stringify(rows)).not.toContain(pasted);
    expect(out.run.leftOut.map((entry: Json) => entry.title)).toContain("Production");
  });
});
