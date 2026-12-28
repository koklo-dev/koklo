import { describe, expect, it } from "vitest";
import { privacy } from "../src/privacy.ts";

const contextWith = (runs: unknown[]) => ({ db: { select: async () => runs } });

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
