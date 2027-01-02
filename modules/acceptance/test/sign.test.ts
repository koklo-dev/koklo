import { runOperation } from "@koklo/kit";
import { describe, expect, it } from "vitest";
import { acceptanceReports, acceptanceReturns } from "../src/db/tables.ts";
import { productionOf } from "../src/domain/proposal.ts";
import { reservesOf, titleOf } from "../src/domain/report.ts";
import { readOverview } from "../src/operations/overview.ts";
import { readReport, sendReport, withdrawReport } from "../src/operations/report.ts";
import { readClientReport, sign } from "../src/operations/sign.ts";
import { closeFixedReturn } from "../src/subscriptions.ts";
import { PROJECT } from "./fake.ts";
import { readyCampaign } from "./report-fixture.ts";

type Row = Record<string, unknown>;

const ALL = ["acceptance.read", "acceptance.manage", "acceptance.clientRead", "acceptance.sign"];

/** The report sent by Awa, then Marie at the keyboard; the Owner Jo gets the signed report's copy. */
async function sentToMarie(options: Parameters<typeof readyCampaign>[0] = {}) {
  const context = await readyCampaign({
    permissions: ALL,
    names: { awa: "Awa Ndiaye", marie: "Marie Lefèvre" },
    calls: {
      "versions.markAccepted": (input) => ({ ...(input as object), changed: true }),
      ...options.calls,
    },
    ...options,
  });
  const people = context.call.getMockImplementation();
  context.call.mockImplementation(async (operation: string, input?: unknown) =>
    operation === "projects.people"
      ? {
          agency: [
            { id: "jo", role: "owner" },
            { id: "awa", role: "member" },
          ],
          clients: [
            { name: "Marie Lefèvre", email: "marie@salon.fr", state: "joined", role: "client" },
          ],
        }
      : people?.(operation, input),
  );
  await runOperation(sendReport, { projectId: PROJECT }, context.ctx);
  Object.assign(context.ctx, { actor: { kind: "person", userId: "marie" } });
  const read = await runOperation(readClientReport, { projectId: PROJECT }, context.ctx);
  context.emit.mockClear();
  context.notify.mockClear();
  context.send.mockClear();
  return { ...context, read, fingerprint: read.report?.fingerprint ?? "" };
}

describe("the signature, pure (KO-1010)", () => {
  it("reads her reserves line by line, ten at most, and titles her refusal", () => {
    expect(reservesOf("- Le bouton est pâle\n\n• Le logo est flou  \n")).toEqual([
      "Le bouton est pâle",
      "Le logo est flou",
    ]);
    expect(reservesOf(Array.from({ length: 12 }, (_, i) => `r${i}`).join("\n"))).toHaveLength(10);
    expect(titleOf("  Il manque   le paiement ")).toBe("Il manque le paiement");
    const long = titleOf(`${"mot ".repeat(30)}fin`);
    expect(long.length).toBeLessThanOrEqual(80);
    expect(long.endsWith("…")).toBe(true);
    expect(titleOf("x".repeat(100))).toHaveLength(80);
  });

  it("finds the production address without its scheme", () => {
    expect(
      productionOf([
        { id: "recette", title: "Recette", summary: "recette.salon.fr" },
        { id: "prod", title: "Production", summary: "https://reserver.salon.fr/" },
      ]),
    ).toBe("reserver.salon.fr");
    expect(productionOf([{ id: "x", title: "Live", summary: "" }])).toBeNull();
    expect(productionOf([])).toBeNull();
  });
});

describe("Marie signs the acceptance report (KO-1010)", () => {
  it("reads the report sent, without its commit, with where the site goes live", async () => {
    const { read } = await sentToMarie();
    expect(read.canSign).toBe(true);
    expect(read.report).toMatchObject({
      campaign: "R-1",
      content: { version: "0.1.0", production: "portail.fr", trials: { played: 3, total: 3 } },
      fingerprint: expect.stringMatching(/^[0-9a-f]{64}$/),
      signature: null,
    });
    expect(read.report?.content).not.toHaveProperty("commit");
  });

  it("signs without reserve: the campaign is signed on a3f9c21, the version accepted, a copy emailed", async () => {
    const context = await sentToMarie();
    const signed = await runOperation(
      sign,
      { projectId: PROJECT, fingerprint: context.fingerprint, decision: "accepted" },
      context.ctx,
    );
    expect(signed).toMatchObject({
      campaign: "R-1",
      decision: "accepted",
      commit: "a3f9c21",
      returns: 0,
      next: null,
    });
    expect(context.campaign).toMatchObject({ state: "signed" });
    expect(context.rows(acceptanceReports)[0]).toMatchObject({
      decision: "accepted",
      words: null,
      signedBy: "marie",
      signedAt: expect.any(Date),
      copyTo: ["jo"],
    });
    expect(context.call).toHaveBeenCalledWith("versions.markAccepted", {
      projectId: PROJECT,
      version: "0.1.0",
      commit: "a3f9c21",
    });
    expect(context.notify).toHaveBeenCalledWith(
      expect.objectContaining({ to: { holding: "acceptance.read" }, path: "/report" }),
    );
    expect((context.send.mock.calls as unknown as [Row][]).map(([mail]) => mail.to)).toEqual([
      { userId: "marie" },
      { userId: "jo" },
    ]);
    expect(context.emit).toHaveBeenCalledTimes(1);
    expect(sign.humanOnly).toBe(true);
    expect(sign.log?.({ input: {} as never, output: signed })).toEqual({
      key: "acceptance.log.signed",
      params: { campaign: "R-1", decision: "accepted", commit: "a3f9c21" },
    });
    const again = await runOperation(readClientReport, { projectId: PROJECT }, context.ctx);
    expect(again.canSign).toBe(false);
    expect(again.report?.signature).toMatchObject({ decision: "accepted", words: "" });
    Object.assign(context.ctx, { actor: { kind: "person", userId: "awa" } });
    const team = await runOperation(readReport, { projectId: PROJECT }, context.ctx);
    expect(team.signature).toMatchObject({ decision: "accepted", by: "Marie Lefèvre" });
    expect((await runOperation(readOverview, { projectId: PROJECT }, context.ctx)).report).toBe(
      "signed",
    );
    await expect(
      runOperation(
        sign,
        { projectId: PROJECT, fingerprint: context.fingerprint, decision: "accepted" },
        context.ctx,
      ),
    ).rejects.toMatchObject({ messageKey: "acceptance.error.reportWithdrawn" });
  });

  it("signs with two reserves: two minor returns, their tickets asked of the Tickets module", async () => {
    const context = await sentToMarie();
    const signed = await runOperation(
      sign,
      {
        projectId: PROJECT,
        fingerprint: context.fingerprint,
        decision: "reserves",
        words: "Le bouton est pâle\nLe logo est flou",
      },
      context.ctx,
    );
    expect(signed).toMatchObject({ decision: "reserves", returns: 2 });
    const reserves = context.rows(acceptanceReturns) as (Row & { id: string })[];
    expect(reserves.map((row) => [row.title, row.class, row.origin, row.foundBy])).toEqual([
      ["Le bouton est pâle", "minor", "review", "marie"],
      ["Le logo est flou", "minor", "review", "marie"],
    ]);
    expect(context.emit).toHaveBeenCalledWith("acceptance.reservesSigned", {
      projectId: PROJECT,
      version: "0.1.0",
      reserves: reserves.map((row) => ({ returnId: row.id, title: row.title })),
    });
    expect(context.campaign).toMatchObject({ state: "signed" });
    // The ticket made for a reserve is written on its return.
    const event = {
      payload: { returnId: reserves[0]?.id, ticket: "TK-120", done: false },
      occurredAt: new Date("2030-01-01T00:00:00Z"),
    };
    await closeFixedReturn.run({ event: event as never, ctx: context.ctx });
    expect(reserves[0]).toMatchObject({ ticket: "TK-120", closedAt: null });
    await closeFixedReturn.run({ event: event as never, ctx: context.ctx });
    expect(reserves[0]).toMatchObject({ ticket: "TK-120" });
  });

  it("does not sign yet: her words wait to be classified and the campaign goes on as R-2", async () => {
    const context = await sentToMarie();
    const refused = await runOperation(
      sign,
      {
        projectId: PROJECT,
        fingerprint: context.fingerprint,
        decision: "refused",
        words: "Le paiement de l’acompte ne marche pas sur mon téléphone",
      },
      context.ctx,
    );
    expect(refused).toMatchObject({ decision: "refused", returns: 1, next: "R-2" });
    expect(context.campaign).toMatchObject({ number: 2, state: "open", frozenAt: null });
    expect(context.rows(acceptanceReturns)[0]).toMatchObject({
      class: "to_classify",
      origin: "review",
      words: "Le paiement de l’acompte ne marche pas sur mon téléphone",
    });
    expect(context.call).not.toHaveBeenCalledWith("versions.markAccepted", expect.anything());
    expect(context.send).not.toHaveBeenCalled();
    expect(
      (await runOperation(readClientReport, { projectId: PROJECT }, context.ctx)).report,
    ).toBeNull();
  });

  it("refuses a report withdrawn or changed meanwhile, and reserves without words", async () => {
    const context = await sentToMarie();
    const asked = { projectId: PROJECT, fingerprint: context.fingerprint };
    await expect(
      runOperation(sign, { ...asked, decision: "reserves", words: " " }, context.ctx),
    ).rejects.toMatchObject({ messageKey: "acceptance.error.signWords" });
    await expect(
      runOperation(
        sign,
        { ...asked, fingerprint: "0".repeat(64), decision: "accepted" },
        context.ctx,
      ),
    ).rejects.toMatchObject({ messageKey: "acceptance.error.reportChanged" });
    Object.assign(context.ctx, { actor: { kind: "person", userId: "awa" } });
    await runOperation(withdrawReport, { projectId: PROJECT }, context.ctx);
    await expect(
      runOperation(sign, { ...asked, decision: "accepted" }, context.ctx),
    ).rejects.toMatchObject({ messageKey: "acceptance.error.reportWithdrawn" });
    expect(await runOperation(readClientReport, { projectId: PROJECT }, context.ctx)).toEqual({
      report: null,
      canSign: false,
    });
  });
});
