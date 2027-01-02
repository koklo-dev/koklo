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
import { data } from "../koklo.module.ts";
import { SALON_DOMAINS, SALON_SUMMARY, SALON_TABLES } from "../src/demo/salon.ts";
import { PROJECT, world } from "./context.ts";

/**
 * KO-1307: Koklo writes the client's plain-language summary of the Data, the team changes it, and the client reads it
 * once a version holding the Data frozen is handed to her. The model is a fake here (the simulated AI is checked in
 * `@koklo/llm` and over Postgres in the API's tests).
 */

// biome-ignore lint/suspicious/noExplicitAny: each test reads the shape its operation returns.
type Json = Record<string, any>;

const HANDED: KitSpecVersion = {
  number: "0.1.0",
  state: "with_client",
  submitted: { at: "2027-02-07T09:00:00.000Z", by: "awa" },
  current: true,
  signed: false,
  deliverables: { data: "frozen" },
  deliverablesAt: { data: "2027-02-06T10:00:00.000Z" },
};

function salon(
  options: { versions?: KitSpecVersion[]; answer?: Json; permissions?: string[] } = {},
) {
  const w = world(options.permissions);
  w.add("data.group", { tables: SALON_DOMAINS.map((domain) => ({ ...domain })) });
  for (const table of SALON_TABLES) w.add("data.table", { ...table });
  const asked: KitDraftRequest[] = [];
  const agent: KitAgent = {
    propose: () => Promise.reject(new Error("not a card proposal")),
    draft: async (request) => {
      asked.push(request);
      return {
        status: "draft",
        output: options.answer ?? { lead: SALON_SUMMARY.lead, points: SALON_SUMMARY.points },
        depth: "essential",
        notices: [],
      };
    },
  };
  const base: OperationContext = {
    ...w.ctx,
    spec: {
      ...w.ctx.spec,
      versions: async () => options.versions ?? [{ number: "0.1.0", current: true, signed: false }],
    },
    call: (async (operation: string) => {
      if (operation === "projects.people") {
        return { clients: [{ name: "Marie Lefèvre", role: null }] };
      }
      throw new Error(`not wired: ${operation}`);
    }) as OperationContext["call"],
    people: {
      ...w.ctx.people,
      names: async (ids) => new Map(ids.map((id) => [id, id === "awa" ? "Awa" : id])),
    },
  };
  const ctx = withAgent(base, agent);
  return { ...w, asked, call: (name: string, input: Json = {}) => perform(ctx, name, input) };
}

/** Runs an operation as the platform does: its `prepare` (Koklo's call) first, then its `run`. */
async function perform(ctx: OperationContext, name: string, input: Json = {}): Promise<Json> {
  const operation = data.operations.find((op) => op.id === `data.${name}`) as
    | AnyOperation
    | undefined;
  if (!operation) throw new Error(`no data.${name}`);
  const parsed = await parseOperationInput(operation, { projectId: PROJECT, ...input } as never);
  const prepared = await operation.prepare?.({ input: parsed as never, ctx });
  return runParsedOperation(operation, parsed, ctx, prepared) as Promise<Json>;
}

describe("the client's summary of the Data (KO-1307)", () => {
  it("asks Koklo in plain words from the tables, and writes its points as Koklo's", async () => {
    const w = salon();
    expect((await w.call("summary")).summary).toBeNull();
    const out = await w.call("writeSummary");
    const [request] = w.asked;
    expect(request).toMatchObject({ module: "data", request: "" });
    expect(request?.sources?.[0]).toContain("Rendez-vous");
    expect(request?.sources?.[0]).toContain("telephone");
    const written = w.writes.at(-1);
    expect(written).toMatchObject({ op: "create", kind: "data.summary" });
    expect(written && "data" in written ? written.data.writtenBy : null).toBe("koklo");
    expect(out.summary.points.map((point: Json) => point.title)).toEqual([
      "Ce qui est gardé",
      "Ce qui ne l’est jamais",
      "Où",
      "Combien de temps",
    ]);
    expect(out).toMatchObject({ canWrite: true, hasContent: true, shown: false, client: "Marie" });
    expect(out.summary.byKoklo).toBe(true);
  });

  it("refuses to summarise an empty deliverable, and an answer of a single point", async () => {
    await expect(perform(world().ctx, "writeSummary")).rejects.toMatchObject({
      messageKey: "kit.deliverable.summary.error.empty",
    });
    const short = salon({
      answer: { lead: "Vos données.", points: [{ title: "Un", text: "Seul." }] },
    });
    await expect(short.call("writeSummary")).rejects.toMatchObject({
      messageKey: "kit.deliverable.summary.error.badAnswer",
    });
  });

  it("lets the team change it, then says the team wrote it", async () => {
    const w = salon();
    const first = await w.call("writeSummary");
    const out = await w.call("updateSummary", {
      lead: "Ce que le site garde sur vos clientes.",
      points: [{ title: "Ce qui est gardé", text: "Le nom et le téléphone." }],
      baseVersion: first.summary.version,
    });
    expect(out.summary).toMatchObject({
      byKoklo: false,
      writtenBy: "Awa",
      points: [{ title: "Ce qui est gardé" }],
    });
    await expect(
      w.call("updateSummary", {
        lead: "Trop tard.",
        points: [{ title: "Un", text: "Deux." }],
        baseVersion: first.summary.version,
      }),
    ).rejects.toMatchObject({ messageKey: "kit.error.editedMeanwhile" });
  });

  it("shows the client nothing until a version holding the Data frozen is handed to her", async () => {
    const before = salon({
      versions: [{ ...HANDED, deliverables: {} }],
      permissions: ["data.clientRead"],
    });
    await before.call("writeSummary").catch(() => undefined);
    expect(await before.call("clientSummary")).toEqual({
      summary: null,
      document: { sections: [], items: [] },
    });
    const handed = salon({ versions: [HANDED] });
    await handed.call("writeSummary");
    const read = await handed.call("clientSummary");
    expect(read.summary).toMatchObject({
      lead: SALON_SUMMARY.lead,
      byKoklo: true,
      frozenAt: "2027-02-06T10:00:00.000Z",
      measures: [
        { unit: "table", count: 12 },
        { unit: "field", count: 63 },
      ],
    });
    expect(read.summary.points).toHaveLength(4);
    // The document read only: the tables in her words, never the file or Koklo's reasons.
    const rdv = read.document.items.find((item: Json) => item.id === "rendez_vous");
    expect(rdv).toMatchObject({ section: "tables", title: "Rendez-vous", group: "reservations" });
    expect(rdv.sheet.rows.map((row: Json) => row.label)).toEqual(["Domaine", "Rôle", "Liée à"]);
    expect(JSON.stringify(read)).not.toContain("proposedWhy");
    expect((await handed.call("summary")).shown).toBe(true);
  });
});
