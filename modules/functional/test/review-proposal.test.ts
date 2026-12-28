import { reviewAcceptProposalInput, reviewProposalOutput } from "@koklo/kit";
import { describe, expect, it } from "vitest";
import { functional } from "../koklo.module.ts";
import { FEATURE_KIND, GROUP_KIND } from "../src/domain/spec.ts";
import { world } from "./world.ts";

const WHY =
  "L’idée dit : « Un rendez-vous sur cinq n’est pas honoré. » Un acompte engage la cliente.";

/** Paiement de l’acompte with three of Koklo's proposals (one reviewed), one written by hand, one for v0.2.0. */
async function seeded(w: ReturnType<typeof world>) {
  await w.ctx.spec.write({
    op: "create",
    kind: GROUP_KIND,
    data: { id: "paiement", title: "Paiement de l’acompte", description: "", position: 1 },
  });
  const lines: [string, "proposed" | "accepted" | "written", string | null, boolean][] = [
    ["F-016", "proposed", "0.1.0", true],
    ["F-017", "proposed", "0.1.0", false],
    ["F-018", "accepted", "0.1.0", false],
    ["F-019", "written", "0.1.0", false],
    ["F-020", "proposed", "0.2.0", false],
  ];
  for (const [id, how, plannedFor, why] of lines) {
    await w.ctx.spec.write({
      op: "create",
      kind: FEATURE_KIND,
      plannedFor,
      data: {
        id,
        group: "paiement",
        title: `Fonctionnalité ${id}`,
        summary: `Résumé ${id}`,
        description: "",
        criteria: [
          { id: "C1", text: "Le montant s’affiche avant le paiement." },
          { id: "C2", text: "Un reçu est envoyé." },
        ],
        ...(how === "written" ? {} : { proposedBy: "koklo" }),
        ...(how === "proposed" ? { toReview: true } : {}),
        ...(how === "accepted" ? { reviewed: "accepted" } : {}),
        ...(why ? { proposedWhy: WHY } : {}),
      },
    });
  }
}

describe("functional.reviewProposal: a proposal's page in the Review (KO-503)", () => {
  it("gives the proposal whole with Koklo's reason, its group's proposals in order and the versions", async () => {
    const w = world();
    await seeded(w);
    const read = await w.run("reviewProposal", { proposal: "F-016" });
    expect(reviewProposalOutput.parse(read)).toEqual(read);
    expect(read).toEqual({
      version: "0.1.0",
      canWrite: true,
      proposal: {
        id: "F-016",
        title: "Fonctionnalité F-016",
        summary: "Résumé F-016",
        criteria: [
          { id: "C1", text: "Le montant s’affiche avant le paiement." },
          { id: "C2", text: "Un reçu est envoyé." },
        ],
        nextCriterion: 3,
        plannedFor: "0.1.0",
        kind: "new",
        state: "to_review",
        reason: WHY,
        baseVersion: 1,
      },
      group: { id: "paiement", title: "Paiement de l’acompte" },
      // What a person wrote is no proposal, and v0.2.0's are another version's.
      siblings: [
        { id: "F-016", state: "to_review" },
        { id: "F-017", state: "to_review" },
        { id: "F-018", state: "accepted" },
      ],
      versions: [
        { number: "0.1.0", current: true },
        { number: "0.2.0", current: false },
      ],
    });
  });

  it("has no reason for an older proposal, and is no page for what a person wrote", async () => {
    const w = world();
    await seeded(w);
    expect((await w.run("reviewProposal", { proposal: "F-017" })).proposal.reason).toBeNull();
    await expect(w.run("reviewProposal", { proposal: "F-019" })).rejects.toThrow(/not a proposal/);
    await expect(w.run("reviewProposal", { proposal: "F-099" })).rejects.toThrow(/No feature/);
    // A version set aside or frozen is not offered.
    const frozen = world({
      versions: [
        { number: "0.1.0", current: true, signed: false },
        { number: "0.2.0", current: false, signed: false, deliverables: { functional: "frozen" } },
      ],
    });
    await seeded(frozen);
    expect((await frozen.run("reviewProposal", { proposal: "F-016" })).versions).toEqual([
      { number: "0.1.0", current: true },
    ]);
  });
});

describe("functional.acceptProposed (KO-503)", () => {
  it("accepts as it is, in the version chosen in Prévu pour", async () => {
    const w = world();
    await seeded(w);
    const out = await w.run("acceptProposed", {
      proposal: "F-016",
      baseVersion: 1,
      plannedFor: "v0.2.0",
    });
    expect(out).toEqual({
      id: "F-016",
      title: "Fonctionnalité F-016",
      plannedFor: "0.2.0",
      reviewed: "accepted",
      version: 2,
    });
    const { feature } = await w.run("get", { feature: "F-016" });
    expect(feature).toMatchObject({
      plannedFor: "0.2.0",
      proposedBy: "koklo",
      reviewed: "accepted",
      proposedWhy: WHY,
    });
    expect(
      (await w.run("list")).features.find((item: { id: string }) => item.id === "F-016"),
    ).toMatchObject({ state: "written" });
    // Later is a choice too.
    await w.run("acceptProposed", { proposal: "F-017", baseVersion: 1, plannedFor: null });
    expect((await w.run("get", { feature: "F-017" })).feature.plannedFor).toBeNull();
  });

  it("accepts with the person's changes as modified, which the Review's banner counts", async () => {
    const w = world();
    await seeded(w);
    const out = await w.run("acceptProposed", {
      proposal: "F-016",
      baseVersion: 1,
      title: "Payer un acompte",
      criteria: [{ id: "C2", text: "Un reçu est envoyé." }, { text: "Remboursée avant 24 h." }],
    });
    expect(out).toMatchObject({ title: "Payer un acompte", reviewed: "modified" });
    const { feature } = await w.run("get", { feature: "F-016" });
    expect(feature.criteria).toEqual([
      { id: "C2", text: "Un reçu est envoyé." },
      { id: "C3", text: "Remboursée avant 24 h." },
    ]);
    expect(await w.run("reviewGroups")).toMatchObject({ accepted: 1, modified: 1, toReview: 1 });
    // The same words sent again are no change.
    const same = await w.run("acceptProposed", {
      proposal: "F-017",
      baseVersion: 1,
      title: "Fonctionnalité F-017",
    });
    expect(same.reviewed).toBe("accepted");
  });

  it("refuses what someone changed meanwhile, what is not to review, and a frozen version", async () => {
    const w = world();
    await seeded(w);
    await w.run("updateFeature", { feature: "F-016", baseVersion: 1, plannedFor: "0.2.0" });
    await expect(
      w.run("acceptProposed", { proposal: "F-016", baseVersion: 1 }),
    ).rejects.toMatchObject({ messageKey: "kit.error.editedMeanwhile" });
    await expect(
      w.run("acceptProposed", { proposal: "F-018", baseVersion: 1 }),
    ).rejects.toMatchObject({ messageKey: "functional.error.notProposed" });
    const frozen = world({
      versions: [
        { number: "0.1.0", current: true, signed: false },
        { number: "0.2.0", current: false, signed: false, deliverables: { functional: "frozen" } },
      ],
    });
    await seeded(frozen);
    await expect(
      frozen.run("acceptProposed", { proposal: "F-016", baseVersion: 1, plannedFor: "0.2.0" }),
    ).rejects.toMatchObject({ messageKey: "functional.error.frozen" });
  });

  it("is the shared write the Review calls, and keepProposed is gone", () => {
    const ops = functional.operations;
    expect(ops.find((op) => op.id === "functional.acceptProposed")).toMatchObject({
      effect: "write",
      permission: "functional.write",
      input: reviewAcceptProposalInput,
    });
    expect(ops.map((op) => op.id as string)).not.toContain("functional.keepProposed");
  });
});

describe("functional.dismissProposed (KO-503)", () => {
  it("removes the proposal, and its number is not given again", async () => {
    const w = world();
    await seeded(w);
    expect(await w.run("dismissProposed", { proposal: "F-016", baseVersion: 1 })).toEqual({
      id: "F-016",
      title: "Fonctionnalité F-016",
      group: "paiement",
    });
    await expect(w.run("get", { feature: "F-016" })).rejects.toThrow();
    const { feature } = await w.run("createFeature", { group: "paiement", title: "Nouvelle" });
    expect(feature.id).toBe("F-021");
  });
});

describe("functional.updateFeature on Koklo's proposal (KO-503)", () => {
  it("accepts it as modified when its content changes, to review or reviewed already", async () => {
    const w = world();
    await seeded(w);
    const toReview = await w.run("updateFeature", {
      feature: "F-016",
      baseVersion: 1,
      title: "Payer un acompte",
    });
    expect(toReview.feature).toMatchObject({ reviewed: "modified", proposedWhy: WHY });
    expect((await w.run("get", { feature: "F-016" })).state).toBe("written");
    const reviewed = await w.run("updateFeature", {
      feature: "F-018",
      baseVersion: 1,
      criteria: [{ id: "C1", text: "Le montant est affiché." }],
    });
    expect(reviewed.feature.reviewed).toBe("modified");
    expect(await w.run("reviewGroups")).toMatchObject({ accepted: 0, modified: 2, toReview: 1 });
  });

  it("leaves it as it was when nothing really changes, or when it is only planned elsewhere", async () => {
    const w = world();
    await seeded(w);
    const same = await w.run("updateFeature", {
      feature: "F-016",
      baseVersion: 1,
      title: "Fonctionnalité F-016",
    });
    expect(same).toMatchObject({ changed: false, feature: { reviewed: null } });
    const moved = await w.run("updateFeature", {
      feature: "F-016",
      baseVersion: 1,
      plannedFor: "0.2.0",
    });
    expect(moved.feature).toMatchObject({ reviewed: null, plannedFor: "0.2.0" });
    // What a person wrote stays theirs.
    const written = await w.run("updateFeature", { feature: "F-019", baseVersion: 1, title: "X" });
    expect(written.feature).toMatchObject({ proposedBy: null, reviewed: null });
  });
});
