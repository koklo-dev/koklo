import { reviewAcceptGroupInput, reviewGroupsInput } from "@koklo/kit";
import { describe, expect, it } from "vitest";
import { functional } from "../koklo.module.ts";
import { proposalStateOf, reviewedHow } from "../src/domain/review.ts";
import { FEATURE_KIND, GROUP_KIND } from "../src/domain/spec.ts";
import { world } from "./world.ts";

type How = "proposed" | "accepted" | "modified" | "kept" | "written";

/** A feature as Koklo writes it, as a person reviewed it (before KO-502: kept, no `reviewed`), or wrote it. */
const feature = (id: string, group: string, how: How, plannedFor: string | null = "0.1.0") => ({
  op: "create" as const,
  kind: FEATURE_KIND,
  plannedFor,
  data: {
    id,
    group,
    title: `Fonctionnalité ${id}`,
    summary: `Résumé ${id}`,
    description: "",
    criteria: [{ id: "C1", text: id === "F-003" ? "Un SMS part la veille." : "Ça marche." }],
    ...(how === "written" ? {} : { proposedBy: "koklo" }),
    ...(how === "proposed" ? { toReview: true } : {}),
    ...(how === "accepted" || how === "modified" ? { reviewed: how } : {}),
  },
});

const group = (id: string, title: string, position: number) => ({
  op: "create" as const,
  kind: GROUP_KIND,
  data: { id, title, description: `Le groupe ${title}.`, position },
});

/** Two groups of proposals, a feature a person wrote, and proposals for another version. */
async function seeded(w: ReturnType<typeof world>) {
  await w.ctx.spec.write(group("reservation", "Réservation d’un créneau", 1));
  await w.ctx.spec.write(group("rappels", "Rappels", 2));
  await w.ctx.spec.write(group("vide", "Vide", 3));
  const lines: [string, string, How, string | null][] = [
    ["F-001", "reservation", "accepted", "0.1.0"],
    ["F-002", "reservation", "modified", "0.1.0"],
    ["F-003", "reservation", "proposed", "0.1.0"],
    ["F-004", "reservation", "proposed", "0.1.0"],
    ["F-005", "reservation", "written", "0.1.0"],
    ["F-006", "reservation", "proposed", "0.2.0"],
    ["F-007", "rappels", "kept", "0.1.0"],
  ];
  for (const [id, where, how, planned] of lines) {
    await w.ctx.spec.write(feature(id, where, how, planned));
  }
}

describe("functional.reviewGroups: the Functional page of the Review (KO-502)", () => {
  it("gives the counts, how the reviewed were reviewed, and the groups holding a proposal", async () => {
    const w = world();
    await seeded(w);
    expect(await w.run("reviewGroups")).toEqual({
      version: "0.1.0",
      proposedAt: null,
      toReview: 2,
      reviewed: 3,
      total: 5,
      // A proposal kept before `reviewed` existed counts as accepted.
      accepted: 2,
      modified: 1,
      canAccept: true,
      groups: [
        {
          id: "reservation",
          title: "Réservation d’un créneau",
          description: "Le groupe Réservation d’un créneau.",
          toReview: 2,
          reviewed: 2,
          total: 4,
        },
        {
          id: "rappels",
          title: "Rappels",
          description: "Le groupe Rappels.",
          toReview: 0,
          reviewed: 1,
          total: 1,
        },
      ],
      items: [],
      itemTotal: 0,
      page: 1,
    });
  });

  it("lists a group's proposals with their state, ten a page; a feature a person wrote is none", async () => {
    const w = world();
    await seeded(w);
    const read = await w.run("reviewGroups", { group: "reservation" });
    expect(read.items).toEqual([
      expect.objectContaining({ id: "F-001", kind: "new", state: "accepted" }),
      expect.objectContaining({ id: "F-002", state: "modified" }),
      expect.objectContaining({ id: "F-003", state: "to_review", summary: "Résumé F-003" }),
      expect.objectContaining({ id: "F-004", state: "to_review" }),
    ]);
    expect(read.itemTotal).toBe(4);
    for (let index = 10; index < 22; index += 1) {
      await w.ctx.spec.write(feature(`F-0${index}`, "rappels", "proposed"));
    }
    const second = await w.run("reviewGroups", { group: "rappels", page: 2 });
    expect(second).toMatchObject({ itemTotal: 13, page: 2 });
    expect(second.items.map((item: { id: string }) => item.id)).toEqual([
      "F-019",
      "F-020",
      "F-021",
    ]);
    // Past the last page: the last one.
    expect((await w.run("reviewGroups", { group: "rappels", page: 9 })).page).toBe(2);
  });

  it("finds proposals only, by their words or criteria, in every group", async () => {
    const w = world();
    await seeded(w);
    const found = await w.run("reviewGroups", { query: "sms" });
    expect(found.items.map((item: { id: string }) => item.id)).toEqual(["F-003"]);
    const all = await w.run("reviewGroups", { query: "fonctionnalite" });
    // F-005 was written by a person, F-006 is planned for v0.2.0.
    expect(all.items.map((item: { id: string }) => item.id)).toEqual([
      "F-001",
      "F-002",
      "F-003",
      "F-004",
      "F-007",
    ]);
  });

  it("follows the version asked, and gives nothing to the client side", async () => {
    const w = world();
    await seeded(w);
    expect(await w.run("reviewGroups", { version: "v0.2.0" })).toMatchObject({
      version: "0.2.0",
      toReview: 1,
      total: 1,
      groups: [{ id: "reservation", total: 1 }],
    });
    const client = world({ permissions: ["functional.read"] });
    await seeded(client);
    expect(await client.run("reviewGroups")).toMatchObject({ total: 0, groups: [], version: null });
    const reader = world({ permissions: ["functional.read", "team.members"] });
    await seeded(reader);
    expect((await reader.run("reviewGroups")).canAccept).toBe(false);
  });
});

describe("functional.acceptGroup: accept a whole group (KO-502)", () => {
  it("accepts every proposal still to review in the group and version, in one go", async () => {
    const w = world();
    await seeded(w);
    const before = w.writes.length;
    expect(await w.run("acceptGroup", { group: "reservation" })).toEqual({
      group: "Réservation d’un créneau",
      accepted: 2,
    });
    expect(w.writes.length - before).toBe(2);
    const read = await w.run("reviewGroups", { group: "reservation" });
    expect(read.items.map((item: { state: string }) => item.state)).toEqual([
      "accepted",
      "modified",
      "accepted",
      "accepted",
    ]);
    expect(read).toMatchObject({ toReview: 0, reviewed: 5, accepted: 4, modified: 1 });
    // They stay Koklo's proposals, reviewed as accepted, and the file keeps it.
    expect(w.store.get(`${FEATURE_KIND}/F-003`)?.data).toMatchObject({
      proposedBy: "koklo",
      reviewed: "accepted",
    });
    expect(w.store.get(`${FEATURE_KIND}/F-003`)?.data).not.toHaveProperty("toReview");
    // The proposal of v0.2.0 still waits; the counts of the Review follow.
    expect(w.store.get(`${FEATURE_KIND}/F-006`)?.data).toHaveProperty("toReview", true);
    expect(await w.run("reviewSummary")).toMatchObject({ toReview: 0, reviewed: 5, total: 5 });
    // Nothing left: nothing written, nothing logged.
    expect(await w.run("acceptGroup", { group: "reservation" })).toMatchObject({ accepted: 0 });
    const op = functional.operations.find((item) => item.id === "functional.acceptGroup");
    const input = { projectId: w.ctx.projectId as string, group: "reservation" };
    expect(op?.log?.({ input, output: { group: "Rappels", accepted: 0 } })).toBeNull();
    expect(op?.log?.({ input, output: { group: "Rappels", accepted: 2 } })).toEqual({
      key: "functional.log.groupAccepted",
      params: { group: "Rappels", count: 2 },
    });
  });

  it("is refused for a frozen or signed version, and for an unknown group", async () => {
    const frozen = world({
      versions: [
        { number: "0.1.0", current: true, signed: false, deliverables: { functional: "frozen" } },
      ],
    });
    await seeded(frozen);
    await expect(frozen.run("acceptGroup", { group: "reservation" })).rejects.toMatchObject({
      messageKey: "functional.error.frozen",
    });
    const signed = world({ versions: [{ number: "0.1.0", current: true, signed: true }] });
    await seeded(signed);
    await expect(signed.run("acceptGroup", { group: "reservation" })).rejects.toMatchObject({
      messageKey: "functional.error.signed",
    });
    const w = world();
    await seeded(w);
    await expect(w.run("acceptGroup", { group: "nowhere" })).rejects.toThrow(/No group/);
  });

  it("marks a proposal kept one by one as accepted too", async () => {
    const w = world();
    await seeded(w);
    await w.run("acceptProposed", { proposal: "F-003", baseVersion: 1 });
    const kept = (await w.run("get", { feature: "F-003" })).feature;
    expect(kept).toMatchObject({ proposedBy: "koklo", reviewed: "accepted" });
    expect((await w.run("get", { feature: "F-002" })).feature.reviewed).toBe("modified");
    expect((await w.run("get", { feature: "F-004" })).feature.reviewed).toBeNull();
  });

  it("are the shared operations the Review calls", () => {
    const ops = functional.operations;
    expect(ops.find((op) => op.id === "functional.reviewGroups")?.input).toBe(reviewGroupsInput);
    expect(ops.find((op) => op.id === "functional.acceptGroup")).toMatchObject({
      effect: "write",
      permission: "functional.write",
      input: reviewAcceptGroupInput,
    });
  });
});

describe("how a proposal was reviewed", () => {
  it("is to review, accepted or modified; a kept one with no mark is accepted", () => {
    expect(proposalStateOf({ proposedBy: "koklo", toReview: true })).toBe("to_review");
    expect(proposalStateOf({ proposedBy: "koklo" })).toBe("accepted");
    expect(proposalStateOf({ proposedBy: "koklo", reviewed: "modified" })).toBe("modified");
    expect(
      reviewedHow([{ proposedBy: "koklo" }, { proposedBy: "koklo", reviewed: "modified" }, {}]),
    ).toEqual({ accepted: 1, modified: 1 });
  });
});
