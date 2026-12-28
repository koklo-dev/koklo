import { describe, expect, expectTypeOf, it } from "vitest";
import {
  DELIVERABLE_LOOKS,
  DELIVERABLES,
  defineModule,
  defineReviewSummary,
  manifestIssues,
  REVIEWABLE_DELIVERABLES,
  reviewSummaryInput,
  reviewSummaryOutput,
  runOperation,
} from "../src/index.ts";
import { fakeContext, operation } from "./helpers.ts";

const summary = <const M extends string>(module: M) =>
  defineReviewSummary({
    module,
    permission: `${module}.read`,
    run: async ({ input }) => ({
      version: input.version ?? "0.1.0",
      toReview: 2,
      reviewed: 1,
      total: 3,
      proposedAt: null,
    }),
  });

const taking = (id: string, deliverable: string, ops = [summary(id)]) =>
  defineModule({
    id,
    name: id,
    color: "#1e40af",
    spaces: ["product"],
    permissions: [`${id}.read`],
    operations: ops,
    review: { deliverable: deliverable as "data", summary: `${id}.reviewSummary` },
  });

describe("taking part in the Review (KO-501)", () => {
  it("lists the folder's deliverables with their look, and the seven that may take part", () => {
    expect(DELIVERABLES).toHaveLength(8);
    expect(REVIEWABLE_DELIVERABLES).toEqual(DELIVERABLES.filter((id) => id !== "versions"));
    expect(DELIVERABLE_LOOKS.functional).toEqual({ icon: "checklist", color: "#1e40af" });
  });

  it("makes <module>.reviewSummary a read with the shared input and output", async () => {
    const op = summary("functional");
    expectTypeOf(op.id).toEqualTypeOf<"functional.reviewSummary">();
    expect(op).toMatchObject({ effect: "read", permission: "functional.read" });
    expect(op.input).toBe(reviewSummaryInput);
    expect(op.output).toBe(reviewSummaryOutput);
    const projectId = "7c9e6679-7425-40de-944b-e07fc1f90ae7";
    expect(await runOperation(op, { projectId, version: "0.2.0" }, fakeContext())).toMatchObject({
      version: "0.2.0",
      total: 3,
    });
  });

  it("accepts a declared summary, refuses a missing or hand-made one, Versions, and a deliverable taken twice", () => {
    expect(manifestIssues([taking("data", "data")])).toEqual([]);
    expect(manifestIssues([taking("data", "data", [])])).toEqual([
      "Module data takes part in the review with data.reviewSummary, which is not one of its operations.",
    ]);
    const handmade = { ...operation("data.reviewSummary", "data.read") };
    expect(manifestIssues([taking("data", "data", [handmade as never])])).toEqual([
      "Operation data.reviewSummary counts the module's proposals for the review: declare it with defineReviewSummary({ module, permission, run }).",
    ]);
    expect(manifestIssues([taking("data", "versions")]).join(" ")).toMatch(/review/);
    expect(manifestIssues([taking("data", "data"), taking("data-copy", "data")])).toEqual([
      "Modules data and data-copy both take part in the review for the deliverable data.",
    ]);
    // A disabled module answers for nothing.
    expect(
      manifestIssues([taking("data", "data"), taking("data-copy", "data")], { enabled: ["data"] }),
    ).toEqual([]);
  });
});
