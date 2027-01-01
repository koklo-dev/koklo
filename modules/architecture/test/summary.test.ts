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
import { architecture } from "../koklo.module.ts";
import {
  SALON_COMPONENTS,
  SALON_DECISIONS,
  SALON_FLOWS,
  SALON_LAYERS,
  SALON_SUMMARY,
} from "../src/demo/salon.ts";
import { world } from "./context.ts";

/**
 * KO-1310: Koklo writes the client's plain-language summary of the architecture (the Kit's helper of KO-1307), and the
 * client reads it once a version holding the architecture frozen is handed to her. The model is a fake here.
 */

// biome-ignore lint/suspicious/noExplicitAny: each test reads the shape its operation returns.
type Json = Record<string, any>;

const HANDED: KitSpecVersion = {
  number: "0.1.0",
  state: "with_client",
  submitted: { at: "2027-02-07T09:00:00.000Z", by: "awa" },
  current: true,
  signed: false,
  deliverables: { architecture: "frozen" },
  deliverablesAt: { architecture: "2027-02-06T10:00:00.000Z" },
};

function salon(options: { versions?: KitSpecVersion[]; permissions?: string[] } = {}) {
  const w = world(options.permissions);
  const plain = (value: unknown) => JSON.parse(JSON.stringify(value));
  w.add("architecture.group", { components: plain(SALON_LAYERS) });
  for (const component of SALON_COMPONENTS) w.add("architecture.component", plain(component));
  for (const decision of SALON_DECISIONS) w.add("architecture.adr", plain(decision));
  for (const flow of SALON_FLOWS) w.add("architecture.flow", plain(flow));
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
  return { ...w, asked, call };
}

describe("the client's summary of the architecture (KO-1310)", () => {
  it("asks Koklo with the architecture's items as data, and writes its points as Koklo's", async () => {
    const w = salon();
    const out = await w.call("writeSummary");
    const [request] = w.asked;
    expect(request).toMatchObject({ module: "architecture", request: "" });
    const sources = (request?.sources ?? []).join("\n");
    expect(sources).toContain("Site de réservation");
    expect(sources).toContain("Rappel SMS la veille");
    expect(out.summary.points.map((point: Json) => point.title)).toEqual([
      "Deux portes, un seul site",
      "Une réservation, pas à pas",
      "Le rappel part tout seul",
      "Tout chez l’agence",
    ]);
  });

  it("shows the client `L’architecture` only once a version holding it frozen is handed to her", async () => {
    const before = salon({
      versions: [{ ...HANDED, deliverables: {} }],
      permissions: ["architecture.clientRead"],
    });
    expect(await before.call("clientSummary")).toEqual({
      summary: null,
      document: { sections: [], items: [] },
    });
    const handed = salon({ versions: [HANDED] });
    await handed.call("writeSummary");
    const read = await handed.call("clientSummary");
    expect(read.summary).toMatchObject({
      lead: "Comment votre site est découpé, et ce qui se passe quand une cliente réserve.",
      byKoklo: true,
      frozenAt: "2027-02-06T10:00:00.000Z",
      measures: [
        { unit: "component", count: 10 },
        { unit: "decision", count: 7 },
        { unit: "flow", count: 3 },
      ],
    });
    // The document read only: never the file, Koklo's reasons or the review.
    expect(read.document.items.map((item: Json) => item.section)).toContain("flows");
    expect(JSON.stringify(read)).not.toContain("proposedWhy");
  });
});
