import { runOperation } from "@koklo/kit";
import { describe, expect, it } from "vitest";
import {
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
import { readOverview } from "../src/operations/overview.ts";
import { readReport, sendReport, withdrawReport } from "../src/operations/report.ts";
import acceptanceAttention from "../src/ui/client/attention.ts";
import { PROJECT } from "./fake.ts";
import { readyCampaign, withCampaign } from "./report-fixture.ts";

type Row = Record<string, unknown>;

const FACTS = {
  trials: { played: 12, total: 12 },
  blocking: [],
  toClassify: 0,
  checks: { passed: 84, total: 84 },
  notes: "koklo" as const,
};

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
    expect(acceptanceAttention({ campaign: { state: "signed" } }, "fr")).toEqual([]);
    expect(acceptanceAttention(null, "fr")).toEqual([]);
  });
});

describe("her desktop's card while she plays (KO-1012)", () => {
  it("asks the trials left and says the report to sign, not yet possible (FinMarieEssais)", () => {
    const open = { state: "open", played: 7, total: 12, minutes: 3 };
    expect(acceptanceAttention({ campaign: open }, "fr")).toEqual([
      {
        id: "acceptance-trials",
        path: "/",
        title: "Faire 5 essais sur la version de test",
        detail: "7 faits sur 12 · 3 minutes chacun environ",
        action: "Continuer",
      },
      {
        id: "acceptance-sign",
        title: "Signer le procès-verbal",
        detail: "Possible quand vos 12 essais sont faits",
        disabled: true,
      },
    ]);
    expect(
      acceptanceAttention({ campaign: { ...open, played: 11, minutes: 1 } }, "en")[0],
    ).toMatchObject({
      title: "Play 1 trial on the test version",
      detail: "11 done out of 12 · about 1 minute each",
    });
  });

  it("keeps only the report to sign, still inactive, once all are played", () => {
    expect(
      acceptanceAttention({ campaign: { state: "open", played: 12, total: 12 } }, "fr"),
    ).toEqual([
      {
        id: "acceptance-sign",
        title: "Signer le procès-verbal",
        detail: "Possible quand l’équipe a préparé le procès-verbal",
        disabled: true,
      },
    ]);
  });
});

describe("what waits for the team's decision on the desktop (KO-1012, FinBureauRecette)", () => {
  it("gives the blocking defects, then the returns to classify, oldest first, three at most", async () => {
    const context = await withCampaign();
    const trials = context.rows(acceptanceTrials);
    for (const [index, row] of trials.entries()) {
      Object.assign(row, { state: index === 0 ? "works" : "to_do" });
    }
    const line = (id: string, title: string, klass: string, origin: string, at: string) =>
      context.db.insert(acceptanceReturns, {
        id,
        projectId: PROJECT,
        campaignId: context.campaign.id,
        title,
        origin,
        featureIds: [],
        class: klass,
        createdAt: new Date(at),
      } as never);
    await line(
      "00000000-0000-4000-8000-000000000004",
      "Quatrième",
      "to_classify",
      "review",
      "2027-02-28T09:00:00Z",
    );
    await line(
      "00000000-0000-4000-8000-000000000002",
      "Choisir l’acompte",
      "to_classify",
      "trial",
      "2027-02-27T09:00:00Z",
    );
    await line(
      "00000000-0000-4000-8000-000000000001",
      "Le rappel part à 17 h",
      "blocking",
      "trial",
      "2027-02-27T10:00:00Z",
    );
    await line(
      "00000000-0000-4000-8000-000000000003",
      "Bouton trop petit",
      "minor",
      "review",
      "2027-02-26T09:00:00Z",
    );
    await line(
      "00000000-0000-4000-8000-000000000005",
      "Cinquième",
      "to_classify",
      "review",
      "2027-03-01T09:00:00Z",
    );
    const read = await runOperation(readOverview, { projectId: PROJECT }, context.ctx);
    expect(read.decide).toEqual([
      {
        kind: "fix",
        id: "00000000-0000-4000-8000-000000000001",
        title: "Le rappel part à 17 h",
        fromClient: true,
      },
      {
        kind: "classify",
        id: "00000000-0000-4000-8000-000000000002",
        title: "Choisir l’acompte",
        fromClient: true,
      },
      {
        kind: "classify",
        id: "00000000-0000-4000-8000-000000000004",
        title: "Quatrième",
        fromClient: false,
      },
    ]);
    expect(read.trials).toEqual({ toDo: trials.length - 1, played: 1, total: trials.length });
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
