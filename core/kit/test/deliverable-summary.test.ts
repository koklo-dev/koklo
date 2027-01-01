import { revealTrusted } from "@koklo/domain";
import { describe, expect, it } from "vitest";
import {
  type AnyOperation,
  clientSpace,
  clientVersionOf,
  defineDeliverable,
  defineModule,
  type KitAgent,
  type KitDraftRequest,
  type KitSpecChange,
  type KitSpecVersion,
  manifestIssues,
  type OperationContext,
  parseOperationInput,
  permissionsOfRole,
  runParsedOperation,
  trusted,
  withAgent,
} from "../src/index.ts";
import { fakeContext } from "./helpers.ts";

/**
 * KO-1307: a deliverable's plain-language summary for its client, declared with its `summary` section. A small test
 * deliverable, `ledger`, stands for Data, Technical and Architecture.
 */

const PROJECT = "7d1d4c1e-4c1a-4f3e-9d61-2a9c7b1e5f00";

// biome-ignore lint/suspicious/noExplicitAny: each test reads the shape its operation returns.
type Json = Record<string, any>;

const sections = [
  {
    id: "accounts",
    kind: "list",
    title: "ledger.section.accounts",
    item: "ledger.account",
    flat: true,
  },
  { id: "summary", kind: "summary", title: "ledger.section.summary" },
] as const;
const items = [
  {
    kind: "ledger.account",
    unit: "table",
    summaryField: "role",
    sheet: (data: Json) => [{ label: "ledger.sheet.role", value: String(data.role ?? "") }],
  },
] as const;

const engine = defineDeliverable({
  module: "ledger",
  deliverable: "data",
  sections: [...sections],
  items: [...items],
  summary: { instructions: trusted`The deliverable is the ledger.` },
});

const ledger = defineModule({
  id: "ledger",
  name: "Ledger",
  color: "#c2410c",
  spaces: ["product", "client"],
  permissions: engine.permissions,
  operations: engine.operations,
  entities: engine.entities,
  review: engine.review,
  versionChanges: engine.versionChanges,
  framing: engine.framing,
});

const HANDED: KitSpecVersion = {
  number: "0.1.0",
  state: "with_client",
  submitted: { at: "2027-02-07T09:00:00.000Z", by: "awa" },
  current: true,
  signed: false,
  deliverables: { data: "frozen" },
  deliverablesAt: { data: "2027-02-06T10:00:00.000Z" },
};

function world(versions: KitSpecVersion[] = [{ number: "0.1.0", current: true, signed: false }]) {
  const rows: {
    kind: string;
    key: string;
    version: number;
    data: Json;
    plannedFor: string | null;
  }[] = [];
  const writes: KitSpecChange[] = [];
  const asked: KitDraftRequest[] = [];
  const agent: KitAgent = {
    propose: () => Promise.reject(new Error("not a card proposal")),
    draft: async (request) => {
      asked.push(request);
      return {
        status: "draft",
        output: {
          lead: "  Ce que le registre garde.  ",
          points: [
            { title: "Gardé", text: "Les comptes." },
            { title: "Jamais", text: "Les cartes." },
          ],
        },
        depth: "essential",
        notices: [],
      };
    },
  };
  const ctx: OperationContext = withAgent(
    fakeContext({
      projectId: PROJECT,
      call: (async () => ({ clients: [{ name: "Marie Lefèvre", role: null }] })) as never,
      people: {
        names: async (ids) => new Map(ids.map((id) => [id, "Awa"])),
        organizationName: async () => "Atelier",
        notify: async () => 0,
      },
      spec: {
        list: async (kind) =>
          rows
            .filter((row) => row.kind === kind)
            .map(({ key, version, data, plannedFor }) => ({ key, version, data, plannedFor })),
        keys: async (kind) => rows.filter((row) => row.kind === kind).map((row) => row.key),
        versions: async () => versions,
        evolutions: async () => [],
        snapshot: async () => [],
        file: async () => null,
        lock: async () => undefined,
        write: async (change) => {
          writes.push(change);
          if (change.op === "create") {
            rows.push({
              kind: change.kind,
              key: "summary",
              version: 1,
              data: { ...change.data },
              plannedFor: null,
            });
            return { key: "summary", version: 1 };
          }
          const row = rows.find((item) => item.kind === change.kind && item.key === change.key);
          if (row && change.op === "update") {
            row.version += 1;
            row.data = { ...change.data };
          }
          return { key: change.key, version: row?.version ?? 1 };
        },
      },
    }),
    agent,
  );
  const add = (key: string, role: string) =>
    rows.push({
      kind: "ledger.account",
      key,
      version: 1,
      data: { id: key, title: key, role },
      plannedFor: "0.1.0",
    });
  const call = async (name: string, input: Json = {}): Promise<Json> => {
    const operation = engine.operations.find((op) => op.id === `ledger.${name}`) as AnyOperation;
    const parsed = await parseOperationInput(operation, { projectId: PROJECT, ...input } as never);
    const prepared = await operation.prepare?.({ input: parsed as never, ctx });
    return runParsedOperation(operation, parsed, ctx, prepared) as Promise<Json>;
  };
  return { add, call, asked, writes };
}

describe("a deliverable's summary for its client (KO-1307)", () => {
  it("generates the four operations, the client's permission and the summary's kind, in a valid module", () => {
    expect(
      engine.operations
        .filter((op) => /summary/i.test(op.id) && op.id !== "ledger.reviewSummary")
        .map((op) => [op.id, op.permission, op.effect, op.asksKoklo ?? false]),
    ).toEqual([
      ["ledger.summary", "ledger.read", "read", false],
      ["ledger.writeSummary", "ledger.write", "write", true],
      ["ledger.updateSummary", "ledger.write", "write", false],
      ["ledger.clientSummary", "ledger.clientRead", "read", false],
    ]);
    expect(engine.permissions).toEqual(["ledger.read", "ledger.write", "ledger.clientRead"]);
    expect(engine.entities.map((entity) => entity.kind)).toContain("ledger.summary");
    expect(manifestIssues([ledger])).toEqual([]);
    // The client's roles hold the summary's read of any module, never the team's read of the engine's deliverables.
    for (const role of clientSpace.roles) {
      expect(permissionsOfRole(role, ["data.read", "data.clientRead", "data.write"])).toEqual([
        "data.clientRead",
      ]);
    }
  });

  it("refuses a summary section without the summary, and the summary without its section", () => {
    expect(() =>
      defineDeliverable({
        module: "ledger",
        deliverable: "data",
        sections: [...sections],
        items: [...items],
      }),
    ).toThrow(/summary section needs/);
    expect(() =>
      defineDeliverable({
        module: "ledger",
        deliverable: "data",
        sections: [sections[0]],
        items: [...items],
        summary: { instructions: trusted`x` },
      }),
    ).toThrow(/needs a summary section/);
  });

  it("asks Koklo in plain words with the module's instructions and the deliverable as data, then writes it as Koklo's", async () => {
    const w = world();
    w.add("comptes", "Un compte du registre");
    const out = await w.call("writeSummary", { instruction: "plus court" });
    const [request] = w.asked;
    const instructions = revealTrusted(request?.instructions as never);
    expect(instructions).toContain("You write the plain-language summary of one deliverable");
    expect(instructions).toContain("never a technical term");
    expect(instructions).toContain("The deliverable is the ledger.");
    expect(request).toMatchObject({ module: "ledger", request: "plus court" });
    expect(request?.sources?.[0]).toContain("- comptes (");
    expect(request?.sources?.[0]).toContain("Un compte du registre");
    expect(w.writes.at(-1)).toMatchObject({
      op: "create",
      kind: "ledger.summary",
      data: { lead: "Ce que le registre garde.", writtenBy: "koklo" },
    });
    expect(out).toMatchObject({ canWrite: true, hasContent: true, shown: false, client: "Marie" });
  });

  it("takes the summary an agent passes, and the team's change, said as theirs", async () => {
    const w = world();
    w.add("comptes", "Un compte");
    const passed = await w.call("writeSummary", {
      summary: {
        lead: "Le registre.",
        points: [
          { title: "A", text: "a" },
          { title: "B", text: "b" },
        ],
      },
    });
    expect(w.asked).toEqual([]);
    expect(passed.summary).toMatchObject({ byKoklo: false, writtenBy: "Awa" });
    const changed = await w.call("updateSummary", {
      lead: "Le registre, en bref.",
      points: [{ title: "A", text: "a" }],
      baseVersion: passed.summary.version,
    });
    expect(changed.summary).toMatchObject({
      lead: "Le registre, en bref.",
      byKoklo: false,
      version: 2,
    });
    await expect(
      w.call("updateSummary", { lead: "", points: [], baseVersion: 2 }),
    ).rejects.toMatchObject({ messageKey: "kit.deliverable.summary.error.invalid" });
  });

  it("gives the client the summary and the document only once a version holding it frozen is handed to her", async () => {
    const before = world([{ ...HANDED, deliverables: {} }]);
    before.add("comptes", "Un compte");
    await before.call("writeSummary");
    expect((await before.call("clientSummary")).summary).toBeNull();
    const handed = world([HANDED]);
    handed.add("comptes", "Un compte");
    await handed.call("writeSummary");
    const read = await handed.call("clientSummary");
    expect(read.summary).toMatchObject({
      byKoklo: true,
      frozenAt: "2027-02-06T10:00:00.000Z",
      measures: [{ unit: "table", count: 1 }],
    });
    expect(read.document.items).toEqual([
      expect.objectContaining({ id: "comptes", section: "accounts", summary: "Un compte" }),
    ]);
  });

  it("reads the version she was handed as the Functional spec does", () => {
    const framing: KitSpecVersion = {
      number: "0.2.0",
      state: "framing",
      current: true,
      signed: false,
    };
    const signed: KitSpecVersion = { ...HANDED, state: "validated", signed: true, current: false };
    expect(clientVersionOf([])).toBeNull();
    expect(clientVersionOf([{ ...HANDED, submitted: null }])).toBeNull();
    expect(clientVersionOf([signed, framing])?.number).toBe("0.1.0");
    expect(clientVersionOf([{ ...HANDED, state: "framing" }])).toBeNull();
  });
});
