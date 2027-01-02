import { runOperation } from "@koklo/kit";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  acceptanceAttachments,
  acceptanceCampaigns,
  acceptanceReturns,
  acceptanceTrials,
} from "../src/db/tables.ts";
import { captureOf, captureProblem, initialsOf } from "../src/domain/returns.ts";
import { readTrials } from "../src/operations/client-trials.ts";
import { openCampaign } from "../src/operations/open.ts";
import { readOverview } from "../src/operations/overview.ts";
import { proposeCampaign } from "../src/operations/proposal.ts";
import { sendReturn } from "../src/operations/returns.ts";
import { readTrial } from "../src/operations/trial.ts";
import { contextOf, type Options, PROJECT, runDoor } from "./fake.ts";

const MARIE = ["acceptance.clientRead", "acceptance.clientTry", "acceptance.read"];
const PNG =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAwS2OUAAAAABJRU5ErkJggg==";
const WORDS = "Le rappel est arrivé à 17 h, pas à 18 h.";

/** The salon's campaign R-1, open on `a3f9c21`; the context answers as Marie (and may read the team's pages). */
async function opened(options: Options = {}) {
  const context = contextOf({
    names: { awa: "Marie Lefèvre" },
    agency: "Atelier Lumière",
    ...options,
    permissions: ["acceptance.manage", ...MARIE],
  });
  await runDoor(proposeCampaign, { projectId: PROJECT }, context.ctx);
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
  context.emit.mockClear();
  context.notify.mockClear();
  return context;
}

describe("the client's captures and initials, pure (KO-1006)", () => {
  it("reads a capture's size and type from its base64", () => {
    expect(captureOf(PNG)).toMatchObject({ type: "image/png" });
    expect(captureOf("/9j/4AAQ")).toEqual({ bytes: 6, type: "image/jpeg" });
    expect(captureOf("R0lGODlh")).toEqual({ bytes: 6, type: null });
    expect(captureOf("QQ==").bytes).toBe(1);
    expect(captureOf("QUI=").bytes).toBe(2);
    expect(captureProblem({ type: "image/png", data: PNG })).toBeNull();
    expect(captureProblem({ type: "image/jpeg", data: PNG })).toBe("notImage");
    const big = `iVBORw0KGgo${"A".repeat(3 * 1024 * 1024)}`;
    expect(captureProblem({ type: "image/png", data: big })).toBe("tooLarge");
  });

  it("gives two letters for her avatar", () => {
    expect(initialsOf("Marie Lefèvre")).toBe("ML");
    expect(initialsOf("  marie  ")).toBe("MA");
    expect(initialsOf("Jean Pierre Martin")).toBe("JM");
    expect(initialsOf(" ")).toBe("");
  });
});

describe("Ça ne marche pas (KO-1006)", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-02-27T09:00:00Z"));
  });
  afterEach(() => vi.useRealTimers());

  it("keeps her return to classify with its capture, in the campaign's space, and tells the team once", async () => {
    const { ctx, rows, emit, notify } = await opened();
    const out = await runOperation(
      sendReturn,
      {
        projectId: PROJECT,
        trial: "E-03",
        words: ` ${WORDS} `,
        capture: { type: "image/png", data: PNG },
      },
      ctx,
    );
    expect(out).toEqual({
      trial: "E-03",
      state: "returned",
      at: "2027-02-27T09:00:00.000Z",
      notified: 1,
    });
    const [campaign] = rows(acceptanceCampaigns);
    const trial = rows(acceptanceTrials).find((row) => row.number === 3);
    const [kept] = rows(acceptanceReturns).filter((row) => row.origin === "trial");
    expect(kept).toMatchObject({
      organizationId: "org",
      spaceId: campaign?.spaceId,
      campaignId: campaign?.id,
      title: trial?.title,
      words: WORDS,
      foundBy: "awa",
      trialId: trial?.id,
      featureIds: ["F-020"],
      class: "to_classify",
    });
    expect(rows(acceptanceAttachments)).toEqual([
      expect.objectContaining({
        returnId: kept?.id,
        type: "image/png",
        data: PNG,
        projectId: PROJECT,
      }),
    ]);
    expect(trial).toMatchObject({ state: "returned", playedCommit: "a3f9c21" });
    expect(emit).toHaveBeenCalledTimes(1);
    expect(notify).toHaveBeenCalledWith({
      to: { holding: "acceptance.read" },
      app: "acceptance",
      path: "/trial/E-03",
      message: {
        key: "acceptance.notice.returned",
        params: { client: "Marie", named: "yes", trial: "E-03" },
      },
      detail: { key: "acceptance.notice.returnedDetail", params: { title: trial?.title } },
    });
    expect(sendReturn.log?.({ input: {} as never, output: out })).toEqual({
      key: "acceptance.log.returned",
      params: { trial: "E-03" },
    });
    // The team's overview lists it among the open returns.
    const overview = await runOperation(readOverview, { projectId: PROJECT }, ctx);
    expect(overview.returns.open).toBeGreaterThanOrEqual(1);
  });

  it("refuses empty words, a capture too large or not the image it says, and a closed campaign", async () => {
    const { ctx, rows } = await opened({ names: {} });
    await expect(
      runOperation(sendReturn, { projectId: PROJECT, trial: "E-03", words: "  " }, ctx),
    ).rejects.toMatchObject({ messageKey: "acceptance.error.wordsEmpty" });
    const big = `iVBORw0KGgo${"A".repeat(4 * 1024 * 1024)}`;
    await expect(
      runOperation(
        sendReturn,
        {
          projectId: PROJECT,
          trial: "E-03",
          words: WORDS,
          capture: { type: "image/png", data: big },
        },
        ctx,
      ),
    ).rejects.toMatchObject({
      messageKey: "acceptance.error.captureTooLarge",
      params: { limit: "2" },
    });
    await expect(
      runOperation(
        sendReturn,
        {
          projectId: PROJECT,
          trial: "E-03",
          words: WORDS,
          capture: { type: "image/jpeg", data: PNG },
        },
        ctx,
      ),
    ).rejects.toMatchObject({ messageKey: "acceptance.error.captureNotImage" });
    expect(rows(acceptanceReturns).filter((row) => row.origin === "trial")).toEqual([]);
    const [campaign] = rows(acceptanceCampaigns);
    if (campaign) campaign.state = "sent";
    await expect(
      runOperation(sendReturn, { projectId: PROJECT, trial: "E-03", words: WORDS }, ctx),
    ).rejects.toMatchObject({ messageKey: "acceptance.error.trialsClosed" });
  });

  it("tells the team without her name when it is unknown", async () => {
    const { ctx, notify } = await opened({ names: {} });
    await runOperation(sendReturn, { projectId: PROJECT, trial: "E-03", words: WORDS }, ctx);
    expect(notify).toHaveBeenCalledWith(
      expect.objectContaining({
        message: {
          key: "acceptance.notice.returned",
          params: { client: "", named: "no", trial: "E-03" },
        },
      }),
    );
  });

  it("gives her the answer that follows the class, and the team's note", async () => {
    const { ctx, rows } = await opened();
    await runOperation(sendReturn, { projectId: PROJECT, trial: "E-03", words: WORDS }, ctx);
    const trialOf = async () =>
      (await runOperation(readTrials, { projectId: PROJECT }, ctx)).groups[2]?.trials[0];
    expect(await trialOf()).toMatchObject({
      state: "returned",
      answer: { words: WORDS, kind: "looking", note: null },
    });
    expect((await runOperation(readTrials, { projectId: PROJECT }, ctx)).agency).toBe(
      "Atelier Lumière",
    );
    const kept = rows(acceptanceReturns).find((row) => row.origin === "trial");
    const trial = rows(acceptanceTrials).find((row) => row.number === 3);
    if (!kept || !trial) throw new Error("no return");
    kept.class = "blocking";
    expect((await trialOf())?.answer?.kind).toBe("fixing");
    kept.closedAt = new Date();
    trial.state = "to_replay";
    expect(await trialOf()).toMatchObject({ state: "to_replay", answer: { kind: "fixed" } });
    kept.class = "change";
    kept.closedAt = null;
    kept.clientNote = "Prévu pour la v0.2.0.";
    trial.state = "returned";
    expect(await trialOf()).toMatchObject({
      state: "idea_sent",
      answer: { kind: "next_version", note: "Prévu pour la v0.2.0." },
    });
    // Once she says it works again, the answer no longer shows.
    kept.class = "minor";
    trial.state = "works";
    expect(await trialOf()).toMatchObject({ state: "works", answer: null });
  });
});

describe("a trial as the team reads it (KO-1006)", () => {
  it("gives her words, who wrote them, the class and her capture when asked", async () => {
    const { ctx } = await opened();
    await runOperation(
      sendReturn,
      {
        projectId: PROJECT,
        trial: "E-03",
        words: WORDS,
        capture: { type: "image/png", data: PNG },
      },
      ctx,
    );
    const out = await runOperation(readTrial, { projectId: PROJECT, trial: "e-03" }, ctx);
    expect(out).toMatchObject({
      campaign: { key: "R-1", version: "0.1.0", commit: "a3f9c21" },
      group: { id: "rappels", title: "Rappels" },
      trial: { key: "E-03", state: "returned", playedAt: expect.any(String) },
      client: "Marie",
      return: {
        words: WORDS,
        by: { name: "Marie Lefèvre", initials: "ML" },
        class: "to_classify",
        closed: false,
        note: null,
        hasCapture: true,
        capture: null,
      },
    });
    const shown = await runOperation(
      readTrial,
      { projectId: PROJECT, trial: "E-03", capture: true },
      ctx,
    );
    expect(shown.return?.capture).toEqual({ type: "image/png", data: PNG });
  });

  it("gives a trial not played yet with the client's name, and refuses one the campaign does not hold", async () => {
    const { ctx } = await opened({ names: {} });
    const out = await runOperation(readTrial, { projectId: PROJECT, trial: "E-01" }, ctx);
    expect(out).toMatchObject({
      trial: { state: "to_do", playedAt: null },
      client: "Marie",
      return: null,
    });
    await expect(
      runOperation(readTrial, { projectId: PROJECT, trial: "E-09" }, ctx),
    ).rejects.toMatchObject({ messageKey: "acceptance.error.noTrial" });
  });
});
