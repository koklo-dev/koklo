import { describe, expect, expectTypeOf, it } from "vitest";
import {
  type AnyOperation,
  clientChangeAnswerInput,
  clientChangesInput,
  clientChangesOutput,
  clientValidationProgressInput,
  clientValidationProgressOutput,
  DELIVERABLE_LOOKS,
  DELIVERABLES,
  defineModule,
  defineOperation,
  defineReviewAcceptGroup,
  defineReviewAcceptProposal,
  defineReviewDismissProposal,
  defineReviewGroups,
  defineReviewProposal,
  defineReviewSummary,
  manifestIssues,
  REVIEWABLE_DELIVERABLES,
  reviewAcceptGroupInput,
  reviewAcceptProposalInput,
  reviewDismissProposalInput,
  reviewGroupsInput,
  reviewGroupsOutput,
  reviewProposalOutput,
  reviewSummaryInput,
  reviewSummaryOutput,
  runOperation,
  z,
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

  it("makes <module>.reviewGroups a read and <module>.acceptGroup a logged write (KO-502)", async () => {
    const groups = defineReviewGroups({
      module: "functional",
      permission: "functional.read",
      run: async () => ({
        version: "0.1.0",
        proposedAt: null,
        toReview: 1,
        reviewed: 0,
        total: 1,
        accepted: 0,
        modified: 0,
        canAccept: true,
        groups: [],
        items: [],
        itemTotal: 0,
        page: 1,
      }),
    });
    expectTypeOf(groups.id).toEqualTypeOf<"functional.reviewGroups">();
    expect(groups).toMatchObject({ effect: "read", input: reviewGroupsInput });
    expect(groups.output).toBe(reviewGroupsOutput);
    const accept = defineReviewAcceptGroup({
      module: "functional",
      permission: "functional.write",
      run: async ({ input }) => ({ group: input.group, accepted: 2 }),
      log: ({ output }) => ({ key: "functional.log.groupAccepted", params: output }),
    });
    expectTypeOf(accept.id).toEqualTypeOf<"functional.acceptGroup">();
    expect(accept).toMatchObject({ effect: "write", permission: "functional.write" });
    expect(accept.input).toBe(reviewAcceptGroupInput);
    const projectId = "7c9e6679-7425-40de-944b-e07fc1f90ae7";
    expect(await runOperation(accept, { projectId, group: "rappels" }, fakeContext())).toEqual({
      group: "rappels",
      accepted: 2,
    });

    const module = (review: object, operations: unknown[]) =>
      defineModule({
        id: "functional",
        name: "functional",
        color: "#1e40af",
        spaces: ["product"],
        permissions: ["functional.read", "functional.write"],
        operations: [summary("functional"), ...(operations as never[])],
        review: { deliverable: "functional", summary: "functional.reviewSummary", ...review },
      });
    expect(
      manifestIssues([module({ groups: groups.id, acceptGroup: accept.id }, [groups, accept])]),
    ).toEqual([]);
    expect(manifestIssues([module({ groups: groups.id }, [])])).toEqual([
      "Module functional takes part in the review with functional.reviewGroups, which is not one of its operations.",
    ]);
    // The read named where the write is expected.
    expect(manifestIssues([module({ acceptGroup: groups.id }, [groups])])).toEqual([
      "Operation functional.reviewGroups accepts a group of proposals for the review: declare it with defineReviewAcceptGroup({ module, permission, run }).",
    ]);
  });

  it("makes the proposal's read, accept and dismiss operations, checked at startup (KO-503)", async () => {
    const proposal = defineReviewProposal({
      module: "functional",
      permission: "functional.read",
      run: async ({ input }) => ({
        version: "0.1.0",
        canWrite: true,
        proposal: {
          id: input.proposal,
          title: "Payer un acompte",
          summary: "",
          criteria: [],
          nextCriterion: 1,
          plannedFor: "0.1.0",
          kind: "new",
          state: "to_review",
          reason: null,
          baseVersion: 1,
        },
        group: { id: "paiement", title: "Paiement" },
        siblings: [{ id: input.proposal, state: "to_review" }],
        versions: [{ number: "0.1.0", current: true }],
      }),
    });
    expectTypeOf(proposal.id).toEqualTypeOf<"functional.reviewProposal">();
    expect(proposal).toMatchObject({ effect: "read", output: reviewProposalOutput });
    const accept = defineReviewAcceptProposal({
      module: "functional",
      permission: "functional.write",
      run: async ({ input }) => ({
        id: input.proposal,
        title: input.title ?? "Payer un acompte",
        plannedFor: input.plannedFor ?? "0.1.0",
        reviewed: input.title ? "modified" : "accepted",
        version: input.baseVersion + 1,
      }),
      log: () => null,
    });
    expectTypeOf(accept.id).toEqualTypeOf<"functional.acceptProposed">();
    expect(accept).toMatchObject({ effect: "write", input: reviewAcceptProposalInput });
    const projectId = "7c9e6679-7425-40de-944b-e07fc1f90ae7";
    // "v0.2.0" is given as 0.2.0, and what is pasted on two lines stays on one.
    expect(
      await runOperation(
        accept,
        { projectId, proposal: "F-016", baseVersion: 1, plannedFor: "v0.2.0", title: " A\nB " },
        fakeContext(),
      ),
    ).toMatchObject({ plannedFor: "0.2.0", title: "A B", reviewed: "modified", version: 2 });
    const dismiss = defineReviewDismissProposal({
      module: "functional",
      permission: "functional.write",
      run: async ({ input }) => ({ id: input.proposal, title: "x", group: "paiement" }),
      log: () => null,
    });
    expectTypeOf(dismiss.id).toEqualTypeOf<"functional.dismissProposed">();
    expect(dismiss.input).toBe(reviewDismissProposalInput);

    const module = (review: object, operations: unknown[]) =>
      defineModule({
        id: "functional",
        name: "functional",
        color: "#1e40af",
        spaces: ["product"],
        permissions: ["functional.read", "functional.write"],
        operations: [summary("functional"), ...(operations as never[])],
        review: { deliverable: "functional", summary: "functional.reviewSummary", ...review },
      });
    const all = { proposal: proposal.id, acceptProposal: accept.id, dismissProposal: dismiss.id };
    expect(manifestIssues([module(all, [proposal, accept, dismiss])])).toEqual([]);
    expect(manifestIssues([module({ dismissProposal: accept.id }, [accept])])).toEqual([
      "Operation functional.acceptProposed sets one proposal aside for the review: declare it with defineReviewDismissProposal({ module, permission, run, log }).",
    ]);
  });
});

describe("the client's validation of a deliverable (validation, KO-507)", () => {
  const progressOf = (input: unknown, output: unknown) =>
    defineOperation({
      id: "spec.validationProgress",
      summary: "How far the client got.",
      permission: "spec.read",
      effect: "read",
      input: input as typeof clientValidationProgressInput,
      output: output as typeof clientValidationProgressOutput,
      run: async () => ({ version: null, validated: 0, total: 0 }),
    });
  const moduleWith = (operations: AnyOperation[], progress = "spec.validationProgress") =>
    defineModule({
      id: "spec",
      name: "Spec",
      color: "#1e40af",
      spaces: ["product"],
      permissions: ["spec.read"],
      operations,
      validation: { deliverable: "functional", progress },
    });

  it("names a read of the module made with the Kit's schemas", () => {
    expect(
      manifestIssues([
        moduleWith([progressOf(clientValidationProgressInput, clientValidationProgressOutput)]),
      ]),
    ).toEqual([]);
    expect(manifestIssues([moduleWith([], "spec.nothing")]).join()).toContain(
      "declares validation with spec.nothing, which is not one of its operations",
    );
    expect(
      manifestIssues([
        moduleWith([progressOf(z.object({}), clientValidationProgressOutput)]),
      ]).join(),
    ).toContain("must be a read with clientValidationProgressInput");
  });

  const changesOf = (input: unknown, output: unknown) =>
    defineOperation({
      id: "spec.changes",
      summary: "Her change requests.",
      permission: "spec.read",
      effect: "read",
      input: input as typeof clientChangesInput,
      output: output as typeof clientChangesOutput,
      run: async () => ({ version: null, changes: [], canAnswer: false }),
    });
  const answerOf = (effect: "write" | "irreversible", input: unknown = clientChangeAnswerInput) =>
    defineOperation({
      id: "spec.answerChange",
      summary: "The team answers.",
      permission: "spec.read",
      effect,
      input: input as typeof clientChangeAnswerInput,
      output: z.object({}),
      run: async () => ({}),
      log: () => ({ key: "spec.log.answered" }),
    });
  const withChanges = (operations: AnyOperation[], changes = true, answer = true) =>
    defineModule({
      id: "spec",
      name: "Spec",
      color: "#1e40af",
      spaces: ["product"],
      permissions: ["spec.read"],
      operations: [
        progressOf(clientValidationProgressInput, clientValidationProgressOutput),
        ...operations,
      ],
      validation: {
        deliverable: "functional",
        progress: "spec.validationProgress",
        ...(changes ? { changes: "spec.changes" } : {}),
        ...(answer ? { answerChange: "spec.answerChange" } : {}),
      },
    });

  it("names the read of her change requests and the irreversible answer, with the Kit's schemas (KO-508)", () => {
    const changes = changesOf(clientChangesInput, clientChangesOutput);
    expect(manifestIssues([withChanges([changes, answerOf("irreversible")])])).toEqual([]);
    expect(manifestIssues([withChanges([changes, answerOf("write")])]).join()).toContain(
      "must be irreversible",
    );
    expect(
      manifestIssues([
        withChanges([changesOf(clientChangesInput, z.object({})), answerOf("irreversible")]),
      ]).join(),
    ).toContain("must be a read with clientChangesInput");
    expect(manifestIssues([withChanges([changes])]).join()).toContain(
      "declares validation with spec.answerChange, which is not one of its operations",
    );
    expect(manifestIssues([withChanges([changes], true, false)]).join()).toContain(
      "changes and answerChange together",
    );
  });
});
