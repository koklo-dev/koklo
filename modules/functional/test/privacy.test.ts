import { describe, expect, it } from "vitest";
import { privacy } from "../src/privacy.ts";

const contextWith = (runs: unknown[], validations: unknown[] = []) => ({
  db: {
    select: async (table: { name: string }) =>
      table.name === "functional_validations" ? validations : runs,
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
