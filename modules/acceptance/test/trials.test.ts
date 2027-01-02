import { runOperation } from "@koklo/kit";
import { describe, expect, it } from "vitest";
import { acceptanceCampaigns, acceptanceProposals, acceptanceTrials } from "../src/db/tables.ts";
import { proposeCampaign } from "../src/operations/proposal.ts";
import { addTrial, editTrial, removeTrial } from "../src/operations/trials.ts";
import { contextOf, PROJECT, runDoor } from "./fake.ts";

const TRIAL = {
  projectId: PROJECT,
  group: "acompte",
  features: ["F-016", "F-016"],
  title: "Payer avec une carte refusée",
  expected: ["Le salon dit que la carte est refusée"],
};

async function proposed() {
  const context = contextOf();
  await runDoor(proposeCampaign, { projectId: PROJECT }, context.ctx);
  context.emit.mockClear();
  return context;
}

describe("the proposal's trials (KO-1002)", () => {
  it("adds a trial with the next number, the team's, 3 minutes by default", async () => {
    const { ctx, rows, emit } = await proposed();
    const out = await runOperation(addTrial, TRIAL, ctx);
    expect(out).toEqual({ version: "0.1.0", trial: "E-04" });
    expect(rows(acceptanceTrials).at(-1)).toMatchObject({
      number: 4,
      groupId: "acompte",
      featureIds: ["F-016"],
      steps: [],
      minutes: 3,
      position: 3,
      campaignId: null,
      namedBy: "team",
    });
    expect(emit).toHaveBeenCalledTimes(1);
    expect(addTrial.log?.({ input: {} as never, output: out })).toEqual({
      key: "acceptance.log.trialAdded",
      params: { trial: "E-04" },
    });
  });

  it("refuses a group or a feature the signed version does not hold", async () => {
    const { ctx } = await proposed();
    await expect(runOperation(addTrial, { ...TRIAL, group: "inconnu" }, ctx)).rejects.toMatchObject(
      { messageKey: "acceptance.error.trialPlace" },
    );
    await expect(
      runOperation(addTrial, { ...TRIAL, features: ["F-020"] }, ctx),
    ).rejects.toMatchObject({ messageKey: "acceptance.error.trialPlace" });
  });

  it("changes only what is given, by the trial's key, and makes it the team's", async () => {
    const { ctx, rows } = await proposed();
    const out = await runOperation(
      editTrial,
      { projectId: PROJECT, trial: "e-2", title: "Payer 10 €", minutes: 5 },
      ctx,
    );
    expect(out).toEqual({ version: "0.1.0", trial: "E-02" });
    const trial = rows(acceptanceTrials).find((item) => item.number === 2);
    expect(trial).toMatchObject({ title: "Payer 10 €", minutes: 5, namedBy: "team" });
    expect(trial?.expected).not.toEqual([]);
    await runOperation(
      editTrial,
      { projectId: PROJECT, trial: "E-02", steps: ["Ouvrir"], expected: ["Ça marche"] },
      ctx,
    );
    expect(rows(acceptanceTrials).find((item) => item.number === 2)).toMatchObject({
      title: "Payer 10 €",
      steps: ["Ouvrir"],
      expected: ["Ça marche"],
    });
    await expect(
      runOperation(editTrial, { projectId: PROJECT, trial: "E-09", title: "x" }, ctx),
    ).rejects.toMatchObject({ code: "NOT_FOUND", messageKey: "acceptance.error.noTrial" });
  });

  it("removes a trial not played yet, and keeps one the client played", async () => {
    const { ctx, rows } = await proposed();
    const out = await runOperation(removeTrial, { projectId: PROJECT, trial: "E-01" }, ctx);
    expect(out.trial).toBe("E-01");
    expect(rows(acceptanceTrials).map((trial) => trial.number)).toEqual([2, 3]);
    const played = rows(acceptanceTrials)[0] as Record<string, unknown>;
    played.state = "works";
    await expect(
      runOperation(removeTrial, { projectId: PROJECT, trial: "E-02" }, ctx),
    ).rejects.toMatchObject({ code: "CONFLICT", messageKey: "acceptance.error.trialPlayed" });
    expect(editTrial.log?.({ input: {} as never, output: out })).toMatchObject({
      key: "acceptance.log.trialEdited",
    });
    expect(removeTrial.log?.({ input: {} as never, output: out })).toMatchObject({
      key: "acceptance.log.trialRemoved",
    });
  });

  it("edits the open campaign's trials once it runs, and none after it was sent", async () => {
    const { ctx, rows } = await proposed();
    const campaign = { id: "c1", projectId: PROJECT, version: "0.1.0", number: 1, state: "open" };
    rows(acceptanceCampaigns).push(campaign);
    const [proposal] = await ctx.db.select(acceptanceProposals, {});
    await ctx.db.update(
      acceptanceTrials,
      { proposalId: proposal?.id },
      { campaignId: campaign.id },
    );
    await ctx.db.update(
      acceptanceProposals,
      { id: proposal?.id },
      { campaignId: campaign.id, openedAt: new Date() },
    );
    await runOperation(addTrial, TRIAL, ctx);
    expect(rows(acceptanceTrials).at(-1)).toMatchObject({ number: 4, campaignId: campaign.id });
    (rows(acceptanceCampaigns)[0] as Record<string, unknown>).state = "sent";
    await expect(runOperation(addTrial, TRIAL, ctx)).rejects.toMatchObject({
      messageKey: "acceptance.error.noProposal",
    });
  });

  it("refuses when nothing is proposed", async () => {
    const { ctx } = contextOf();
    await expect(
      runOperation(removeTrial, { projectId: PROJECT, trial: "E-01" }, ctx),
    ).rejects.toMatchObject({ messageKey: "acceptance.error.noProposal" });
  });
});
