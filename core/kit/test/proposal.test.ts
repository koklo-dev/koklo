import { describe, expect, expectTypeOf, it } from "vitest";
import {
  defineProposal,
  type KitAgent,
  type KitProposalRequest,
  proposalOperationOf,
  runOperation,
  validateModules,
} from "../src/index.ts";
import { fakeContext, moduleOf, operation } from "./helpers.ts";

const ideaPropose = defineProposal({
  id: "idea",
  permission: "idea.write",
  target: "idea.updatePage",
  instructions: "Propose the missing pages of the idea.",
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
      { request: "  les pages  ", depth: "complete", sources: ["Besoin : réserver"] },
      fakeContext({ agent }),
    );
    expect(seen).toEqual([
      {
        module: "idea",
        instructions: "Propose the missing pages of the idea.",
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
        accept: { operation: "idea.updatePage", input: { page: "pour qui", text: "Les salons." } },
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
    await runOperation(ideaPropose, {}, fakeContext({ agent }));
    expect(seen[0]?.depth).toBeUndefined();
    expect(seen[0]?.request).toBe("");
  });

  it("says why when the agent refused a pasted AI key, with no card", async () => {
    const { agent } = agentAnswering({ status: "refused", messageKey: "kit.agent.aiKeyRefused" });
    const output = await runOperation(ideaPropose, { request: "x" }, fakeContext({ agent }));
    expect(output.status).toBe("refused");
    expect(output.message).toContain("Réglages");
    expect(output.items).toEqual([]);
  });

  it("fails clearly where no agent is wired", async () => {
    await expect(runOperation(ideaPropose, {}, fakeContext())).rejects.toMatchObject({
      code: "INVALID",
      messageKey: "kit.error.agentUnavailable",
    });
  });

  it("refuses too many sources", async () => {
    await expect(
      runOperation(ideaPropose, { sources: Array.from({ length: 11 }, () => "a") }, fakeContext()),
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
