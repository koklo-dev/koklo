import { describe, expect, it } from "vitest";
import {
  Conflict,
  DELIVERABLE_NO_GROUP,
  DELIVERABLE_PAGE_SIZE,
  defineDeliverable,
  defineModule,
  deliverableRoutes,
  framingStateInput,
  framingStateOutput,
  Invalid,
  type KitSpecChange,
  type KitSpecVersion,
  manifestIssues,
  NotFound,
  type OperationContext,
  runOperation,
  versionDiffInput,
  z,
} from "../src/index.ts";
import { fakeContext } from "./helpers.ts";

/**
 * KO-1302: a deliverable declared once. A small test deliverable, `ledger`, stands for Data, Technical and
 * Architecture (KO-1304 and after): a grouped list of accounts (each with lines, counted as fields), a flat list of
 * notes, and a diagram.
 */

const PROJECT = "7d1d4c1e-4c1a-4f3e-9d61-2a9c7b1e5f00";

const engine = defineDeliverable({
  module: "ledger",
  deliverable: "data",
  sections: [
    { id: "accounts", kind: "list", title: "ledger.section.accounts", item: "ledger.account" },
    { id: "notes", kind: "list", title: "ledger.section.notes", item: "ledger.note", flat: true },
    { id: "diagram", kind: "diagram", title: "ledger.section.diagram", item: "ledger.account" },
  ],
  items: [
    {
      kind: "ledger.account",
      unit: "table",
      summaryField: "role",
      input: z.object({
        title: z.string().min(1).max(120),
        role: z.string().max(500).default(""),
        lines: z.array(z.object({ name: z.string(), type: z.string() })).default([]),
        parent: z.string().optional(),
      }),
      // An account's parent must be another account that exists (as a Data field's reference, KO-1304).
      check: async (data, { key, keysOf }) => {
        if (data.parent === undefined || data.parent === key) return;
        if (!(await keysOf("ledger.account")).includes(String(data.parent))) {
          throw new Invalid({
            key: "ledger.error.noParent",
            params: { parent: String(data.parent) },
          });
        }
      },
      sheet: (data) => [{ label: "ledger.sheet.role", value: String(data.role ?? "") }],
      table: (data) => ({
        columns: ["ledger.column.name", "ledger.column.type"],
        rows: ((data.lines as { name: string; type: string }[] | undefined) ?? []).map((line) => [
          line.name,
          line.type,
        ]),
      }),
      measures: [
        { unit: "field", count: (data) => (data.lines as unknown[] | undefined)?.length ?? 0 },
      ],
      cells: (data) => [`${(data.lines as unknown[] | undefined)?.length ?? 0} lines`],
    },
    { kind: "ledger.note", unit: "item" },
  ],
});

const ledger = defineModule({
  id: "ledger",
  name: "Ledger",
  color: "#c2410c",
  spaces: ["product"],
  permissions: engine.permissions,
  operations: engine.operations,
  entities: engine.entities,
  review: engine.review,
  versionChanges: engine.versionChanges,
  framing: engine.framing,
});

// biome-ignore lint/suspicious/noExplicitAny: each test reads the shape its operation returns.
type Json = Record<string, any>;

interface Row {
  kind: string;
  key: string;
  version: number;
  data: Record<string, unknown>;
  plannedFor: string | null;
  deleted?: boolean;
}

/** An in-memory spec: what `ctx.spec` gives a module, with versions, keys, writes, snapshots and the lock. */
function world(
  versions: KitSpecVersion[] = [{ number: "0.1.0", current: true, signed: false }],
  options: { can?: boolean } = {},
) {
  const rows: Row[] = [];
  const snapshots = new Map<
    string,
    { kind: string; key: string; data: Record<string, unknown> }[]
  >();
  const writes: KitSpecChange[] = [];
  const evolutions: {
    kind: string;
    key: string;
    version: string;
    data: Record<string, unknown>;
    revision: number;
  }[] = [];
  let locks = 0;
  const keyOf = (kind: string, data: Record<string, unknown>) =>
    kind === "ledger.group" ? "groups" : String(data.id);
  const ctx: OperationContext = fakeContext({
    projectId: PROJECT,
    can: async () => options.can ?? true,
    t: ((key: string) => `t(${key})`) as unknown as OperationContext["t"],
    spec: {
      list: async (kind) =>
        rows
          .filter((row) => row.kind === kind && !row.deleted)
          .sort((a, b) => a.key.localeCompare(b.key))
          .map(({ key, version, data, plannedFor }) => ({ key, version, data, plannedFor })),
      keys: async (kind) => rows.filter((row) => row.kind === kind).map((row) => row.key),
      versions: async () => versions,
      evolutions: async (kind) =>
        evolutions
          .filter((row) => row.kind === kind)
          .map(({ kind: _, ...row }) => ({ ...row, baseVersion: 1, updatedAt: "" })),
      snapshot: async (kind, number) =>
        (snapshots.get(number) ?? [])
          .filter((entry) => entry.kind === kind)
          .map(({ key, data }) => ({ key, data, fingerprint: `fp-${key}` })),
      file: async (kind, key) => {
        const row = rows.find((item) => item.kind === kind && item.key === key && !item.deleted);
        return row ? { path: `${kind}/${key}.yaml`, content: JSON.stringify(row.data) } : null;
      },
      lock: async () => {
        locks += 1;
      },
      write: async (change) => {
        writes.push(change);
        if (change.op === "create") {
          const key = keyOf(change.kind, change.data);
          if (rows.some((row) => row.kind === change.kind && row.key === key && !row.deleted)) {
            throw new Conflict({ key: "kit.error.alreadyExists" });
          }
          rows.push({
            kind: change.kind,
            key,
            version: 1,
            data: { ...change.data },
            plannedFor: change.plannedFor ?? null,
          });
          return { key, version: 1 };
        }
        if (change.op === "update" && change.evolution !== undefined) {
          const planned = evolutions.find(
            (item) =>
              item.kind === change.kind &&
              item.key === change.key &&
              item.version === change.evolution,
          );
          if ((planned?.revision ?? 0) !== change.baseVersion)
            throw new Conflict({ key: "kit.error.editedMeanwhile" });
          if (planned) {
            planned.revision += 1;
            planned.data = { ...change.data };
            return { key: change.key, version: planned.revision };
          }
          evolutions.push({
            kind: change.kind,
            key: change.key,
            version: change.evolution,
            data: { ...change.data },
            revision: 1,
          });
          return { key: change.key, version: 1 };
        }
        const row = rows.find(
          (item) => item.kind === change.kind && item.key === change.key && !item.deleted,
        );
        if (!row) throw new NotFound({ message: "missing" });
        if (row.version !== change.baseVersion)
          throw new Conflict({ key: "kit.error.editedMeanwhile" });
        row.version += 1;
        if (change.op === "delete") row.deleted = true;
        else {
          row.data = { ...change.data };
          if (change.plannedFor !== undefined) row.plannedFor = change.plannedFor;
        }
        return { key: row.key, version: row.version };
      },
    },
  });
  const add = (
    kind: string,
    data: Record<string, unknown>,
    plannedFor: string | null = "0.1.0",
  ) => {
    rows.push({ kind, key: keyOf(kind, data), version: 1, data, plannedFor });
  };
  const call = <T = Json>(name: string, input: Record<string, unknown> = {}) => {
    const operation = engine.operations.find((op) => op.id === `ledger.${name}`);
    if (!operation) throw new Error(`no ledger.${name}`);
    return runOperation(operation, { projectId: PROJECT, ...input } as never, ctx) as Promise<T>;
  };
  return { ctx, rows, add, call, writes, snapshots, evolutions, locks: () => locks };
}

const lines = (count: number) =>
  Array.from({ length: count }, (_, index) => ({ name: `f${index + 1}`, type: "text" }));

describe("defineDeliverable (KO-1302)", () => {
  it("generates every operation with the module's read and write, and the three participations", () => {
    expect(engine.operations.map((op) => [op.id, op.permission, op.effect])).toEqual([
      ["ledger.overview", "ledger.read", "read"],
      ["ledger.groups", "ledger.read", "read"],
      ["ledger.items", "ledger.read", "read"],
      ["ledger.item", "ledger.read", "read"],
      ["ledger.createItem", "ledger.write", "write"],
      ["ledger.updateItem", "ledger.write", "write"],
      ["ledger.moveItem", "ledger.write", "write"],
      ["ledger.deleteItem", "ledger.write", "write"],
      ["ledger.createGroup", "ledger.write", "write"],
      ["ledger.updateGroup", "ledger.write", "write"],
      ["ledger.deleteGroup", "ledger.write", "write"],
      ["ledger.reviewSummary", "ledger.read", "read"],
      ["ledger.reviewGroups", "ledger.read", "read"],
      ["ledger.acceptGroup", "ledger.write", "write"],
      ["ledger.reviewProposal", "ledger.read", "read"],
      ["ledger.acceptProposed", "ledger.write", "write"],
      ["ledger.dismissProposed", "ledger.write", "write"],
      ["ledger.diff", "ledger.read", "read"],
      ["ledger.framingState", "ledger.read", "read"],
    ]);
    expect(engine.permissions).toEqual(["ledger.read", "ledger.write"]);
    expect(engine.entities.map((entity) => entity.kind)).toEqual([
      "ledger.group",
      "ledger.account",
      "ledger.note",
    ]);
    expect(engine.review).toMatchObject({ deliverable: "data", summary: "ledger.reviewSummary" });
    expect(engine.versionChanges).toEqual({ deliverable: "data", diff: "ledger.diff" });
    expect(engine.framing).toEqual({
      deliverable: "data",
      state: "ledger.framingState",
      items: [
        { kind: "ledger.account", open: "/accounts/{group}/{key}" },
        { kind: "ledger.note", open: "/notes/{group}/{key}" },
      ],
      app: "ledger",
    });
    const diff = engine.operations.find((op) => op.id === "ledger.diff");
    expect(diff?.input).toBe(versionDiffInput);
    const framing = engine.operations.find((op) => op.id === "ledger.framingState");
    expect([framing?.input, framing?.output]).toEqual([framingStateInput, framingStateOutput]);
    // A module spreading it passes the startup checks, logs included; it declares no validation.
    expect(manifestIssues([ledger])).toEqual([]);
    expect("validation" in ledger).toBe(false);
  });

  it("refuses the kinds kept for sprint 15 and a list without its item", () => {
    const base = { module: "bad", deliverable: "security", items: [] } as const;
    expect(() =>
      defineDeliverable({
        ...base,
        sections: [{ id: "rights", kind: "matrix", title: "bad.rights" }],
      }),
    ).toThrow(/kept for sprint 15/);
    expect(() =>
      defineDeliverable({ ...base, sections: [{ id: "rows", kind: "list", title: "bad.rows" }] }),
    ).toThrow(/must name one of the deliverable's items/);
  });

  it("checks the framing participation like the others", () => {
    const handmade = defineModule({
      ...ledger,
      operations: ledger.operations.filter((op) => op.id !== "ledger.framingState"),
    });
    expect(manifestIssues([handmade])).toEqual([
      "Module ledger takes part in the framing with ledger.framingState, which is not one of its operations.",
    ]);
    const copy = defineDeliverable({
      module: "ledger-copy",
      deliverable: "data",
      sections: [],
      items: [],
    });
    const twin = defineModule({
      id: "ledger-copy",
      name: "Ledger copy",
      color: "#c2410c",
      spaces: ["product"],
      permissions: copy.permissions,
      operations: copy.operations,
      framing: copy.framing,
    });
    expect(manifestIssues([ledger, twin])).toEqual([
      "Modules ledger and ledger-copy both take part in the framing for the deliverable data.",
    ]);
  });

  it("writes groups and items, lists them 8 a page, and finds them by their words", async () => {
    const w = world();
    const group = await w.call<Json>("createGroup", { section: "accounts", title: "Réservations" });
    expect(group.group).toEqual({ id: "reservations", title: "Réservations", description: "" });
    await w.call("createGroup", {
      section: "accounts",
      title: "Clients",
      description: "Who books",
    });
    for (let index = 1; index <= 9; index += 1) {
      await w.call("createItem", {
        section: "accounts",
        group: "reservations",
        data: { title: `Compte ${index}`, lines: lines(2) },
      });
    }
    expect(w.locks()).toBe(11);
    const created = w.rows.find((row) => row.key === "compte_1");
    expect(created).toMatchObject({
      plannedFor: "0.1.0",
      data: { group: "reservations", addedIn: "0.1.0" },
    });

    const groups = await w.call<Json>("groups", { section: "accounts" });
    expect(groups.groups.map((item: Json) => [item.id, item.count])).toEqual([
      ["reservations", 9],
      ["clients", 0],
    ]);
    const page2 = await w.call<Json>("items", {
      section: "accounts",
      group: "reservations",
      page: 2,
    });
    expect(page2).toMatchObject({ total: 9, page: 2, pageSize: DELIVERABLE_PAGE_SIZE });
    expect(page2.items.map((item: Json) => item.id)).toEqual(["compte_9"]);
    // Each row brings the other cells its kind gives the section's list.
    expect(page2.items[0].cells).toEqual(["2 lines"]);
    const found = await w.call<Json>("items", { section: "accounts", query: "compte 3" });
    expect(found.items.map((item: Json) => item.id)).toEqual(["compte_3"]);

    const item = await w.call<Json>("item", { section: "accounts", id: "compte_1" });
    expect(item.item).toMatchObject({ title: "Compte 1", group: "reservations", state: "written" });
    expect(item.sheet.table.rows).toEqual([
      ["f1", "text"],
      ["f2", "text"],
    ]);
    expect(item.file.path).toBe("ledger.account/compte_1.yaml");

    // A flat section has no groups: its items come straight.
    await w.call("createItem", { section: "notes", id: "hello", data: { title: "Hello" } });
    const notes = await w.call<Json>("items", { section: "notes" });
    expect(notes.items.map((note: Json) => [note.id, note.group, note.cells])).toEqual([
      ["hello", null, []],
    ]);
    await expect(w.call("createGroup", { section: "notes", title: "X" })).rejects.toMatchObject({
      messageKey: "kit.deliverable.error.flatSection",
    });
    await expect(
      w.call("createItem", { section: "accounts", group: "nope", data: { title: "X" } }),
    ).rejects.toMatchObject({ messageKey: "kit.deliverable.error.noGroup" });
    // What the item's own schema refuses is refused field by field, before the codec.
    await expect(
      w.call("createItem", { section: "accounts", data: { title: "" } }),
    ).rejects.toMatchObject({
      messageKey: "kit.error.invalidInput",
      params: { fields: "data.title" },
    });
  });

  it("changes, moves and deletes items, keeping the review envelope", async () => {
    const w = world([
      { number: "0.1.0", current: true, signed: false },
      { number: "0.2.0", current: false, signed: false },
    ]);
    await w.call("createGroup", { section: "accounts", title: "A" });
    await w.call("createGroup", { section: "accounts", title: "B" });
    w.add("ledger.account", {
      id: "rdv",
      group: "a",
      title: "Rendez-vous",
      role: "",
      lines: [],
      proposedBy: "koklo",
      toReview: true,
      proposedWhy: "Booking needs it",
    });
    const updated = await w.call<Json>("updateItem", {
      section: "accounts",
      id: "rdv",
      baseVersion: 1,
      data: { role: "Un créneau réservé", toReview: false },
    });
    expect(updated.item).toMatchObject({ summary: "Un créneau réservé", state: "to_review" });
    expect(w.rows.find((row) => row.key === "rdv")?.data).toMatchObject({
      proposedBy: "koklo",
      toReview: true,
      group: "a",
    });
    await expect(
      w.call("updateItem", { section: "accounts", id: "rdv", baseVersion: 1, data: {} }),
    ).rejects.toBeInstanceOf(Conflict);
    const moved = await w.call<Json>("moveItem", {
      section: "accounts",
      id: "rdv",
      baseVersion: 2,
      group: "b",
      plannedFor: "v0.2.0",
    });
    expect(moved.item).toMatchObject({ group: "b", plannedFor: "0.2.0" });
    await expect(w.call("deleteGroup", { section: "accounts", group: "b" })).rejects.toMatchObject({
      messageKey: "kit.deliverable.error.groupNotEmpty",
      params: { count: 1 },
    });
    await w.call("updateGroup", { section: "accounts", group: "b", title: "Bé", position: 1 });
    expect(
      (await w.call<Json>("groups", { section: "accounts" })).groups.map((g: Json) => g.title),
    ).toEqual(["Bé", "A"]);
    const deleted = await w.call<Json>("deleteItem", {
      section: "accounts",
      id: "rdv",
      baseVersion: 3,
    });
    expect(deleted).toEqual({ id: "rdv", title: "Rendez-vous" });
    await w.call("deleteGroup", { section: "accounts", group: "b" });
    expect((await w.call<Json>("groups", { section: "accounts" })).groups).toHaveLength(1);
  });

  it("refuses writes in a signed version, and where the deliverable is frozen or set aside", async () => {
    const frozen = world([
      { number: "0.1.0", current: true, signed: false, deliverables: { data: "frozen" } },
    ]);
    await expect(
      frozen.call("createItem", { section: "notes", data: { title: "X" } }),
    ).rejects.toMatchObject({
      messageKey: "kit.deliverable.error.frozen",
      params: { version: "0.1.0" },
    });
    const dismissed = world([
      { number: "0.1.0", current: true, signed: false, deliverables: { data: "dismissed" } },
    ]);
    await expect(
      dismissed.call("createItem", { section: "notes", data: { title: "X" } }),
    ).rejects.toMatchObject({ messageKey: "kit.deliverable.error.dismissed" });
    const signed = world([
      { number: "0.1.0", current: false, signed: true },
      { number: "0.2.0", current: true, signed: false },
    ]);
    signed.add("ledger.note", { id: "old", title: "Old" });
    await expect(
      signed.call("updateItem", {
        section: "notes",
        id: "old",
        baseVersion: 1,
        data: { title: "New" },
      }),
    ).rejects.toBeInstanceOf(Invalid);
    const overview = await frozen.call<Json>("overview");
    expect(overview).toMatchObject({ state: "frozen", canWrite: false });
  });

  it("tells the Framing folder where it stands: 6 tables and 31 fields, 2 to review", async () => {
    const w = world();
    const counts = [5, 5, 5, 5, 5, 6];
    for (const [index, count] of counts.entries()) {
      w.add("ledger.account", {
        id: `t${index + 1}`,
        title: `Table ${index + 1}`,
        role: "",
        lines: lines(count),
        ...(index < 2 ? { proposedBy: "koklo", toReview: true } : {}),
      });
    }
    // What is planned for another version does not count for this one.
    w.add("ledger.account", { id: "later", title: "Later", role: "", lines: lines(3) }, null);
    const state = await w.call<Json>("framingState", { version: "v0.1.0" });
    expect(state).toEqual({
      version: "0.1.0",
      started: true,
      items: 6,
      toReview: 2,
      writing: false,
      measures: [
        { unit: "table", count: 6 },
        { unit: "field", count: 31 },
      ],
    });
    const empty = await world().call<Json>("framingState", { version: "0.1.0" });
    expect(empty).toMatchObject({ started: false, items: 0, measures: [] });
    // A group before any item is already a start.
    const grouped = world();
    await grouped.call("createGroup", { section: "accounts", title: "A" });
    expect(await grouped.call<Json>("framingState", { version: "0.1.0" })).toMatchObject({
      started: true,
    });
    // Koklo writing it, as the module says.
    const writing = defineDeliverable({
      module: "busy",
      deliverable: "technical",
      sections: [],
      items: [],
      writing: async () => true,
    });
    const op = writing.operations.find((item) => item.id === "busy.framingState");
    expect(
      await runOperation(op as never, { projectId: PROJECT, version: "0.1.0" } as never, w.ctx),
    ).toMatchObject({
      writing: true,
    });
  });

  it("takes part in the Review: counts, groups, one proposal with its sheet, accept and set aside", async () => {
    const w = world([
      { number: "0.1.0", current: true, signed: false },
      { number: "0.2.0", current: false, signed: false },
    ]);
    await w.call("createGroup", { section: "accounts", title: "Réservations" });
    const proposed = (id: string, extra: Record<string, unknown> = {}) =>
      w.add("ledger.account", {
        id,
        group: "reservations",
        title: id.toUpperCase(),
        role: "",
        lines: lines(1),
        proposedBy: "koklo",
        toReview: true,
        proposedWhy: "Because",
        ...extra,
      });
    proposed("a");
    proposed("b");
    proposed("c");
    w.add("ledger.note", { id: "n", title: "Note", proposedBy: "koklo", toReview: true });
    w.add("ledger.note", { id: "mine", title: "Mine" });

    expect(await w.call<Json>("reviewSummary")).toEqual({
      version: "0.1.0",
      toReview: 4,
      reviewed: 0,
      total: 4,
      proposedAt: null,
    });
    const groups = await w.call<Json>("reviewGroups", { group: "accounts/reservations" });
    expect(groups.groups.map((group: Json) => [group.id, group.title, group.toReview])).toEqual([
      ["accounts/reservations", "Réservations", 3],
      ["notes", "t(ledger.section.notes)", 1],
    ]);
    expect(groups.items.map((item: Json) => [item.id, item.state, item.reason])).toEqual([
      ["accounts.a", "to_review", "Because"],
      ["accounts.b", "to_review", "Because"],
      ["accounts.c", "to_review", "Because"],
    ]);

    const one = await w.call<Json>("reviewProposal", { proposal: "accounts.b" });
    expect(one.proposal).toMatchObject({ id: "accounts.b", title: "B", baseVersion: 1 });
    expect(one.proposal.criteria).toBeUndefined();
    expect(one.proposal.sheet.table.rows).toEqual([["f1", "text"]]);
    // The sheet in the reader's words, and where the item is changed (KO-1306).
    expect(one.proposal.sheet.rows).toEqual([{ label: "t(ledger.sheet.role)", value: "" }]);
    expect(one.proposal.sheet.table.columns).toEqual([
      "t(ledger.column.name)",
      "t(ledger.column.type)",
    ]);
    expect(one.proposal.open).toEqual({ app: "ledger", path: "/accounts/reservations/b" });
    expect(one.siblings.map((sibling: Json) => sibling.id)).toEqual([
      "accounts.a",
      "accounts.b",
      "accounts.c",
    ]);

    const modified = await w.call<Json>("acceptProposed", {
      proposal: "accounts.b",
      baseVersion: 1,
      title: "Bookings",
      plannedFor: "0.2.0",
    });
    expect(modified).toMatchObject({
      reviewed: "modified",
      title: "Bookings",
      plannedFor: "0.2.0",
    });
    expect(w.rows.find((row) => row.key === "b")?.data).toMatchObject({
      reviewed: "modified",
      title: "Bookings",
    });
    expect(w.rows.find((row) => row.key === "b")?.data.toReview).toBeUndefined();

    const dismissed = await w.call<Json>("dismissProposed", {
      proposal: "accounts.c",
      baseVersion: 1,
    });
    expect(dismissed).toEqual({ id: "accounts.c", title: "C", group: "Réservations" });

    const accepted = await w.call<Json>("acceptGroup", { group: "accounts/reservations" });
    expect(accepted).toEqual({ group: "Réservations", accepted: 1 });
    expect(await w.call<Json>("reviewSummary")).toMatchObject({
      toReview: 1,
      reviewed: 1,
      total: 2,
    });
    await expect(w.call("reviewProposal", { proposal: "accounts.mine" })).rejects.toBeInstanceOf(
      NotFound,
    );
  });

  it("gives its part of the changes of a version: new, modified and retired items, a signed one as signed", async () => {
    const w = world([
      { number: "0.1.0", current: false, signed: true },
      { number: "0.2.0", current: true, signed: false },
    ]);
    await w.call("createGroup", { section: "accounts", title: "Réservations" });
    w.snapshots.set("0.1.0", [
      {
        kind: "ledger.account",
        key: "kept",
        data: { id: "kept", group: "reservations", title: "Kept", role: "", lines: lines(1) },
      },
      {
        kind: "ledger.account",
        key: "gone",
        data: { id: "gone", title: "Gone", role: "", lines: [] },
      },
      { kind: "ledger.note", key: "same", data: { id: "same", title: "Same" } },
    ]);
    w.add(
      "ledger.account",
      { id: "kept", group: "reservations", title: "Kept", role: "", lines: lines(2) },
      "0.1.0",
    );
    w.add("ledger.note", { id: "same", title: "Same" }, "0.1.0");
    w.add("ledger.account", { id: "fresh", title: "Fresh", role: "", lines: lines(1) }, "0.2.0");
    const diff = await w.call<Json>("diff", { from: "0.1.0", to: "v0.2.0" });
    expect(diff.from).toBe("0.1.0");
    expect(diff.changes.map((change: Json) => [change.id, change.change, change.part.id])).toEqual([
      ["kept", "modified", "reservations"],
      ["fresh", "new", "accounts"],
      ["gone", "retired", "accounts"],
    ]);
    const kept = diff.changes[0];
    expect(kept.what).toEqual({ unit: "line", changed: 1, of: 3, fields: ["content"] });
    expect(kept.after.map((line: Json) => line.mark)).toEqual(["same", "same", "added"]);
    expect(kept.open).toEqual({ app: "ledger", path: "/accounts/reservations/kept" });
    // Its lines in the reader's words: the sheet's rows labelled, then the table's rows.
    expect(kept.after.map((line: Json) => line.text)).toEqual([
      "t(kit.deliverable.line)",
      "f1 · text",
      "f2 · text",
    ]);
  });

  it("plans a change of a frozen item for a later version, which the diff compares (KO-1306)", async () => {
    const w = world([
      {
        number: "0.1.0",
        current: true,
        signed: false,
        deliverables: { data: "frozen" },
      },
      { number: "0.2.0", current: false, signed: false },
    ]);
    w.add("ledger.account", { id: "kept", title: "Kept", role: "", lines: lines(2) }, "0.1.0");
    // In its own version the item is frozen: it changes only for a later one.
    await expect(
      w.call("updateItem", { section: "accounts", id: "kept", baseVersion: 1, data: {} }),
    ).rejects.toMatchObject({ messageKey: "kit.deliverable.error.frozen" });
    await expect(
      w.call("updateItem", {
        section: "accounts",
        id: "kept",
        baseVersion: 0,
        forVersion: "0.3.0",
        data: { lines: lines(3) },
      }),
    ).rejects.toMatchObject({ messageKey: "kit.deliverable.error.laterVersion" });
    const planned = await w.call<Json>("updateItem", {
      section: "accounts",
      id: "kept",
      baseVersion: 0,
      forVersion: "v0.2.0",
      data: { lines: lines(3) },
    });
    expect(planned.planned).toEqual({ version: "0.2.0", revision: 1 });
    expect(w.rows.find((row) => row.key === "kept")?.data.lines).toEqual(lines(2));
    const read = await w.call<Json>("item", { section: "accounts", id: "kept", at: "0.2.0" });
    expect(read.planned).toEqual({ version: "0.2.0", revision: 1 });
    expect(read.sheet.table.rows).toHaveLength(3);
    // Its revision is the base of the next change.
    await expect(
      w.call("updateItem", {
        section: "accounts",
        id: "kept",
        baseVersion: 0,
        forVersion: "0.2.0",
        data: { role: "Again" },
      }),
    ).rejects.toMatchObject({ messageKey: "kit.error.editedMeanwhile" });

    const diff = await w.call<Json>("diff", { from: "0.1.0", to: "0.2.0" });
    expect(diff.changes.map((change: Json) => [change.id, change.change])).toEqual([
      ["kept", "modified"],
    ]);
    expect(diff.changes[0].after.at(-1)).toEqual({ id: "f3", text: "f3 · text", mark: "added" });
    expect(diff.changes[0].what).toEqual({ unit: "line", changed: 1, of: 4, fields: ["content"] });
  });

  it("runs the item's check across the items before writing, with its key and the keys that exist", async () => {
    const w = world();
    w.add("ledger.account", { id: "cash", title: "Cash", lines: [] });
    w.add("ledger.account", { id: "gone", title: "Gone", lines: [] });
    w.rows[1]!.deleted = true;
    const refused = w.call("createItem", {
      section: "accounts",
      data: { title: "Bank", parent: "gone" },
    });
    await expect(refused).rejects.toMatchObject({
      messageKey: "ledger.error.noParent",
      params: { parent: "gone" },
    });
    expect(w.writes).toEqual([]);
    const made = await w.call("createItem", {
      section: "accounts",
      data: { title: "Bank", parent: "cash" },
    });
    expect(made.item.id).toBe("bank");
    // Its own key is given: an account may name itself.
    await w.call("updateItem", {
      section: "accounts",
      id: "bank",
      baseVersion: 1,
      data: { parent: "bank" },
    });
    await expect(
      w.call("updateItem", {
        section: "accounts",
        id: "bank",
        baseVersion: 2,
        data: { parent: "nope" },
      }),
    ).rejects.toMatchObject({ messageKey: "ledger.error.noParent" });
  });

  it("counts in a diagram what the list of its item holds", async () => {
    const w = world();
    w.add("ledger.group", {
      accounts: [
        { id: "a", title: "A" },
        { id: "b", title: "B" },
      ],
    });
    w.add("ledger.account", { id: "cash", title: "Cash", group: "a", lines: [], toReview: true });
    w.add("ledger.account", { id: "bank", title: "Bank", group: "b", lines: [] });
    const overview = await w.call<Json>("overview");
    expect(overview.sections.find((section: Json) => section.id === "diagram")).toMatchObject({
      kind: "diagram",
      items: 2,
      groups: 2,
      toReview: 0,
    });
    expect(overview.toReview).toBe(1);
  });

  it("answers the overview with its sections and counts", async () => {
    const w = world([], { can: false });
    const empty = await w.call<Json>("overview");
    expect(empty).toMatchObject({ version: null, state: "open", items: 0, canWrite: false });
    expect(empty.sections.map((section: Json) => [section.id, section.kind, section.unit])).toEqual(
      [
        ["accounts", "list", "table"],
        ["notes", "list", "item"],
        ["diagram", "diagram", null],
      ],
    );
  });
});

describe("deliverableRoutes (KO-1303)", () => {
  it("gives the window's four pages, every one on the module's screen", () => {
    const load = async () => ({});
    const routes = deliverableRoutes(load);
    expect(routes.map((route) => route.path)).toEqual([
      "/",
      "/$section",
      "/$section/$group",
      "/$section/$group/$item",
    ]);
    expect(routes.every((route) => route.load === load)).toBe(true);
    expect(DELIVERABLE_NO_GROUP).toBe("-");
  });
});
