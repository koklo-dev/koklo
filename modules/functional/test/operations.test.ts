import { describe, expect, it } from "vitest";
import { functional } from "../koklo.module.ts";
import { nextCriterionNumber, nextFeatureId, numbered } from "../src/domain/spec.ts";
import { world } from "./world.ts";

describe("numbering (KO-403)", () => {
  it("goes after the highest number given", () => {
    expect(nextFeatureId([])).toBe("F-001");
    expect(nextFeatureId(["F-009", "F-015"])).toBe("F-016");
    expect(nextCriterionNumber([{ id: "C1" }, { id: "C3" }])).toBe(4);
    expect(numbered([{ text: "a" }, { id: "C1", text: "b" }, { text: "c" }]).criteria).toEqual([
      { id: "C2", text: "a" },
      { id: "C1", text: "b" },
      { id: "C3", text: "c" },
    ]);
  });
});

describe("the functional operations (KO-403)", () => {
  it("are the ones of the ticket, each write logged", () => {
    expect(functional.operations.map((operation) => operation.id).sort()).toEqual(
      [
        "functional.createFeature",
        "functional.createGroup",
        "functional.deleteFeature",
        "functional.deleteGroup",
        "functional.get",
        "functional.list",
        "functional.moveFeature",
        "functional.updateFeature",
        "functional.updateGroup",
      ].sort(),
    );
    for (const operation of functional.operations) {
      expect(Boolean(operation.log)).toBe(operation.effect === "write");
    }
  });

  it("writes nothing and logs nothing when nothing changes", async () => {
    const { run, writes } = world();
    await run("createGroup", { title: "Rappels", description: "Les rappels." });
    await run("createFeature", { group: "rappels", title: "E-mail", description: "d" });
    const before = writes.length;
    const group = await run("updateGroup", { group: "rappels", baseVersion: 1 });
    const same = await run("updateFeature", { feature: "F-001", baseVersion: 1 });
    const moved = await run("moveFeature", {
      feature: "F-001",
      baseVersion: 1,
      group: "rappels",
    });
    expect([group.changed, same.changed, moved.changed]).toEqual([false, false, false]);
    expect(writes).toHaveLength(before);
    for (const operation of functional.operations) {
      if (["updateGroup", "updateFeature", "moveFeature"].some((n) => operation.id.endsWith(n))) {
        expect(operation.log?.({ input: {}, output: { changed: false } } as never)).toBeNull();
      }
    }
  });

  it("changes a group, joins a pasted title into one line, and numbers same titles apart", async () => {
    const { run } = world();
    await run("createGroup", { title: "Rappels\npar e-mail" });
    const again = await run("createGroup", { title: "Rappels par e-mail" });
    expect(again.group.id).toBe("rappels-par-e-mail-2");
    const out = await run("updateGroup", {
      group: "rappels-par-e-mail",
      baseVersion: 1,
      description: "La veille.",
    });
    expect(out.group).toMatchObject({ title: "Rappels par e-mail", description: "La veille." });
    const spec = await run("list");
    expect(spec.groups.map((group: { id: string }) => group.id)).toEqual([
      "rappels-par-e-mail",
      "rappels-par-e-mail-2",
    ]);
  });

  it("takes the next number when someone else took it first", async () => {
    const { run, ctx } = world();
    await run("createGroup", { title: "Rappels" });
    await run("createFeature", { group: "rappels", title: "E-mail" });
    // What this caller read is older than the store: F-001 looks free.
    const keys = ctx.spec.keys;
    ctx.spec.keys = async (kind) => (kind === "functional.feature" ? [] : keys(kind));
    const out = await run("createFeature", { group: "rappels", title: "SMS" });
    expect(out.feature.id).toBe("F-002");
  });

  it("refuses to delete what a signed version holds, and a group deleted on an older version", async () => {
    const versions = [{ number: "0.1.0", current: true, signed: false }];
    const { run } = world({ versions });
    await run("createGroup", { title: "Rappels" });
    await run("createFeature", { group: "rappels", title: "E-mail" });
    await expect(run("deleteGroup", { group: "rappels", baseVersion: 7 })).rejects.toMatchObject({
      messageKey: "kit.error.editedMeanwhile",
    });
    versions[0]!.signed = true;
    for (const call of [
      run("deleteFeature", { feature: "F-001", baseVersion: 1 }),
      run("deleteGroup", { group: "rappels", baseVersion: 1 }),
    ]) {
      await expect(call).rejects.toMatchObject({ messageKey: "functional.error.signed" });
    }
  });

  it("lists a folder that has features and no group file", async () => {
    const { run, store } = world();
    await run("createGroup", { title: "Rappels" });
    await run("createFeature", { group: "rappels", title: "E-mail" });
    store.delete("functional.group/rappels");
    const spec = await run("list");
    expect(spec.groups).toMatchObject([{ id: "rappels", version: null, featureCount: 1 }]);
  });

  it("gives the client side nothing, and a reader everything without write", async () => {
    const reader = world({ permissions: ["functional.read", "team.members"] });
    expect(await reader.run("list")).toMatchObject({ canWrite: false });
    const client = world({ permissions: ["functional.read"] });
    expect(await client.run("list")).toEqual({
      canWrite: false,
      versions: [],
      groups: [],
      features: [],
    });
    await expect(client.run("get", { feature: "F-001" })).rejects.toThrow();
  });
});

describe("what stays fixed (KO-403)", () => {
  it("never gives a criterion number twice", async () => {
    const { run } = world();
    await run("createGroup", { title: "Rappels" });
    const { feature } = await run("createFeature", {
      group: "rappels",
      title: "E-mail",
      criteria: ["1", "2", "3", "4"],
    });
    const removed = await run("updateFeature", {
      feature: "F-001",
      baseVersion: 1,
      criteria: feature.criteria.slice(0, 3),
    });
    expect(removed.feature.nextCriterion).toBe(5);
    const added = await run("updateFeature", {
      feature: "F-001",
      baseVersion: 2,
      // The old number sent back is not taken either.
      criteria: [...removed.feature.criteria, { id: "C4", text: "5" }],
    });
    expect(added.feature.criteria.at(-1)).toEqual({ id: "C5", text: "5" });
  });

  it("records the current version as the one a feature was added in, not the planned one", async () => {
    const { run } = world();
    await run("createGroup", { title: "Rappels" });
    const out = await run("createFeature", {
      group: "rappels",
      title: "SMS",
      plannedFor: "0.2.0",
    });
    expect(out.feature).toMatchObject({ addedIn: "0.1.0", plannedFor: "0.2.0" });
  });

  it("refuses to change or move a feature of a signed version", async () => {
    const versions = [{ number: "0.1.0", current: true, signed: false }];
    const { run, writes } = world({ versions });
    await run("createGroup", { title: "Rappels" });
    await run("createGroup", { title: "Agenda" });
    await run("createFeature", { group: "rappels", title: "E-mail" });
    versions[0]!.signed = true;
    const before = writes.length;
    for (const call of [
      run("updateFeature", { feature: "F-001", baseVersion: 1, title: "SMS" }),
      run("updateFeature", { feature: "F-001", baseVersion: 1, plannedFor: null }),
      run("moveFeature", { feature: "F-001", baseVersion: 1, group: "agenda" }),
    ]) {
      await expect(call).rejects.toMatchObject({ messageKey: "functional.error.signed" });
    }
    expect(writes).toHaveLength(before);
  });
});
