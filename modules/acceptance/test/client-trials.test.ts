import { runOperation } from "@koklo/kit";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { acceptanceCampaigns, acceptanceTrials } from "../src/db/tables.ts";
import { markWorks, readTrials } from "../src/operations/client-trials.ts";
import { readClientWindow } from "../src/operations/client-window.ts";
import { openCampaign } from "../src/operations/open.ts";
import { readOverview } from "../src/operations/overview.ts";
import { proposeCampaign } from "../src/operations/proposal.ts";
import { contextOf, type Options, PROJECT, runDoor } from "./fake.ts";

const MARIE = ["acceptance.clientRead", "acceptance.clientTry", "acceptance.read"];

/** The salon's campaign R-1, open on `a3f9c21`; the context answers as Marie (and may read the team's overview). */
async function opened(options: Options = {}) {
  const context = contextOf({ ...options, permissions: ["acceptance.manage", ...MARIE] });
  await runDoor(proposeCampaign, { projectId: PROJECT }, context.ctx);
  await runOperation(
    openCampaign,
    {
      projectId: PROJECT,
      environment: {
        name: "Recette",
        url: "https://recette.salon-lumiere.fr",
        note: "comme le vrai site, mais rien n’y est payé pour de vrai",
      },
      repository: "atelier-lumiere/portail",
      commit: "a3f9c21",
      endsOn: "2027-03-03",
    },
    context.ctx,
  );
  context.emit.mockClear();
  return context;
}

describe("her trials in Vos essais (KO-1005)", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-02-25T08:30:00Z"));
  });
  afterEach(() => vi.useRealTimers());

  it("gives nothing before the team opened a campaign", async () => {
    const { ctx } = contextOf({ permissions: MARIE });
    expect(await runOperation(readTrials, { projectId: PROJECT }, ctx)).toEqual({
      campaign: null,
      played: 0,
      total: 0,
      groups: [],
      canTry: false,
      agency: "",
    });
    const none = contextOf({
      permissions: MARIE,
      versions: [{ number: "0.1.0", state: "framing" }],
    });
    expect((await runOperation(readTrials, { projectId: PROJECT }, none.ctx)).campaign).toBeNull();
  });

  it("gives her desktop the campaign's days, her trials played and the note (KO-1012, FinMarieEssais)", async () => {
    const before = contextOf({ permissions: MARIE });
    expect(await runOperation(readClientWindow, { projectId: PROJECT }, before.ctx)).toEqual({
      campaign: null,
    });
    const { ctx } = await opened();
    expect(await runOperation(readClientWindow, { projectId: PROJECT }, ctx)).toEqual({
      campaign: {
        startsOn: "2027-02-25",
        endsOn: "2027-03-03",
        state: "open",
        played: 0,
        total: 3,
        minutes: 3,
        note: "comme le vrai site, mais rien n’y est payé pour de vrai",
      },
    });
    await runOperation(markWorks, { projectId: PROJECT, trial: "E-02" }, ctx);
    const after = await runOperation(readClientWindow, { projectId: PROJECT }, ctx);
    expect(after.campaign).toMatchObject({ played: 1, total: 3 });
    expect(JSON.stringify(after)).not.toMatch(/TS-|TK-|a3f9c21/);
    expect(readClientWindow.permission).toBe("acceptance.clientRead");
  });

  it("gives her campaign's test version and her trials by group, in her words only", async () => {
    const { ctx } = await opened();
    const out = await runOperation(readTrials, { projectId: PROJECT }, ctx);
    expect(out.campaign).toEqual({
      endsOn: "2027-03-03",
      environment: {
        name: "Recette",
        url: "https://recette.salon-lumiere.fr",
        note: "comme le vrai site, mais rien n’y est payé pour de vrai",
      },
      state: "open",
    });
    expect(out).toMatchObject({ played: 0, total: 3, canTry: true });
    expect(out.groups.map((group) => [group.id, group.played, group.total, group.state])).toEqual([
      ["prestations", 0, 1, "to_do"],
      ["acompte", 0, 1, "to_do"],
      ["rappels", 0, 1, "to_do"],
    ]);
    const [trial] = out.groups[1]?.trials ?? [];
    expect(trial).toMatchObject({ key: "E-02", state: "to_do", minutes: 3 });
    // Never a scenario, a ticket, a person of the team nor a commit.
    expect(JSON.stringify(out)).not.toMatch(/TS-|TK-|a3f9c21|awa/);
  });

  it("records Ça marche on the campaign's commit, once per event, and the team counts one more check", async () => {
    const { ctx, rows, emit } = await opened();
    const before = await runOperation(readOverview, { projectId: PROJECT }, ctx);
    const out = await runOperation(markWorks, { projectId: PROJECT, trial: "E-02" }, ctx);
    expect(out).toEqual({ trial: "E-02", state: "works", at: "2027-02-25T08:30:00.000Z" });
    expect(rows(acceptanceTrials).find((trial) => trial.number === 2)).toMatchObject({
      state: "works",
      playedCommit: "a3f9c21",
    });
    expect(emit).toHaveBeenCalledTimes(1);
    expect(emit).toHaveBeenCalledWith("acceptance.changed", {});
    const after = await runOperation(readOverview, { projectId: PROJECT }, ctx);
    expect(after.totals.passed).toBe(before.totals.passed + 1);
    const trials = await runOperation(readTrials, { projectId: PROJECT }, ctx);
    expect(trials.played).toBe(1);
    expect(trials.groups[1]).toMatchObject({ played: 1, state: "done" });
    expect(markWorks.log?.({ input: {} as never, output: out })).toEqual({
      key: "acceptance.log.works",
      params: { trial: "E-02" },
    });
  });

  it("refuses an unknown trial, no campaign, and a campaign whose report was sent", async () => {
    const { ctx, rows } = await opened();
    await expect(
      runOperation(markWorks, { projectId: PROJECT, trial: "E-09" }, ctx),
    ).rejects.toMatchObject({ messageKey: "acceptance.error.noTrial" });
    const [campaign] = rows(acceptanceCampaigns);
    if (campaign) campaign.state = "sent";
    await expect(
      runOperation(markWorks, { projectId: PROJECT, trial: "E-01" }, ctx),
    ).rejects.toMatchObject({ messageKey: "acceptance.error.trialsClosed" });
    const read = await runOperation(readTrials, { projectId: PROJECT }, ctx);
    expect(read).toMatchObject({ canTry: false, campaign: { state: "sent" } });
    const empty = contextOf({ permissions: MARIE });
    await expect(
      runOperation(markWorks, { projectId: PROJECT, trial: "E-01" }, empty.ctx),
    ).rejects.toMatchObject({ messageKey: "acceptance.error.noTrials" });
  });

  it("lets a viewer read but not answer, and keeps the answer human", async () => {
    const { rows } = await opened();
    const viewer = contextOf({ permissions: ["acceptance.clientRead"], seed: new Map() });
    expect((await runOperation(readTrials, { projectId: PROJECT }, viewer.ctx)).canTry).toBe(false);
    expect(markWorks.humanOnly).toBe(true);
    expect(markWorks.permission).toBe("acceptance.clientTry");
    expect(readTrials.permission).toBe("acceptance.clientRead");
    expect(rows(acceptanceTrials)).toHaveLength(3);
  });
});
