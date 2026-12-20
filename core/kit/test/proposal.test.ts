import { describe, expect, expectTypeOf, it } from "vitest";
import {
  defineProposal,
  type KitAgent,
  type KitProposalRequest,
  proposalOperationOf,
  runOperation,
  trusted,
  validateModules,
  withAgent,
} from "../src/index.ts";
import { fakeContext, moduleOf, operation } from "./helpers.ts";

const PROJECT = "0d0e0f10-1111-4222-8333-444455556666";

const INSTRUCTIONS = trusted`Propose the missing pages of the idea.`;

const ideaPropose = defineProposal({
  id: "idea",
  permission: "idea.write",
  target: "idea.updatePage",
  instructions: INSTRUCTIONS,
  output: (item) => ({ page: item.title.toLowerCase(), text: item.body }),
});

function agentAnswering(outcome: Awaited<ReturnType<KitAgent["propose"]>>) {
  const seen: KitProposalRequest[] = [];
  const agent: KitAgent = {
    propose: (request) => {
      seen.push(request);
      return Promise.resolve(outcome);
    },
  };
  return { agent, seen };
}

describe("proposal of a module (KO-208)", () => {
  it("is a read named <module>.propose", () => {
    expectTypeOf(ideaPropose.id).toEqualTypeOf<"idea.propose">();
    expect(ideaPropose.effect).toBe("read");
    expect(ideaPropose.permission).toBe("idea.write");
  });

  it("hands the module's instructions and the person's input to the agent, and builds each card's accept call", async () => {
    const { agent, seen } = agentAnswering({
      status: "proposal",
      depth: "complete",
      items: [{ title: "Pour qui", body: "Les salons.", why: "Le besoin le dit." }],
      questions: ["Qui paie ?"],
      leftOut: [{ title: "Concurrence", reason: "over-limit" }],
      notices: ["kit.agent.sourceKeyLeftOut"],
    });
    const output = await runOperation(
      ideaPropose,
      {
        projectId: PROJECT,
        request: "  les pages  ",
        depth: "complete",
        sources: ["Besoin : réserver"],
      },
      withAgent(fakeContext(), agent),
    );
    expect(seen).toEqual([
      {
        module: "idea",
        projectId: PROJECT,
        instructions: INSTRUCTIONS,
        request: "les pages",
        depth: "complete",
        sources: ["Besoin : réserver"],
        alreadyProposed: [],
      },
    ]);
    expect(output.status).toBe("proposal");
    expect(output.items).toEqual([
      {
        id: "1",
        title: "Pour qui",
        body: "Les salons.",
        why: "Le besoin le dit.",
        accept: {
          operation: "idea.updatePage",
          input: { page: "pour qui", text: "Les salons.", projectId: PROJECT },
        },
      },
    ]);
    expect(output.questions).toEqual(["Qui paie ?"]);
    expect(output.leftOut).toEqual([{ title: "Concurrence", reason: "over-limit" }]);
    // The notice is translated for the person.
    expect(output.notices).toHaveLength(1);
    expect(output.notices[0]).toContain("clé d'IA");
  });

  it("asks for no depth when the person gives none", async () => {
    const { agent, seen } = agentAnswering({
      status: "proposal",
      depth: "essential",
      items: [],
      questions: [],
      leftOut: [],
      notices: [],
    });
    await runOperation(ideaPropose, { projectId: PROJECT }, withAgent(fakeContext(), agent));
    expect(seen[0]?.depth).toBeUndefined();
    expect(seen[0]?.request).toBe("");
  });

  it("says why when the agent refused a pasted AI key, with no card", async () => {
    const { agent } = agentAnswering({ status: "refused", messageKey: "kit.agent.aiKeyRefused" });
    const output = await runOperation(
      ideaPropose,
      { projectId: PROJECT, request: "x" },
      withAgent(fakeContext(), agent),
    );
    expect(output.status).toBe("refused");
    expect(output.message).toContain("Réglages");
    expect(output.items).toEqual([]);
  });

  it("rebuilds the accept call from the person's edit, with no AI call", async () => {
    const { agent, seen } = agentAnswering({
      status: "refused",
      messageKey: "kit.agent.aiKeyRefused",
    });
    const output = await runOperation(
      ideaPropose,
      { projectId: PROJECT, edited: { title: "Pour Qui", body: "Mon texte", why: "Parce que" } },
      withAgent(fakeContext(), agent),
    );
    expect(seen).toEqual([]);
    expect(output.items).toEqual([
      {
        id: "1",
        title: "Pour Qui",
        body: "Mon texte",
        why: "Parce que",
        accept: {
          operation: "idea.updatePage",
          input: { page: "pour qui", text: "Mon texte", projectId: PROJECT },
        },
      },
    ]);
  });

  it("gives `output` only the item and what the person asked: a module's `({ title, body }) => …` is enough", async () => {
    const noteOutput = defineProposal({
      id: "notes",
      permission: "notes.write",
      target: "notes.add",
      instructions: INSTRUCTIONS,
      output: ({ title, body }) => ({ text: `${title}\n${body}` }),
    });
    const output = await runOperation(
      noteOutput,
      { projectId: PROJECT, edited: { title: "A", body: "B", why: "" } },
      fakeContext(),
    );
    expect(output.items[0]?.accept.input).toEqual({ text: "A\nB", projectId: PROJECT });
  });

  it("requires the project, which scopes the call", async () => {
    await expect(runOperation(ideaPropose, {} as never, fakeContext())).rejects.toThrow(
      /Invalid input for idea.propose/,
    );
  });

  it("keeps the agent off the context an operation of a module receives", () => {
    const ctx = withAgent(
      fakeContext(),
      agentAnswering({ status: "refused", messageKey: "k" }).agent,
    );
    expect(Object.keys(ctx)).not.toContain("agent");
    expect("agent" in fakeContext()).toBe(false);
  });

  it("fails clearly where no agent is wired", async () => {
    await expect(
      runOperation(ideaPropose, { projectId: PROJECT }, fakeContext()),
    ).rejects.toMatchObject({
      code: "INVALID",
      messageKey: "kit.error.agentUnavailable",
    });
  });

  it("refuses too many sources", async () => {
    await expect(
      runOperation(
        ideaPropose,
        { projectId: PROJECT, sources: Array.from({ length: 11 }, () => "a") },
        fakeContext(),
      ),
    ).rejects.toThrow(/Invalid input for idea.propose/);
  });

  it("is found on the module that declares it, and optional", () => {
    const idea = moduleOf("idea", { operations: [ideaPropose] });
    expect(proposalOperationOf(idea)).toBe(ideaPropose);
    expect(proposalOperationOf(moduleOf("journal"))).toBeUndefined();
    expect(() => validateModules([idea], { enabled: ["idea"] })).not.toThrow();
  });

  it("refuses a propose written without defineProposal", () => {
    const idea = moduleOf("idea", { operations: [operation("idea.propose", "idea.write")] });
    expect(() => validateModules([idea], { enabled: ["idea"] })).toThrow(/defineProposal/);
  });
});

describe("what a module reads and decides on the server (KO-205)", () => {
  const withPlan = (
    maxItems: number | undefined,
    kept = (item: { title: string }) => item.title !== "No",
  ) =>
    defineProposal<"idea", { free: readonly string[] }>({
      id: "idea",
      permission: "idea.write",
      target: "idea.updatePage",
      instructions: INSTRUCTIONS,
      prepare: async () => ({
        state: { free: ["a", "b"] },
        sources: ["The need, read on the server."],
        ...(maxItems === undefined ? {} : { maxItems }),
        notices: maxItems === 0 ? ["kit.agent.sourceKeyLeftOut"] : [],
      }),
      select: (items, state) => ({
        kept: items
          .filter((item) => kept(item))
          .map((item) => ({ ...item, key: item.title.toLowerCase() })),
        dropped: items
          .filter((item) => !kept(item))
          .map((item) => ({ title: item.title, reason: `free: ${state.free.join(",")}` })),
      }),
      output: (item, _input, state) => ({ page: item.key, free: state.free }),
    });
  const items = ["A", "B", "No", "C"].map((title) => ({
    title,
    body: `Body ${title}`,
    why: "Why",
  }));
  const answer = {
    status: "proposal" as const,
    depth: "essential" as const,
    items,
    questions: [],
    leftOut: [],
    notices: [],
  };

  it("adds what `prepare` read to the sources, before the person's, and applies select then the cap", async () => {
    const { agent, seen } = agentAnswering(answer);
    const output = await runOperation(
      withPlan(2),
      { projectId: PROJECT, sources: ["Chosen by the person"] },
      withAgent(fakeContext(), agent),
    );
    expect(seen[0]?.sources).toEqual(["The need, read on the server.", "Chosen by the person"]);
    expect(output.items.map((card) => [card.key, card.title])).toEqual([
      ["a", "A"],
      ["b", "B"],
    ]);
    expect(output.items[0]?.accept.input).toEqual({
      page: "a",
      free: ["a", "b"],
      projectId: PROJECT,
    });
    // What select dropped and what the cap cut are both said.
    expect(output.leftOut).toEqual([
      { title: "No", reason: "free: a,b" },
      { title: "C", reason: "over-limit" },
    ]);
  });

  it("asks no AI when the cap is zero, and gives the module's notice", async () => {
    const { agent, seen } = agentAnswering(answer);
    const output = await runOperation(
      withPlan(0),
      { projectId: PROJECT },
      withAgent(fakeContext(), agent),
    );
    expect(seen).toEqual([]);
    expect(output.items).toEqual([]);
    expect(output.notices).toHaveLength(1);
  });

  it("gives an edited card its key back, and the same state", async () => {
    const { agent, seen } = agentAnswering(answer);
    const output = await runOperation(
      withPlan(2),
      { projectId: PROJECT, edited: { key: "b", title: "Renamed", body: "Mine", why: "" } },
      withAgent(fakeContext(), agent),
    );
    expect(seen).toEqual([]);
    expect(output.items[0]).toMatchObject({
      key: "b",
      title: "Renamed",
      accept: { input: { page: "b", free: ["a", "b"] } },
    });
  });
});
