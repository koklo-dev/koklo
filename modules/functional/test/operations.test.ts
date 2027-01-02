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
  it("are the ones of the ticket, each write or irreversible call logged", () => {
    expect(functional.operations.map((operation) => operation.id).sort()).toEqual(
      [
        "functional.createFeature",
        "functional.createGroup",
        "functional.deleteFeature",
        "functional.deleteGroup",
        "functional.dismissProposed",
        "functional.get",
        "functional.acceptProposed",
        "functional.list",
        "functional.moveFeature",
        "functional.removeEvolution",
        "functional.reviewSummary",
        "functional.reviewGroups",
        "functional.acceptGroup",
        "functional.reviewProposal",
        "functional.search",
        "functional.stopProposal",
        "functional.updateFeature",
        "functional.updateGroup",
        "functional.clientSpec",
        "functional.signedSpec",
        "functional.validateGroup",
        "functional.validationProgress",
        "functional.requestChange",
        "functional.answerChange",
        "functional.planRequest",
        "functional.changes",
        "functional.diff",
        "functional.requested",
        "functional.clientChanges",
        "functional.validateChange",
      ].sort(),
    );
    for (const operation of functional.operations) {
      expect(Boolean(operation.log)).toBe(operation.effect !== "read");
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
      version: null,
      groups: [],
      features: [],
      total: 0,
      toReview: 0,
      proposal: null,
      page: 1,
      pageSize: null,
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

describe("the list's filters and pages (KO-404)", () => {
  async function twelve() {
    const made = world();
    await made.run("createGroup", { title: "Prestations" });
    await made.run("createGroup", { title: "Réservation" });
    for (let index = 1; index <= 3; index += 1) {
      await made.run("createFeature", { group: "prestations", title: `P${index}` });
    }
    for (let index = 4; index <= 15; index += 1) {
      await made.run("createFeature", {
        group: "reservation",
        title: `R${index}`,
        criteria: ["Un.", "Deux."],
        ...(index === 15 ? { plannedFor: "0.2.0" } : {}),
      });
    }
    return made;
  }
  const ids = (out: { features: { id: string }[] }) => out.features.map((feature) => feature.id);

  it("gives a group's features ten at a time, with the total", async () => {
    const { run } = await twelve();
    const first = await run("list", { group: "reservation", page: 1 });
    expect(ids(first)).toEqual(
      Array.from({ length: 10 }, (_, i) => `F-${String(i + 4).padStart(3, "0")}`),
    );
    expect(first).toMatchObject({ total: 12, page: 1, pageSize: 10 });
    const second = await run("list", { group: "reservation", page: 2 });
    expect(ids(second)).toEqual(["F-014", "F-015"]);
    // Past the last page, the last one is given.
    expect(await run("list", { group: "reservation", page: 9 })).toMatchObject({ page: 2 });
    expect(await run("list", { pageSize: 0 })).toMatchObject({ features: [], total: 15 });
    // Nothing asked: every feature, as before.
    expect((await run("list")).features).toHaveLength(15);
  });

  it("filters on the planned version alone, the counts following", async () => {
    const { run } = await twelve();
    const next = await run("list", { group: "reservation", version: "v0.2.0", page: 1 });
    expect(ids(next)).toEqual(["F-015"]);
    expect(next).toMatchObject({ total: 1, version: "0.2.0" });
    // A group of other versions' features only is left out of a version's list (KO-604).
    expect(next.groups).toMatchObject([
      { id: "reservation", featureCount: 1, criteriaCount: 2, state: "written" },
    ]);
    expect(await run("list", { version: "current" })).toMatchObject({
      version: "0.1.0",
      total: 14,
    });
    expect(await run("list", { version: "all" })).toMatchObject({ version: null, total: 15 });
  });

  it("gives everything as current when no version is unsigned, and nothing for an unknown group", async () => {
    const versions = [{ number: "0.1.0", current: true, signed: false }];
    const { run } = world({ versions });
    await run("createGroup", { title: "Rappels" });
    await run("createFeature", { group: "rappels", title: "E-mail" });
    versions[0]!.signed = true;
    expect(await run("list", { version: "current" })).toMatchObject({ version: null, total: 1 });
    expect(await run("list", { group: "nowhere", page: 1 })).toMatchObject({
      features: [],
      total: 0,
      page: 1,
    });
  });

  it("says what a signed version holds is frozen", async () => {
    const versions = [{ number: "0.1.0", current: true, signed: false }];
    const { run } = world({ versions });
    await run("createGroup", { title: "Rappels" });
    await run("createFeature", { group: "rappels", title: "E-mail" });
    versions[0]!.signed = true;
    const out = await run("list");
    expect(out.features[0].state).toBe("frozen");
    expect(out.groups[0]).toMatchObject({ state: "frozen", locked: true });
    expect((await run("get", { feature: "F-001" })).state).toBe("frozen");
  });
});
