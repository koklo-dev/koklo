import { runOperation } from "@koklo/kit";
import { describe, expect, it } from "vitest";
import {
  acceptanceCampaigns,
  acceptanceReleaseNotes,
  acceptanceReports,
  acceptanceReturns,
  acceptanceRuns,
  acceptanceScenarios,
  acceptanceTrials,
} from "../src/db/tables.ts";
import {
  fingerprintOf,
  firstMissing,
  isTrialPlayed,
  type ReportContent,
  reportReadiness,
  stableJson,
} from "../src/domain/report.ts";
import { openCampaign } from "../src/operations/open.ts";
import { readOverview } from "../src/operations/overview.ts";
import { proposeCampaign } from "../src/operations/proposal.ts";
import { readReport, sendReport, withdrawReport } from "../src/operations/report.ts";
import acceptanceAttention from "../src/ui/client/attention.ts";
import { contextOf, type Options, PROJECT, runDoor } from "./fake.ts";

type Row = Record<string, unknown>;

const FACTS = {
  trials: { played: 12, total: 12 },
  blocking: [],
  toClassify: 0,
  checks: { passed: 84, total: 84 },
  notes: "koklo" as const,
};

/** Campaign R-1 open on a3f9c21 for v0.1.0, its trials and scenarios as the proposal made them. */
async function withCampaign(options: Options = {}) {
  const context = contextOf({
    names: { awa: "Awa Ndiaye" },
    versions: [{ number: "0.1.0", state: "acceptance" }],
    project: { repoOwner: "atelier-lumiere", repoName: "portail" },
    clients: [
      {
        name: "Marie Lefèvre",
        email: "marie@salon.fr",
        state: "joined",
        role: "client",
        company: "Salon Lumière",
      } as never,
    ],
    ...options,
    calls: {
      "tickets.defects": () => ({
        defects: [{ key: "TK-115", returnId: "r-blocking", state: "in_progress", doneAt: null }],
      }),
      ...options.calls,
    },
  });
  await runDoor(proposeCampaign, { projectId: PROJECT }, context.ctx);
  context.call.mockImplementationOnce(async () => ({
    versions: [{ number: "0.1.0", state: "construction" }],
  }));
  context.call.mockImplementationOnce(async () => ({ tickets: { total: 14, done: 14 } }));
  await runOperation(
    openCampaign,
    {
      projectId: PROJECT,
      environment: { name: "Recette", url: "https://recette.salon-lumiere.fr", note: "" },
      repository: "atelier-lumiere/portail",
      commit: "a3f9c21",
      endsOn: "2027-03-03",
    },
    context.ctx,
  );
  const campaign = context.rows(acceptanceCampaigns)[0] as Row & { id: string };
  context.emit.mockClear();
  context.notify.mockClear();
  context.send.mockClear();
  return { ...context, campaign };
}

/** Everything played and passing, the notes written: the report is ready. */
async function readyCampaign(options: Options = {}) {
  const context = await withCampaign(options);
  for (const row of context.rows(acceptanceTrials)) Object.assign(row, { state: "works" });
  for (const row of context.rows(acceptanceScenarios)) Object.assign(row, { result: "passed" });
  await context.db.insert(acceptanceReleaseNotes, {
    projectId: PROJECT,
    campaignId: context.campaign.id,
    lines: [{ group: "acompte", text: "Un acompte de 10 € confirme le rendez-vous." }],
    later: null,
    writtenBy: "koklo",
    writtenAt: new Date(),
  } as never);
  return context;
}

describe("the acceptance report, pure (KO-1009)", () => {
  it("is ready once the four conditions are met, and names the first one missing", () => {
    expect(reportReadiness(FACTS).ready).toBe(true);
    expect(firstMissing(reportReadiness(FACTS).conditions)).toBeNull();
    const waiting = reportReadiness({
      ...FACTS,
      trials: { played: 7, total: 12 },
      blocking: [{ ticket: "TK-115", state: "in_progress" }],
    });
    expect(waiting.ready).toBe(false);
    expect(waiting.conditions.map((condition) => condition.met)).toEqual([
      false,
      false,
      true,
      true,
    ]);
    expect(waiting.conditions[1]).toMatchObject({ ticket: "TK-115", state: "in_progress" });
    expect(firstMissing(waiting.conditions)).toBe("trials");
    expect(firstMissing(reportReadiness({ ...FACTS, toClassify: 1 }).conditions)).toBe("blocking");
    expect(
      firstMissing(reportReadiness({ ...FACTS, checks: { passed: 0, total: 0 } }).conditions),
    ).toBe("checks");
    expect(firstMissing(reportReadiness({ ...FACTS, notes: null }).conditions)).toBe("notes");
  });

  it("counts a trial played once it works or her return waits, and fingerprints the same content alike", async () => {
    expect(["to_do", "works", "returned", "to_replay"].map(isTrialPlayed)).toEqual([
      false,
      true,
      true,
      false,
    ]);
    expect(stableJson({ b: 1, a: [{ d: null, c: "x" }], e: undefined })).toBe(
      '{"a":[{"c":"x","d":null}],"b":1}',
    );
    const content = { version: "0.1.0", commit: "a3f9c21" } as unknown as ReportContent;
    const same = { commit: "a3f9c21", version: "0.1.0" } as unknown as ReportContent;
    expect(await fingerprintOf(content)).toBe(await fingerprintOf(same));
    expect(await fingerprintOf(content)).toMatch(/^[0-9a-f]{64}$/);
    expect(await fingerprintOf({ ...content, commit: "b" } as ReportContent)).not.toBe(
      await fingerprintOf(content),
    );
  });

  it("puts the report sent on her desktop's card, and nothing before or after", () => {
    expect(acceptanceAttention({ campaign: { state: "sent" } }, "fr")).toEqual([
      expect.objectContaining({
        id: "acceptance-report",
        path: "/",
        title: "Votre procès-verbal est prêt à signer",
      }),
    ]);
    expect(acceptanceAttention({ campaign: { state: "open" } }, "fr")).toEqual([]);
    expect(acceptanceAttention(null, "fr")).toEqual([]);
  });
});

describe("the acceptance report (KO-1009)", () => {
  it("waits on 7 trials of 12 and TK-115, names the commit, and refuses to send (FinRecettePVPasPret)", async () => {
    const context = await withCampaign();
    const trials = context.rows(acceptanceTrials);
    for (const [index, row] of trials.entries()) {
      Object.assign(row, { state: index === 0 ? "works" : "to_do" });
    }
    for (const row of context.rows(acceptanceScenarios)) Object.assign(row, { result: "passed" });
    await context.db.insert(acceptanceReturns, {
      id: "r-blocking",
      projectId: PROJECT,
      campaignId: context.campaign.id,
      title: "Le rappel part à 17 h",
      origin: "trial",
      featureIds: [],
      class: "blocking",
      ticket: "TK-115",
    } as never);
    const read = await runOperation(readReport, { projectId: PROJECT }, context.ctx);
    expect(read.ready).toBe(false);
    expect(read.conditions).toEqual([
      { id: "trials", met: false, played: 1, total: trials.length },
      {
        id: "blocking",
        met: false,
        ticket: "TK-115",
        state: "in_progress",
        count: 1,
        toClassify: 0,
      },
      { id: "checks", met: true, passed: 7, total: 7 },
      { id: "notes", met: false, by: null },
    ]);
    expect(read.content).toMatchObject({
      version: "0.1.0",
      startsOn: expect.any(String),
      endsOn: "2027-03-03",
      commit: "a3f9c21",
      returns: { toFix: 1, fixed: 0, changes: 0 },
      signer: { name: "Marie Lefèvre", company: "Salon Lumière" },
    });
    expect(read.sent).toBeNull();
    expect(read.canManage).toBe(true);
    await expect(
      runOperation(sendReport, { projectId: PROJECT }, context.ctx),
    ).rejects.toMatchObject({
      messageKey: "acceptance.error.notReady",
      params: { condition: "trials" },
    });
    const overview = await runOperation(readOverview, { projectId: PROJECT }, context.ctx);
    expect(overview.report).toBe("not_ready");
  });

  it("sends the report ready: frozen on a3f9c21, its content fingerprinted, Marie told", async () => {
    const context = await readyCampaign();
    await context.db.insert(acceptanceReturns, {
      projectId: PROJECT,
      campaignId: context.campaign.id,
      title: "Le bouton est un peu pâle",
      origin: "review",
      featureIds: [],
      class: "minor",
      ticket: "TK-116",
    } as never);
    expect((await runOperation(readOverview, { projectId: PROJECT }, context.ctx)).report).toBe(
      "ready",
    );
    const sent = await runOperation(sendReport, { projectId: PROJECT }, context.ctx);
    expect(sent).toMatchObject({ campaign: "R-1", commit: "a3f9c21", notified: 1 });
    expect(context.campaign).toMatchObject({ state: "sent", frozenAt: expect.any(Date) });
    const [report] = context.rows(acceptanceReports) as (Row & { content: ReportContent })[];
    expect(report).toMatchObject({ number: 1, commit: "a3f9c21", sentBy: "awa" });
    expect(report?.fingerprint).toBe(await fingerprintOf(report?.content as ReportContent));
    // A minor defect does not stop it, and its Retours row names it.
    expect(report?.content.minor).toEqual(["Le bouton est un peu pâle"]);
    expect(context.notify).toHaveBeenCalledWith(
      expect.objectContaining({ to: { holding: "acceptance.sign" }, app: "acceptance", path: "/" }),
    );
    expect(context.send).toHaveBeenCalledWith(
      expect.objectContaining({
        to: { email: "marie@salon.fr" },
        content: expect.objectContaining({
          subject: { key: "acceptance.mail.reportSubject", params: { version: "0.1.0" } },
        }),
      }),
    );
    expect(context.emit).toHaveBeenCalledTimes(1);
    expect(sendReport.log?.({ input: { projectId: PROJECT }, output: sent })).toEqual({
      key: "acceptance.log.reportSent",
      params: { campaign: "R-1", commit: "a3f9c21" },
    });
    const read = await runOperation(readReport, { projectId: PROJECT }, context.ctx);
    expect(read.sent).toEqual({ at: expect.any(String), by: "Awa Ndiaye" });
    expect((await runOperation(readOverview, { projectId: PROJECT }, context.ctx)).report).toBe(
      "sent",
    );
    await expect(
      runOperation(sendReport, { projectId: PROJECT }, context.ctx),
    ).rejects.toMatchObject({ messageKey: "acceptance.error.reportSent" });
  });

  it("withdraws it: her signature is no longer offered and the campaign takes the newer run", async () => {
    const context = await readyCampaign();
    await runOperation(sendReport, { projectId: PROJECT }, context.ctx);
    await context.db.insert(acceptanceRuns, {
      projectId: PROJECT,
      campaignId: context.campaign.id,
      repository: "atelier-lumiere/portail",
      commit: "b7e0d14",
      total: 1,
      passed: 1,
      tags: {},
      createdAt: new Date("2030-01-01T00:00:00Z"),
    } as never);
    const read = await runOperation(readReport, { projectId: PROJECT }, context.ctx);
    expect(read.newerCommit).toBe("b7e0d14");
    const withdrawn = await runOperation(withdrawReport, { projectId: PROJECT }, context.ctx);
    expect(withdrawn).toEqual({ campaign: "R-1", commit: "b7e0d14" });
    expect(context.campaign).toMatchObject({ state: "open", frozenAt: null, commit: "b7e0d14" });
    expect(context.rows(acceptanceReports)[0]).toMatchObject({ withdrawnAt: expect.any(Date) });
    expect((await runOperation(readReport, { projectId: PROJECT }, context.ctx)).sent).toBeNull();
    await expect(
      runOperation(withdrawReport, { projectId: PROJECT }, context.ctx),
    ).rejects.toMatchObject({ messageKey: "acceptance.error.notSent" });
    expect(withdrawReport.log?.({ input: { projectId: PROJECT }, output: withdrawn })).toEqual({
      key: "acceptance.log.reportWithdrawn",
      params: { campaign: "R-1" },
    });
  });

  it("withdraws without a newer run, and reads without the project's people", async () => {
    const context = await readyCampaign({ clients: "fails", project: "fails" });
    await runOperation(sendReport, { projectId: PROJECT }, context.ctx);
    expect(context.send).not.toHaveBeenCalled();
    const withdrawn = await runOperation(withdrawReport, { projectId: PROJECT }, context.ctx);
    expect(withdrawn.commit).toBe("a3f9c21");
    const read = await runOperation(readReport, { projectId: PROJECT }, context.ctx);
    expect(read.content).toMatchObject({ project: "", signer: null });
  });
});
