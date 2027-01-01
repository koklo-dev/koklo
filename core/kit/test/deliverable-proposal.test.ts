import { describe, expect, it } from "vitest";
import {
  DELIVERABLE_RUN_STALE_MINUTES,
  defineDeliverable,
  defineDeliverableRuns,
  defineModule,
  deliverableRunsPrivacy,
  Invalid,
  type KitAgent,
  type KitDraftRequest,
  type KitSpecVersion,
  manifestIssues,
  type OperationContext,
  parseOperationInput,
  runParsedOperation,
  trusted,
  withAgent,
  z,
} from "../src/index.ts";
import { fakeContext } from "./helpers.ts";

/**
 * KO-1305: Koklo proposes a deliverable, in proportion. A test deliverable, `ledger`, stands for Data: a grouped list of
 * accounts (an account may name its parent, which must exist) and a flat list of notes.
 */

const PROJECT = "7d1d4c1e-4c1a-4f3e-9d61-2a9c7b1e5f00";
const runs = defineDeliverableRuns("ledger");

const engine = defineDeliverable({
  module: "ledger",
  deliverable: "data",
  sections: [
    { id: "accounts", kind: "list", title: "ledger.section.accounts", item: "ledger.account" },
    { id: "notes", kind: "list", title: "ledger.section.notes", item: "ledger.note", flat: true },
  ],
  items: [
    {
      kind: "ledger.account",
      unit: "table",
      summaryField: "role",
      input: z.object({
        title: z.string().min(1).max(120),
        role: z.string().max(500).default(""),
        parent: z.string().optional(),
      }),
      check: async (data, { key, keysOf }) => {
        if (data.parent === undefined || data.parent === key) return;
        if (!(await keysOf("ledger.account")).includes(String(data.parent))) {
          throw new Invalid({
            key: "ledger.error.noParent",
            message: `The parent ${String(data.parent)} does not exist`,
          });
        }
      },
    },
    { kind: "ledger.note", unit: "item", input: z.object({ title: z.string().min(1) }) },
  ],
  proposal: {
    runs,
    instructions: trusted`You propose the accounts of a ledger.`,
    sources: async () => ["# The idea\nA small ledger."],
    kinds: {
      "ledger.account": {
        properties: {
          title: { type: "string" },
          role: { type: "string" },
          parent: { type: "string" },
        },
        required: ["title", "role", "parent"],
        read: ({ parent, ...rest }) => ({ ...rest, ...(parent ? { parent } : {}) }),
      },
      "ledger.note": { properties: { title: { type: "string" } }, required: ["title"] },
    },
    limits: { notes: { essential: 2 } },
  },
});

// biome-ignore lint/suspicious/noExplicitAny: each test reads the shape its operation returns.
type Json = Record<string, any>;
type Row = Record<string, unknown> & { id: string; createdAt: Date };

/** An in-memory spec and runs table, with an agent that answers what each test gives it. */
function world(
  answers: Json[] = [],
  options: { versions?: KitSpecVersion[]; agent?: KitAgent | null; runs?: Row[] } = {},
) {
  const rows: { kind: string; key: string; data: Json; plannedFor: string | null }[] = [];
  const runRows: Row[] = options.runs ?? [];
  const asked: KitDraftRequest[] = [];
  const matches = (row: Row, where: Json = {}) =>
    Object.entries(where).every(([key, value]) => row[key] === value);
  const db: OperationContext["db"] = {
    select: (async (_table: unknown, query: Json = {}) =>
      runRows
        .filter((row) => matches(row, query.where))
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
        .slice(0, query.limit ?? 100)) as never,
    get: (async () => undefined) as never,
    insert: (async (_table: unknown, values: Json) => {
      const row = { ...values, id: `run-${runRows.length + 1}`, createdAt: new Date() } as Row;
      runRows.push(row);
      return row;
    }) as never,
    update: (async (_table: unknown, where: Json, changes: Json) => {
      const hit = runRows.filter((row) => matches(row, where));
      for (const row of hit) Object.assign(row, changes);
      return hit;
    }) as never,
    delete: async () => 0,
    transaction: (work) => work(db),
    unscoped: () => db,
    tryLock: async () => true,
  };
  const keyOf = (kind: string, data: Json) => (kind === "ledger.group" ? "groups" : data.id);
  const base = fakeContext({
    projectId: PROJECT,
    db,
    spec: {
      list: async (kind) =>
        rows
          .filter((row) => row.kind === kind)
          .map(({ key, data, plannedFor }) => ({ key, version: 1, data, plannedFor })),
      keys: async (kind) => rows.filter((row) => row.kind === kind).map((row) => row.key),
      versions: async () => options.versions ?? [{ number: "0.1.0", current: true, signed: false }],
      evolutions: async () => [],
      snapshot: async () => [],
      file: async () => null,
      lock: async () => undefined,
      write: async (change) => {
        if (change.op === "create") {
          const key = keyOf(change.kind, change.data);
          rows.push({
            kind: change.kind,
            key,
            data: { ...change.data },
            plannedFor: change.plannedFor ?? null,
          });
          return { key, version: 1 };
        }
        const row = rows.find((item) => item.kind === change.kind && item.key === change.key);
        if (row && change.op === "update") row.data = { ...change.data };
        return { key: change.key, version: 2 };
      },
    },
  });
  const agent: KitAgent = {
    propose: () => Promise.reject(new Error("not a card proposal")),
    draft: async (request) => {
      asked.push(request);
      const output = answers[asked.length - 1] ?? answers.at(-1) ?? {};
      return { status: "draft", output, depth: request.depth ?? "essential", notices: [] };
    },
  };
  const ctx = options.agent === null ? base : withAgent(base, options.agent ?? agent);
  const op = (name: string) => {
    const found = engine.operations.find((item) => item.id === `ledger.${name}`);
    if (!found) throw new Error(`no ledger.${name}`);
    return found;
  };
  /** Runs an operation as a door does: parse, prepare (outside the transaction), run. */
  const perform = async (name: string, input: Json = {}): Promise<Json> => {
    const operation = op(name);
    const parsed = await parseOperationInput(operation, { projectId: PROJECT, ...input } as never);
    const prepared = await operation.prepare?.({ input: parsed, ctx });
    return runParsedOperation(operation, parsed, ctx, prepared) as Promise<Json>;
  };
  return { rows, runRows, asked, perform, ctx };
}

const account = (id: string, group: string, parent = "") => ({
  id,
  group,
  why: `Because ${id}.`,
  title: id.toUpperCase(),
  role: `The ${id} account`,
  parent,
});

const answerOf = (accounts: Json[], notes: Json[] = [], leftOut: Json[] = []) => ({
  sections: {
    accounts: {
      groups: [
        { id: "money", title: "Money", description: "Where money goes" },
        { id: "people", title: "People", description: "Who pays" },
      ],
      items: accounts,
    },
    notes: { items: notes },
  },
  leftOut,
});

describe("a deliverable's proposal (KO-1305)", () => {
  it("generates ledger.propose (a write that asks Koklo) and ledger.proposal, and the module stays valid", () => {
    const ids = engine.operations.map((op) => [op.id, op.permission, op.effect]);
    expect(ids).toContainEqual(["ledger.propose", "ledger.write", "write"]);
    expect(ids).toContainEqual(["ledger.proposal", "ledger.read", "read"]);
    expect(engine.operations.find((op) => op.id === "ledger.propose")?.asksKoklo).toBe(true);
    const ledger = defineModule({
      id: "ledger",
      name: "Ledger",
      color: "#c2410c",
      spaces: ["product"],
      permissions: engine.permissions,
      operations: engine.operations,
      entities: engine.entities,
      tables: [runs],
      migrations: new URL("./migrations/", import.meta.url),
      privacy: deliverableRunsPrivacy(runs),
      review: engine.review,
      versionChanges: engine.versionChanges,
      framing: engine.framing,
    });
    expect(manifestIssues([ledger])).toEqual([]);
    expect(runs.name).toBe("ledger_runs");
  });

  it("hands Koklo a strict schema by section, the limits and the sources, with a document's budget", async () => {
    const { perform, asked } = world([answerOf([account("cash", "money")])]);
    await perform("propose", { instruction: "Sobre" });
    const [request] = asked;
    expect(request).toMatchObject({ module: "ledger", size: "document", request: "Sobre" });
    const schema = request?.schema as Json;
    expect(schema.required).toEqual(["sections", "leftOut"]);
    expect(schema.properties.sections.required).toEqual(["accounts", "notes"]);
    expect(schema.properties.sections.properties.accounts.required).toEqual(["groups", "items"]);
    expect(schema.properties.sections.properties.notes.required).toEqual(["items"]);
    expect(schema.properties.sections.properties.accounts.properties.items.items.required).toEqual([
      "id",
      "group",
      "why",
      "title",
      "role",
      "parent",
    ]);
    expect(request?.sources?.[0]).toContain("accounts: at most 8 items");
    expect(request?.sources?.[0]).toContain("notes: at most 2 items");
    expect(request?.sources).toContain("# The idea\nA small ledger.");
  });

  it("writes L'essentiel to review with Koklo's reasons, at most 8 a section, and lists the rest as left out", async () => {
    const accounts = Array.from({ length: 10 }, (_, index) =>
      account(`a${index + 1}`, index % 2 ? "money" : "people"),
    );
    const notes = ["n1", "n2", "n3"].map((id) => ({ id, why: "", title: id }));
    const { perform, rows, runRows } = world([
      answerOf(accounts, notes, [{ title: "Taxes", reason: "Later" }]),
    ]);
    const out = await perform("propose");
    expect(out.items).toHaveLength(10);
    expect(out.items.filter((item: Json) => item.section === "accounts")).toHaveLength(8);
    expect(out.run).toMatchObject({ state: "done", depth: "essential", total: 10, written: 10 });
    expect(out.run.leftOut).toEqual([
      { title: "Taxes", reason: "Later" },
      { title: "A9", reason: "Au-delà de l’essentiel : demandez « Complet » pour l’avoir." },
      { title: "A10", reason: "Au-delà de l’essentiel : demandez « Complet » pour l’avoir." },
      { title: "n3", reason: "Au-delà de l’essentiel : demandez « Complet » pour l’avoir." },
    ]);
    const a1 = rows.find((row) => row.key === "a1");
    expect(a1).toMatchObject({
      plannedFor: "0.1.0",
      data: {
        id: "a1",
        group: "people",
        title: "A1",
        proposedBy: "koklo",
        toReview: true,
        proposedWhy: "Because a1.",
        addedIn: "0.1.0",
      },
    });
    expect(a1?.data.parent).toBeUndefined();
    expect(rows.find((row) => row.kind === "ledger.group")?.data).toEqual({
      accounts: [
        { id: "money", title: "Money", description: "Where money goes" },
        { id: "people", title: "People", description: "Who pays" },
      ],
    });
    expect(runRows[0]).toMatchObject({ state: "done", requestedBy: "user-1", written: 10 });
    const overview = await perform("overview");
    expect(overview).toMatchObject({ items: 10, toReview: 10, proposable: true });
  });

  it("retries once when the checks refuse part of the answer, and leaves out what still fails", async () => {
    const broken = answerOf([account("cash", "money", "bank"), account("fees", "money", "cash")]);
    const fixed = answerOf([
      account("bank", "money"),
      account("cash", "money", "bank"),
      account("fees", "money", "ghost"),
    ]);
    const { perform, asked, rows } = world([broken, fixed]);
    const out = await perform("propose");
    expect(asked).toHaveLength(2);
    expect(asked[1]?.replaces).toContain("accounts.cash: The parent bank does not exist");
    // `fees` cites `cash`, refused in the first answer: it fell with it.
    expect(asked[1]?.replaces).toContain("accounts.fees");
    expect(out.items.map((item: Json) => item.id)).toEqual(["bank", "cash"]);
    expect(out.run.leftOut).toEqual([
      {
        title: "FEES",
        reason: "Ne passait pas les vérifications du livrable, même après une seconde tentative.",
      },
    ]);
    expect(rows.filter((row) => row.kind === "ledger.account").map((row) => row.key)).toEqual([
      "bank",
      "cash",
    ]);
  });

  it("keeps what the deliverable holds and proposes only what is missing", async () => {
    const { perform, rows, asked } = world([
      answerOf([account("cash", "money"), account("bank", "money")]),
    ]);
    rows.push({
      kind: "ledger.account",
      key: "cash",
      data: { id: "cash", title: "Cash (ours)" },
      plannedFor: "0.1.0",
    });
    const out = await perform("propose", { depth: "complete" });
    expect(asked[0]?.sources?.join("\n")).toContain("- cash: Cash (ours)");
    expect(out.items.map((item: Json) => item.id)).toEqual(["bank"]);
    expect(out.run.leftOut).toEqual([
      { title: "CASH", reason: "Déjà dans le livrable : il reste tel qu’il est." },
    ]);
    expect(rows.find((row) => row.key === "cash")?.data.title).toBe("Cash (ours)");
  });

  it("is refused while Koklo writes, and freezing waits; a run left writing too long no longer holds it", async () => {
    const writing = {
      id: "run-0",
      projectId: PROJECT,
      depth: "essential",
      state: "writing",
      written: 0,
      leftOut: [],
      createdAt: new Date(),
    };
    const { perform } = world([answerOf([account("cash", "money")])], { runs: [writing] });
    await expect(perform("propose")).rejects.toMatchObject({
      messageKey: "kit.deliverable.proposal.error.writing",
    });
    expect((await perform("framingState", { version: "0.1.0" })).writing).toBe(true);
    expect((await perform("proposal")).run).toMatchObject({ state: "writing", total: null });
    writing.createdAt = new Date(Date.now() - (DELIVERABLE_RUN_STALE_MINUTES + 1) * 60_000);
    expect((await perform("proposal")).run).toMatchObject({
      state: "failed",
      errorKey: "kit.deliverable.proposal.error.stalled",
    });
    expect((await perform("propose")).items).toHaveLength(1);
  });

  it("says why in Koklo's words when there is no AI, and leaves the deliverable as it was", async () => {
    const { perform, rows, runRows } = world([], { agent: null });
    await expect(perform("propose")).rejects.toMatchObject({
      messageKey: "kit.error.agentUnavailable",
    });
    expect(rows).toEqual([]);
    expect(runRows[0]).toMatchObject({ state: "failed", error: "kit.error.agentUnavailable" });
    expect((await perform("proposal")).run).toMatchObject({
      state: "failed",
      errorKey: "kit.error.agentUnavailable",
      error: expect.stringContaining("aucune IA"),
    });
  });

  it("writes nothing when the model refuses (a pasted key) or the version is settled", async () => {
    const refusing: KitAgent = {
      propose: () => Promise.reject(new Error("no")),
      draft: async () => ({ status: "refused", messageKey: "kit.agent.aiKeyRefused" }),
    };
    const refused = world([], { agent: refusing });
    await expect(refused.perform("propose")).rejects.toMatchObject({
      messageKey: "kit.agent.aiKeyRefused",
    });
    expect(refused.rows).toEqual([]);
    const signed = world([answerOf([account("cash", "money")])], {
      versions: [{ number: "0.1.0", current: true, signed: true }],
    });
    await expect(signed.perform("propose")).rejects.toMatchObject({
      messageKey: "kit.deliverable.error.signed",
    });
    expect(signed.runRows).toEqual([]);
  });

  it("takes what the caller wrote (Koklo's conversation, a local agent) without asking the model", async () => {
    const { perform, asked, rows } = world([], { agent: null });
    const out = await perform("propose", {
      proposal: {
        groups: [{ section: "accounts", title: "Money" }],
        items: [
          {
            section: "accounts",
            group: "money",
            why: "The idea says so.",
            data: { title: "Cash" },
          },
        ],
      },
    });
    expect(asked).toEqual([]);
    expect(out.items).toEqual([{ section: "accounts", id: "cash", title: "Cash", group: "money" }]);
    expect(rows.find((row) => row.key === "cash")?.data).toMatchObject({
      proposedBy: "user-1",
      toReview: true,
    });
  });
});
