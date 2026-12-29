import { describe, expect, it } from "vitest";
import { privacy } from "../src/privacy.ts";

const contextWith = (
  runs: unknown[],
  validations: unknown[] = [],
  changes: unknown[] = [],
  features: unknown[] = [],
) => ({
  db: {
    select: async (table: { name: string }) =>
      table.name === "functional_validations"
        ? validations
        : table.name === "functional_change_requests"
          ? changes
          : table.name === "functional_feature_validations"
            ? features
            : runs,
  },
});

describe("the organization's export (KO-405)", () => {
  it("adds nothing when no run was ever asked, so no file appears with the module off", async () => {
    const out = await privacy.exportOrganization?.({ ctx: contextWith([]) } as never);
    expect(out).toEqual({});
  });

  it("holds the runs once there are some", async () => {
    const out = await privacy.exportOrganization?.({ ctx: contextWith([{ id: "r" }]) } as never);
    expect(out).toEqual({ functionalRuns: [{ id: "r" }] });
  });
});

describe("the client's validations (KO-507)", () => {
  it("are in the organization's export once there are some", async () => {
    const out = await privacy.exportOrganization?.({
      ctx: contextWith([], [{ id: "v", userId: "marie" }]),
    } as never);
    expect(out).toEqual({ functionalValidations: [{ id: "v", userId: "marie" }] });
  });

  it("are in her own export, and kept without her name when she is erased", async () => {
    const updates: unknown[] = [];
    const ctx = {
      db: {
        select: async (table: { name: string }, query: { where: unknown }) =>
          table.name === "functional_validations" ? [{ id: "v", ...(query.where as object) }] : [],
        update: async (table: { name: string }, where: unknown, values: unknown) => {
          updates.push([table.name, where, values]);
        },
        delete: async () => undefined,
      },
    };
    const person = { userId: "marie" };
    expect(await privacy.exportPerson({ person, ctx } as never)).toEqual({
      functionalValidations: [{ id: "v", userId: "marie" }],
    });
    await privacy.erasePerson({ person, ctx } as never);
    expect(updates).toContainEqual([
      "functional_validations",
      { userId: "marie" },
      { userId: null },
    ]);
  });
});

describe("the client's change requests (KO-508)", () => {
  it("are in the organization's export once there are some", async () => {
    const out = await privacy.exportOrganization?.({
      ctx: contextWith([], [], [{ id: "c", userId: "marie" }]),
    } as never);
    expect(out).toEqual({ functionalChangeRequests: [{ id: "c", userId: "marie" }] });
  });

  it("are in the export of who asked and of who answered; hers go with her, an answer stays unsigned", async () => {
    const changes = [
      { id: "c1", userId: "marie", answeredByUserId: "awa" },
      { id: "c2", userId: "marie", answeredByUserId: null },
    ];
    const done: unknown[] = [];
    const ctx = {
      db: {
        select: async (table: { name: string }, query: { where: Record<string, unknown> }) => {
          if (table.name !== "functional_change_requests") return [];
          const [[column, value]] = Object.entries(query.where) as [[string, unknown]];
          return changes.filter((row) => (row as Record<string, unknown>)[column] === value);
        },
        update: async (table: { name: string }, where: unknown, values: unknown) => {
          done.push(["update", table.name, where, values]);
        },
        delete: async (table: { name: string }, where: unknown) => {
          done.push(["delete", table.name, where]);
        },
      },
    };
    expect(await privacy.exportPerson({ person: { userId: "marie" }, ctx } as never)).toEqual({
      functionalChangeRequests: changes,
    });
    expect(await privacy.exportPerson({ person: { userId: "awa" }, ctx } as never)).toEqual({
      // His answer, without her words or her id.
      functionalChangeRequests: [
        {
          id: "c1",
          projectId: undefined,
          version: undefined,
          groupId: undefined,
          answer: undefined,
          answeredAt: undefined,
        },
      ],
    });
    await privacy.erasePerson({ person: { userId: "marie" }, ctx } as never);
    expect(done).toContainEqual(["delete", "functional_change_requests", { userId: "marie" }]);
    await privacy.erasePerson({ person: { userId: "awa" }, ctx } as never);
    expect(done).toContainEqual([
      "update",
      "functional_change_requests",
      { answeredByUserId: "awa" },
      { answeredByUserId: null },
    ]);
  });
});

describe("the client's validations of a change (KO-608)", () => {
  it("are in the organization's export, in her own, and kept without her name when she is erased", async () => {
    const row = { id: "f", userId: "marie", featureId: "F-020" };
    expect(
      await privacy.exportOrganization?.({ ctx: contextWith([], [], [], [row]) } as never),
    ).toEqual({ functionalFeatureValidations: [row] });
    const updates: unknown[] = [];
    const ctx = {
      db: {
        select: async (table: { name: string }, query: { where: unknown }) =>
          table.name === "functional_feature_validations"
            ? [{ id: "f", ...(query.where as object) }]
            : [],
        update: async (table: { name: string }, where: unknown, values: unknown) => {
          updates.push([table.name, where, values]);
        },
        delete: async () => undefined,
      },
    };
    const person = { userId: "marie" };
    expect(await privacy.exportPerson({ person, ctx } as never)).toEqual({
      functionalFeatureValidations: [{ id: "f", userId: "marie" }],
    });
    await privacy.erasePerson({ person, ctx } as never);
    expect(updates).toContainEqual([
      "functional_feature_validations",
      { userId: "marie" },
      { userId: null },
    ]);
  });
});
