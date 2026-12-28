import { manifestIssues, reviewSummaryInput, reviewSummaryOutput } from "@koklo/kit";
import { describe, expect, it } from "vitest";
import { functional } from "../koklo.module.ts";
import { reviewCounts } from "../src/domain/review.ts";
import { FEATURE_KIND } from "../src/domain/spec.ts";
import { PROJECT, world } from "./world.ts";

/** A feature as Koklo writes it (to review), as a person kept it, or as a person wrote it. */
const feature = (
  id: string,
  how: "proposed" | "kept" | "written",
  plannedFor: string | null = "0.1.0",
) => ({
  op: "create" as const,
  kind: FEATURE_KIND,
  plannedFor,
  data: {
    id,
    group: "rappels",
    title: `Fonctionnalité ${id}`,
    summary: "",
    description: "",
    criteria: [],
    ...(how === "written" ? {} : { proposedBy: "koklo" }),
    ...(how === "proposed" ? { toReview: true } : {}),
  },
});

async function seeded(w: ReturnType<typeof world>) {
  for (const [id, how, planned] of [
    ["F-001", "proposed", "0.1.0"],
    ["F-002", "proposed", "0.1.0"],
    ["F-003", "kept", "0.1.0"],
    ["F-004", "written", "0.1.0"],
    ["F-005", "proposed", "0.2.0"],
    ["F-006", "kept", null],
  ] as const) {
    await w.ctx.spec.write(feature(id, how, planned));
  }
}

describe("functional.reviewSummary: what the Review counts (KO-501)", () => {
  it("counts Koklo's proposals of the current version: to review, reviewed, total", async () => {
    const w = world();
    await seeded(w);
    expect(await w.run("reviewSummary")).toEqual({
      version: "0.1.0",
      toReview: 2,
      reviewed: 1,
      total: 3,
      proposedAt: null,
    });
  });

  it("counts another version when asked, with or without its v", async () => {
    const w = world();
    await seeded(w);
    const later = { version: "0.2.0", toReview: 1, reviewed: 0, total: 1, proposedAt: null };
    expect(await w.run("reviewSummary", { version: "0.2.0" })).toEqual(later);
    expect(await w.run("reviewSummary", { version: "v0.2.0" })).toEqual(later);
    await expect(w.run("reviewSummary", { version: "9.9.9" })).rejects.toThrow(/No version/);
  });

  it("says when Koklo last wrote, passing over a run that wrote nothing", async () => {
    const w = world();
    const wrote = new Date("2027-02-07T08:12:00Z");
    w.rows.push(
      {
        id: "run-1",
        projectId: PROJECT,
        groups: [{ written: true }],
        createdAt: new Date("2027-02-07T08:00:00Z"),
        updatedAt: wrote,
      },
      {
        id: "run-2",
        projectId: PROJECT,
        groups: [{ written: false }],
        createdAt: new Date("2027-02-07T09:00:00Z"),
        updatedAt: new Date("2027-02-07T09:01:00Z"),
      },
    );
    expect((await w.run("reviewSummary")).proposedAt).toBe(wrote.toISOString());
  });

  it("gives nothing to the client side, which holds functional.read but does not work on it", async () => {
    const w = world({ permissions: ["functional.read"] });
    await seeded(w);
    expect(await w.run("reviewSummary")).toEqual({
      version: null,
      toReview: 0,
      reviewed: 0,
      total: 0,
      proposedAt: null,
    });
  });

  it("is the shared read the Review calls, declared in the manifest", () => {
    const operation = functional.operations.find((op) => op.id === "functional.reviewSummary");
    expect(operation?.effect).toBe("read");
    expect(operation?.permission).toBe("functional.read");
    expect(operation?.input).toBe(reviewSummaryInput);
    expect(operation?.output).toBe(reviewSummaryOutput);
    expect(functional.review).toEqual({
      deliverable: "functional",
      summary: "functional.reviewSummary",
      groups: "functional.reviewGroups",
      acceptGroup: "functional.acceptGroup",
      proposal: "functional.reviewProposal",
      acceptProposal: "functional.acceptProposed",
      dismissProposal: "functional.dismissProposed",
    });
    expect(manifestIssues([functional])).toEqual([]);
  });

  it("counts nothing without a version", () => {
    expect(reviewCounts([{ proposedBy: "koklo", toReview: true, plannedFor: null }], null)).toEqual(
      { toReview: 0, reviewed: 0, total: 0 },
    );
  });
});
