import { describe, expect, it } from "vitest";
import { acceptanceCampaigns, acceptanceReports } from "../src/db/tables.ts";
import { readSigned } from "../src/operations/signed.ts";
import { contextOf, PROJECT, runDoor } from "./fake.ts";

type Row = Record<string, unknown>;

const campaign = (state: string): Row => ({
  id: "c1",
  organizationId: "org",
  projectId: PROJECT,
  version: "0.1.0",
  number: 1,
  state,
  openedAt: new Date(Date.UTC(2027, 1, 25)),
});
const report = (facts: Row): Row => ({
  id: "r1",
  organizationId: "org",
  campaignId: "c1",
  commit: "a3f9c21",
  decision: "accepted",
  signedBy: "marie",
  signedAt: new Date(Date.UTC(2027, 2, 3, 10)),
  sentAt: new Date(Date.UTC(2027, 2, 2)),
  withdrawnAt: null,
  ...facts,
});

describe("acceptance.signed (sprint 11)", () => {
  it("gives the report the client accepted, with her name", async () => {
    const seed = new Map<unknown, Row[]>([
      [acceptanceCampaigns, [campaign("signed")]],
      [acceptanceReports, [report({ decision: "reserves" })]],
    ]);
    const { ctx } = contextOf({ seed, names: { marie: "Marie" } });
    expect(await runDoor(readSigned, { projectId: PROJECT, version: "v0.1.0" }, ctx)).toEqual({
      signed: {
        campaign: "R-1",
        commit: "a3f9c21",
        decision: "reserves",
        at: "2027-03-03T10:00:00.000Z",
        signer: "Marie",
      },
    });
  });

  it("gives nothing while the campaign is not signed, or without a signed report", async () => {
    const open = contextOf({
      seed: new Map<unknown, Row[]>([[acceptanceCampaigns, [campaign("sent")]]]),
    });
    expect(await runDoor(readSigned, { projectId: PROJECT, version: "0.1.0" }, open.ctx)).toEqual({
      signed: null,
    });
    const none = contextOf({
      seed: new Map<unknown, Row[]>([
        [acceptanceCampaigns, [campaign("signed")]],
        [acceptanceReports, [report({ decision: "refused" })]],
      ]),
    });
    expect(await runDoor(readSigned, { projectId: PROJECT, version: "0.1.0" }, none.ctx)).toEqual({
      signed: null,
    });
    const nobody = contextOf({
      seed: new Map<unknown, Row[]>([
        [acceptanceCampaigns, [campaign("signed")]],
        [acceptanceReports, [report({ signedBy: null })]],
      ]),
    });
    expect(
      await runDoor(readSigned, { projectId: PROJECT, version: "0.1.0" }, nobody.ctx),
    ).toMatchObject({
      signed: { signer: null },
    });
  });
});
