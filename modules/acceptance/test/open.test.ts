import { runOperation } from "@koklo/kit";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  acceptanceCampaigns,
  acceptanceProposals,
  acceptanceScenarios,
  acceptanceTrials,
} from "../src/db/tables.ts";
import { openCampaign } from "../src/operations/open.ts";
import { proposeCampaign } from "../src/operations/proposal.ts";
import { contextOf, type Options, PROJECT, runDoor } from "./fake.ts";

const FORM = {
  projectId: PROJECT,
  environment: {
    name: "Recette",
    url: "https://recette.portail.fr",
    note: "Carte 4242 4242 4242 4242",
  },
  repository: "atelier-lumiere/portail",
  commit: "A3F9C21",
  endsOn: "2027-03-04",
};

/** A context whose proposal already waits, as the proposal page leaves it. */
async function proposed(options: Options = {}) {
  const context = contextOf(options);
  await runDoor(proposeCampaign, { projectId: PROJECT }, context.ctx);
  context.emit.mockClear();
  return context;
}

describe("acceptance.open (KO-1002)", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-02-25T08:30:00Z"));
  });
  afterEach(() => vi.useRealTimers());

  it("opens R-1 with its scenarios and the proposal's trials, moves the version and tells the client", async () => {
    const { ctx, rows, call, notify, send, emit } = await proposed();
    const out = await runOperation(openCampaign, FORM, ctx);
    expect(out).toEqual({
      campaign: "R-1",
      version: "0.1.0",
      commit: "a3f9c21",
      scenarios: 7,
      trials: 3,
      notified: 1,
    });
    const [campaign] = rows(acceptanceCampaigns);
    expect(campaign).toMatchObject({
      number: 1,
      state: "open",
      environmentName: "Recette",
      environmentUrl: "https://recette.portail.fr",
      environmentNote: "Carte 4242 4242 4242 4242",
      repository: "atelier-lumiere/portail",
      commit: "a3f9c21",
      startsOn: "2027-02-25",
      endsOn: "2027-03-04",
      openedBy: "awa",
    });
    expect(((campaign?.groups ?? []) as { id: string }[]).map((group) => group.id)).toEqual([
      "prestations",
      "acompte",
      "rappels",
    ]);
    expect(rows(acceptanceScenarios).map((scenario) => scenario.scenarioId)).toContain("TS-016-2");
    expect(rows(acceptanceScenarios)).toHaveLength(7);
    expect(rows(acceptanceTrials).every((trial) => trial.campaignId === campaign?.id)).toBe(true);
    expect(rows(acceptanceProposals)[0]).toMatchObject({ campaignId: campaign?.id });
    expect(rows(acceptanceProposals)[0]?.openedAt).toBeInstanceOf(Date);
    expect(call).toHaveBeenCalledWith("versions.markAcceptance", {
      projectId: PROJECT,
      version: "0.1.0",
    });
    expect(notify).toHaveBeenCalledWith(
      expect.objectContaining({ to: { holding: "acceptance.clientTry" }, app: "acceptance" }),
    );
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({ to: { email: "marie@salon.fr" }, organizationId: "org" }),
    );
    expect(emit).toHaveBeenCalledTimes(1);
    expect(emit).toHaveBeenCalledWith("acceptance.changed", {});
    expect(openCampaign.log?.({ input: {} as never, output: out })).toEqual({
      key: "acceptance.log.opened",
      params: { campaign: "R-1", version: "0.1.0", commit: "a3f9c21" },
    });
  });

  it("writes only to the client's joined people, and opens even when they cannot be read", async () => {
    const clients = [
      { name: "Marie", email: "marie@salon.fr", state: "joined", role: "client" },
      { name: "Paul", email: "paul@salon.fr", state: "invited", role: "client" },
      { name: "Léa", email: "lea@salon.fr", state: "joined", role: "business" },
    ];
    const first = await proposed({ clients });
    await runOperation(openCampaign, FORM, first.ctx);
    expect(first.send).toHaveBeenCalledTimes(1);
    const second = await proposed({ clients: "fails" });
    const out = await runOperation(openCampaign, FORM, second.ctx);
    expect(out.campaign).toBe("R-1");
    expect(second.send).not.toHaveBeenCalled();
    expect(second.notify).toHaveBeenCalled();
  });

  it("takes the next number after the project's earlier campaigns", async () => {
    const { ctx, rows } = await proposed();
    rows(acceptanceCampaigns).push({
      id: "old",
      projectId: PROJECT,
      version: "0.0.9",
      number: 2,
      state: "signed",
    });
    expect((await runOperation(openCampaign, FORM, ctx)).campaign).toBe("R-3");
  });

  it("refuses a campaign already open, and a second opening at the same moment", async () => {
    const { ctx, db } = await proposed();
    await runOperation(openCampaign, FORM, ctx);
    await expect(runOperation(openCampaign, FORM, ctx)).rejects.toMatchObject({
      code: "CONFLICT",
      messageKey: "acceptance.error.alreadyOpen",
      params: { key: "R-1", version: "0.1.0" },
    });
    db.tryLock.mockResolvedValueOnce(false);
    await expect(runOperation(openCampaign, FORM, ctx)).rejects.toMatchObject({
      code: "CONFLICT",
      messageKey: "acceptance.error.alreadyOpen",
    });
  });

  it("refuses a version not in construction, not built, or with no proposal waiting", async () => {
    const delivered = contextOf({ versions: [{ number: "0.1.0", state: "delivered" }] });
    await expect(runOperation(openCampaign, FORM, delivered.ctx)).rejects.toMatchObject({
      messageKey: "acceptance.error.notInConstruction",
    });
    const building = contextOf({ tickets: { total: 14, done: 11 } });
    await expect(runOperation(openCampaign, FORM, building.ctx)).rejects.toMatchObject({
      messageKey: "acceptance.error.notBuilt",
      params: { version: "0.1.0", count: 3 },
    });
    const none = contextOf();
    await expect(runOperation(openCampaign, FORM, none.ctx)).rejects.toMatchObject({
      messageKey: "acceptance.error.noProposal",
    });
    const unsigned = contextOf({ versions: [{ number: "0.1.0", state: "framing" }] });
    await expect(runOperation(openCampaign, FORM, unsigned.ctx)).rejects.toMatchObject({
      messageKey: "acceptance.error.noSignedVersion",
    });
  });

  it("refuses an end before today in the organization's time zone, and a bad address or commit", async () => {
    const { ctx, rows } = await proposed();
    await expect(
      runOperation(openCampaign, { ...FORM, endsOn: "2027-02-24" }, ctx),
    ).rejects.toMatchObject({
      messageKey: "acceptance.error.endsBefore",
      params: { date: "2027-02-25" },
    });
    await expect(
      runOperation(openCampaign, { ...FORM, commit: "main" }, ctx),
    ).rejects.toBeDefined();
    await expect(
      runOperation(
        openCampaign,
        { ...FORM, environment: { ...FORM.environment, url: "ftp://recette.portail.fr" } },
        ctx,
      ),
    ).rejects.toBeDefined();
    expect(rows(acceptanceCampaigns)).toEqual([]);
  });

  it("is irreversible and asks acceptance.manage", () => {
    expect(openCampaign.effect).toBe("irreversible");
    expect(openCampaign.permission).toBe("acceptance.manage");
  });
});
