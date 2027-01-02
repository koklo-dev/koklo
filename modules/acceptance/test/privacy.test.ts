import { describe, expect, it, vi } from "vitest";
import {
  acceptanceAttachments,
  acceptanceCampaigns,
  acceptanceProposals,
  acceptanceReturns,
  acceptanceRuns,
  acceptanceScenarios,
  acceptanceTrials,
} from "../src/db/tables.ts";
import { privacy } from "../src/privacy.ts";

const person = { userId: "karim", email: "karim@atelier-lumiere.fr", name: "Karim" };

function contextOf(rows: Map<unknown, Record<string, unknown>[]>) {
  const select = vi.fn(async (table: unknown, options?: { where?: Record<string, unknown> }) =>
    (rows.get(table) ?? []).filter((row) =>
      Object.entries(options?.where ?? {}).every(([key, value]) =>
        Array.isArray(value) ? value.includes(row[key]) : row[key] === value,
      ),
    ),
  );
  const update = vi.fn(async () => undefined);
  return { ctx: { db: { select, update } } as never, update };
}

describe("what the Acceptance module holds about a person (KO-027)", () => {
  it("exports what she opened, asked and recorded, and keeps it without her name when she is erased", async () => {
    const { ctx, update } = contextOf(
      new Map<unknown, Record<string, unknown>[]>([
        [
          acceptanceCampaigns,
          [
            { id: "c1", openedBy: "karim" },
            { id: "c2", openedBy: "awa" },
          ],
        ],
        [acceptanceProposals, [{ id: "p1", createdBy: "karim" }]],
        [acceptanceScenarios, [{ id: "s1", recordedBy: "karim" }]],
        [acceptanceTrials, [{ id: "t1" }]],
        [acceptanceRuns, [{ id: "r1", reportedBy: "karim" }]],
        [acceptanceReturns, [{ id: "x1", foundBy: "karim" }]],
        [
          acceptanceAttachments,
          [
            { id: "a1", returnId: "x1" },
            { id: "a2", returnId: "x2" },
          ],
        ],
      ]),
    );
    expect(await privacy.exportPerson?.({ person, ctx })).toEqual({
      acceptanceCampaigns: [{ id: "c1", openedBy: "karim" }],
      acceptanceProposals: [{ id: "p1", createdBy: "karim" }],
      acceptanceScenarios: [{ id: "s1", recordedBy: "karim" }],
      acceptanceRuns: [{ id: "r1", reportedBy: "karim" }],
      acceptanceReturns: [{ id: "x1", foundBy: "karim" }],
      acceptanceAttachments: [{ id: "a1", returnId: "x1" }],
    });
    await privacy.erasePerson?.({ person, ctx });
    expect(update).toHaveBeenCalledWith(
      acceptanceCampaigns,
      { openedBy: "karim" },
      { openedBy: null },
    );
    expect(update).toHaveBeenCalledWith(
      acceptanceProposals,
      { createdBy: "karim" },
      { createdBy: null },
    );
    expect(update).toHaveBeenCalledWith(
      acceptanceScenarios,
      { recordedBy: "karim" },
      { recordedBy: null },
    );
    expect(update).toHaveBeenCalledWith(
      acceptanceRuns,
      { reportedBy: "karim" },
      { reportedBy: null },
    );
    expect(update).toHaveBeenCalledWith(acceptanceReturns, { foundBy: "karim" }, { foundBy: null });
    expect(Object.keys((await privacy.exportOrganization?.({ ctx })) ?? {})).toEqual([
      "acceptanceCampaigns",
      "acceptanceProposals",
      "acceptanceScenarios",
      "acceptanceTrials",
      "acceptanceRuns",
      "acceptanceReturns",
      "acceptanceAttachments",
    ]);
  });

  it("exports nothing when she holds nothing and the organization has nothing", async () => {
    const { ctx } = contextOf(new Map());
    expect(await privacy.exportPerson?.({ person, ctx })).toEqual({});
    expect(await privacy.exportOrganization?.({ ctx })).toEqual({});
  });
});
