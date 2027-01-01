import {
  type AnyOperation,
  type KitAgent,
  type KitDraftRequest,
  type KitSpecVersion,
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
  SALON_SUMMARY,
} from "../src/demo/salon.ts";
import { world } from "./context.ts";

/**
 * KO-1308: Koklo writes the client's plain-language summary of the technique (the Kit's helper of KO-1307), and the
 * client reads it once a version holding the technique frozen is handed to her. The model is a fake here.
 */

// biome-ignore lint/suspicious/noExplicitAny: each test reads the shape its operation returns.
type Json = Record<string, any>;

const HANDED: KitSpecVersion = {
  number: "0.1.0",
  state: "with_client",
  submitted: { at: "2027-02-07T09:00:00.000Z", by: "awa" },
  current: true,
  signed: false,
  deliverables: { technical: "frozen" },
  deliverablesAt: { technical: "2027-02-06T10:00:00.000Z" },
};

function salon(options: { versions?: KitSpecVersion[]; permissions?: string[] } = {}) {
  const w = world(options.permissions);
  w.add("technical.group", {
    stack: SALON_STACK_GROUPS.map((group) => ({ ...group })),
    requirements: SALON_REQUIREMENT_GROUPS.map((group) => ({ ...group })),
  });
  for (const choice of SALON_CHOICES) w.add("technical.choice", { ...choice });
  for (const requirement of SALON_REQUIREMENTS) w.add("technical.requirement", { ...requirement });
  for (const environment of SALON_ENVIRONMENTS) {
    w.add("technical.environment", { ...environment, secrets: [...environment.secrets] });
  }
  const asked: KitDraftRequest[] = [];
  const agent: KitAgent = {
    propose: () => Promise.reject(new Error("not a card proposal")),
    draft: async (request) => {
      asked.push(request);
      return {
        status: "draft",
        output: { lead: SALON_SUMMARY.lead, points: SALON_SUMMARY.points },
        depth: "essential",
        notices: [],
      };
    },
  };
  const ctx = withAgent(
    {
      ...w.ctx,
      spec: {
        ...w.ctx.spec,
        versions: async () =>
          options.versions ?? [{ number: "0.1.0", current: true, signed: false }],
      },
      call: (async (operation: string) => {
        if (operation === "projects.people") {
          return { clients: [{ name: "Marie Lefèvre", role: null }] };
        }
        throw new Error(`not wired: ${operation}`);
      }) as OperationContext["call"],
    },
    agent,
  );
  const call = async (name: string, input: Json = {}): Promise<Json> => {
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
  return { ...w, asked, call };
}

describe("the client's summary of the technique (KO-1308)", () => {
  it("asks Koklo with the technique's items as data, and writes its points as Koklo's", async () => {
    const w = salon();
    const out = await w.call("writeSummary");
    const [request] = w.asked;
    expect(request).toMatchObject({ module: "technical", request: "" });
    const sources = (request?.sources ?? []).join("\n");
    expect(sources).toContain("reserver.salon-lumiere.fr");
    expect(sources).toContain("Stripe");
    expect(out.summary.points.map((point: Json) => point.title)).toEqual([
      "Un site, pas une application",
      "Son adresse",
      "Une version de test d’abord",
      "Les services utilisés",
    ]);
  });

  it("shows the client `La technique` only once a version holding it frozen is handed to her", async () => {
    const before = salon({
      versions: [{ ...HANDED, deliverables: {} }],
      permissions: ["technical.clientRead"],
    });
    expect(await before.call("clientSummary")).toEqual({
      summary: null,
      document: { sections: [], items: [] },
    });
    const handed = salon({ versions: [HANDED] });
    await handed.call("writeSummary");
    const read = await handed.call("clientSummary");
    expect(read.summary).toMatchObject({
      lead: "Comment votre site est construit et mis en ligne.",
      byKoklo: true,
      frozenAt: "2027-02-06T10:00:00.000Z",
      measures: [
        { unit: "choice", count: 8 },
        { unit: "requirement", count: 6 },
        { unit: "environment", count: 3 },
      ],
    });
    // The document read only: never the file, Koklo's reasons or the review.
    expect(read.document.items.map((item: Json) => item.section)).toContain("environments");
    expect(JSON.stringify(read)).not.toContain("proposedWhy");
  });
});
