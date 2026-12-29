import { describe, expect, it } from "vitest";
import { estimateOf } from "../src/domain/run.ts";
import { PROJECT, world } from "./world.ts";

/** A feature as the worker writes it. */
async function proposed(made: ReturnType<typeof world>, id: string) {
  await made.ctx.spec.write({
    op: "create",
    kind: "functional.feature",
    data: {
      id,
      group: "rappels",
      title: `Proposed ${id}`,
      summary: "",
      description: "",
      criteria: [{ id: "C1", text: "One." }],
      proposedBy: "koklo",
      toReview: true,
    },
  });
}

describe("what Koklo proposed (KO-405)", () => {
  it("is to review until kept, then written; a dismissed one is removed; the group is then reviewed", async () => {
    const made = world();
    await made.run("createGroup", { title: "Rappels" });
    await proposed(made, "F-001");
    await proposed(made, "F-002");
    expect(await made.run("list")).toMatchObject({
      toReview: 2,
      groups: [{ state: "to_review", featureCount: 2 }],
    });

    await made.run("acceptProposed", { proposal: "F-001", baseVersion: 1 });
    expect((await made.run("get", { feature: "F-001" })).state).toBe("written");
    await made.run("dismissProposed", { proposal: "F-002", baseVersion: 1 });
    // The group holds Koklo's proposals, all reviewed (KO-504).
    expect(await made.run("list")).toMatchObject({
      toReview: 0,
      groups: [{ state: "reviewed", featureCount: 1 }],
    });
    // A feature a person writes there leaves it reviewed; a group of hers alone is written.
    await made.run("createFeature", { group: "rappels", title: "Par e-mail" });
    await made.run("createGroup", { title: "Agenda" });
    await made.run("createFeature", { group: "agenda", title: "Voir le jour" });
    expect((await made.run("list")).groups.map((group: { state: string }) => group.state)).toEqual([
      "reviewed",
      "written",
    ]);
  });

  it("is only what was proposed: a feature written by hand is neither kept nor dismissed", async () => {
    const made = world();
    await made.run("createGroup", { title: "Rappels" });
    await made.run("createFeature", { group: "rappels", title: "E-mail" });
    for (const operation of ["acceptProposed", "dismissProposed"]) {
      await expect(
        made.run(operation, { proposal: "F-001", baseVersion: 1 }),
      ).rejects.toMatchObject({ messageKey: "functional.error.notProposed" });
    }
  });

  it("stops the run it names, and only a running or asking one", async () => {
    const made = world();
    made.rows.push({ id: PROJECT, projectId: PROJECT, status: "writing", groups: null });
    expect(await made.run("stopProposal", { runId: PROJECT })).toEqual({
      stopped: true,
      written: 0,
    });
    expect(await made.run("stopProposal", { runId: PROJECT })).toEqual({
      stopped: false,
      written: 0,
    });
  });
});

describe("the sizes the dialog announces (KO-405)", () => {
  it("grows with the idea, within the boards' orders of magnitude", () => {
    expect(estimateOf(["Une phrase."])).toEqual({ groups: 3, features: 15, complete: 40 });
    const long = estimateOf([Array(200).fill("mot").join(" ")]);
    expect(long).toEqual({ groups: 6, features: 30, complete: 80 });
  });
});
