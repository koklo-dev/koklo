import { describe, expect, it, vi } from "vitest";
import { acceptanceCampaigns } from "../src/db/tables.ts";
import { privacy } from "../src/privacy.ts";

const person = { userId: "karim", email: "karim@atelier-lumiere.fr", name: "Karim" };

function contextOf(rows: Record<string, unknown>[]) {
  const select = vi.fn(async (_table: unknown, options?: { where?: Record<string, unknown> }) =>
    rows.filter((row) =>
      Object.entries(options?.where ?? {}).every(([key, value]) => row[key] === value),
    ),
  );
  const update = vi.fn(async () => undefined);
  return { ctx: { db: { select, update } } as never, update, select };
}

describe("what the Acceptance module holds about a person (KO-027)", () => {
  it("exports the campaigns she opened and keeps them without her name when she is erased", async () => {
    const { ctx, update } = contextOf([
      { id: "c1", openedBy: "karim" },
      { id: "c2", openedBy: "awa" },
    ]);
    expect(await privacy.exportPerson?.({ person, ctx })).toEqual({
      acceptanceCampaigns: [{ id: "c1", openedBy: "karim" }],
    });
    await privacy.erasePerson?.({ person, ctx });
    expect(update).toHaveBeenCalledWith(
      acceptanceCampaigns,
      { openedBy: "karim" },
      { openedBy: null },
    );
    expect(await privacy.exportOrganization?.({ ctx })).toEqual({
      acceptanceCampaigns: [
        { id: "c1", openedBy: "karim" },
        { id: "c2", openedBy: "awa" },
      ],
    });
  });

  it("exports nothing when she opened none and the organization has none", async () => {
    const { ctx } = contextOf([]);
    expect(await privacy.exportPerson?.({ person, ctx })).toEqual({});
    expect(await privacy.exportOrganization?.({ ctx })).toEqual({});
  });
});
