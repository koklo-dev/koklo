import { type EmittedEvent, runOperation } from "@koklo/kit";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { acceptanceCampaigns, acceptanceReturns, acceptanceTrials } from "../src/db/tables.ts";
import {
  followUpOf,
  isAfter,
  lockedBecause,
  nextVersionOf,
  proposalOf,
  searchReturns,
} from "../src/domain/classes.ts";
import { classify, proposeClass } from "../src/operations/classify.ts";
import { openCampaign } from "../src/operations/open.ts";
import { readOverview } from "../src/operations/overview.ts";
import { readGroup } from "../src/operations/pages.ts";
import { proposeCampaign } from "../src/operations/proposal.ts";
import { sendReturn } from "../src/operations/returns.ts";
import { addReturn, readReturn, readReturns } from "../src/operations/returns-list.ts";
import { readTrial } from "../src/operations/trial.ts";
import { closeFixedReturn } from "../src/subscriptions.ts";
import { contextOf, type Options, PROJECT, runDoor } from "./fake.ts";

const TEAM = [
  "acceptance.read",
  "acceptance.manage",
  "acceptance.comment",
  "acceptance.clientTry",
  "acceptance.clientRead",
];
const VERSIONS = [
  { number: "0.1.0", state: "acceptance" },
  { number: "0.2.0", state: "with_client" },
  { number: "0.3.0", state: "ideas" },
];

/** Defects' tickets as Tickets holds them in the test: made by createDefect, read by defects. */
function ticketsModule() {
  const made: {
    key: string;
    returnId: string;
    defect: string;
    state: string;
    doneAt: string | null;
  }[] = [];
  return {
    made,
    calls: {
      "tickets.createDefect": (input: unknown) => {
        const asked = input as { returnId: string; defect: string };
        const found = made.find((ticket) => ticket.returnId === asked.returnId);
        if (found) {
          found.defect = asked.defect;
          return { key: found.key, created: false };
        }
        const key = `TK-${115 + made.length}`;
        made.push({
          key,
          returnId: asked.returnId,
          defect: asked.defect,
          state: "to_do",
          doneAt: null,
        });
        return { key, created: true };
      },
      "tickets.defects": () => ({
        defects: made.map((ticket) => ({
          ...ticket,
          assignee: { id: "moussa", name: "Moussa Diallo" },
        })),
      }),
      "functional.planRequest": vi.fn((input: unknown) => ({ id: "r1", planned: input })),
    },
  };
}

/** Campaign R-1 open, Marie's return on E-05 sent; the context answers as the team (and may act as Marie). */
async function withReturn(options: Options = {}) {
  const tickets = ticketsModule();
  const context = contextOf({
    names: { awa: "Marie Lefèvre" },
    versions: VERSIONS,
    ...options,
    permissions: TEAM,
    calls: { ...tickets.calls, ...options.calls },
  });
  await runDoor(proposeCampaign, { projectId: PROJECT }, context.ctx);
  // The campaign opens while the version is built, then the version is in acceptance.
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
  await runOperation(
    sendReturn,
    { projectId: PROJECT, trial: "E-02", words: "J’aimerais choisir le montant de l’acompte." },
    context.ctx,
  );
  const [row] = context.rows(acceptanceReturns) as { id: string }[];
  context.emit.mockClear();
  return { ...context, tickets, returnId: (row as { id: string }).id };
}

describe("classifying, pure (KO-1007)", () => {
  it("finds the next unsigned version after the one tried, else Later", () => {
    expect(isAfter("0.10.0", "0.9.0")).toBe(true);
    expect(isAfter("0.1.0", "0.1.0")).toBe(false);
    expect(isAfter("1.0", "1.0.0")).toBe(false);
    expect(nextVersionOf(VERSIONS, "0.1.0")).toBe("0.2.0");
    expect(nextVersionOf([...VERSIONS].reverse(), "0.1.0")).toBe("0.2.0");
    expect(nextVersionOf([{ number: "0.2.0", state: "validated" }], "0.1.0")).toBeNull();
    expect(nextVersionOf([{ number: "0.0.9", state: "ideas" }], "0.1.0")).toBeNull();
  });

  it("keeps Koklo's proposal only when it holds", () => {
    expect(proposalOf({ class: "change", reason: "  Pas dans la   version. " })).toEqual({
      class: "change",
      reason: "Pas dans la version.",
    });
    expect(proposalOf(null)).toBeNull();
    expect(proposalOf({ class: "other", reason: "x" })).toBeNull();
    expect(proposalOf({ class: "minor", reason: 3 })).toBeNull();
    expect(proposalOf({ class: "minor", reason: " " })).toBeNull();
    expect(proposalOf({ class: "minor", reason: "x".repeat(401) })).toBeNull();
  });

  it("says when a class no longer changes", () => {
    const fact = { class: "blocking", ticket: "TK-115", ticketState: "to_do", plannedIn: null };
    expect(lockedBecause(fact, "blocking")).toBeNull();
    expect(lockedBecause(fact, "minor")).toBeNull();
    expect(lockedBecause({ ...fact, ticketState: "in_progress" }, "minor")).toBe("started");
    expect(lockedBecause(fact, "change")).toBe("ticket");
    expect(
      lockedBecause(
        { class: "change", ticket: null, ticketState: null, plannedIn: "0.2.0" },
        "minor",
      ),
    ).toBe("planned");
    expect(
      lockedBecause(
        { class: "to_classify", ticket: null, ticketState: null, plannedIn: null },
        "change",
      ),
    ).toBeNull();
  });

  it("says what follows a return, and finds returns by their words", () => {
    const row = { class: "to_classify", proposedClass: null, plannedIn: null };
    expect(followUpOf(row, null)).toEqual({ kind: "none" });
    expect(followUpOf({ ...row, proposedClass: "change" }, null)).toEqual({
      kind: "proposed",
      class: "change",
    });
    expect(followUpOf({ ...row, class: "change", plannedIn: "later" }, null)).toEqual({
      kind: "planned",
      version: null,
    });
    expect(followUpOf({ ...row, class: "change", plannedIn: "0.2.0" }, null)).toEqual({
      kind: "planned",
      version: "0.2.0",
    });
    const ticket = { key: "TK-115", state: "to_do", assignee: null, doneAt: null };
    expect(followUpOf({ ...row, class: "minor" }, ticket)).toEqual({ kind: "ticket", ...ticket });
    expect(followUpOf({ ...row, class: "minor" }, null)).toEqual({ kind: "none" });
    const rows = [
      { title: "Le rappel part à 17 h", words: "", trial: "E-07", ticket: "TK-115" },
      { title: "Bouton trop petit", words: "Sur téléphone", trial: null, ticket: null },
    ];
    expect(searchReturns(rows, "")).toHaveLength(2);
    expect(searchReturns(rows, "telephone").map((row) => row.title)).toEqual(["Bouton trop petit"]);
    expect(searchReturns(rows, "tk-115")).toHaveLength(1);
    expect(searchReturns(rows, "e-07")).toHaveLength(1);
  });
});

describe("the returns and their classification (KO-1007)", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-02-27T09:00:00Z"));
  });
  afterEach(() => vi.useRealTimers());

  it("lists Marie's return to classify, then Koklo proposes a change request once", async () => {
    const { ctx, call, returnId, rows, emit } = await withReturn({
      agent: async () => ({
        status: "draft",
        output: {
          class: "change",
          reason: "Choisir le montant n’était pas dans la version validée.",
        },
        depth: "essential",
        notices: [],
      }),
    });
    const listed = await runOperation(readReturns, { projectId: PROJECT }, ctx);
    expect(listed).toMatchObject({
      total: 1,
      open: 1,
      canAdd: true,
      canClassify: true,
      returns: [
        {
          title: "Payer un acompte",
          class: "to_classify",
          origin: "trial",
          foundBy: "Marie",
          trial: "E-02",
          group: { id: "acompte", title: "Paiement de l’acompte" },
          followUp: { kind: "none" },
          closed: false,
        },
      ],
    });
    // No defect yet: Tickets is not asked.
    expect(call.mock.calls.some(([operation]) => operation === "tickets.defects")).toBe(false);
    const out = await runDoor(proposeClass, { projectId: PROJECT, return: returnId }, ctx);
    expect(out.proposal).toEqual({
      class: "change",
      reason: "Choisir le montant n’était pas dans la version validée.",
    });
    expect(rows(acceptanceReturns)[0]).toMatchObject({ proposedClass: "change" });
    expect(emit).toHaveBeenCalledWith("acceptance.changed", {});
    expect(proposeClass.log?.({ input: {} as never, output: out })).toEqual({
      key: "acceptance.log.classProposed",
      params: { class: "change" },
    });
    const one = await runOperation(readReturn, { projectId: PROJECT, return: returnId }, ctx);
    expect(one).toMatchObject({
      return: { proposed: true, proposal: { class: "change" }, followUp: { kind: "proposed" } },
      nextVersion: "0.2.0",
      canClassify: true,
    });
    const found = await runOperation(readReturns, { projectId: PROJECT, query: "montant" }, ctx);
    expect(found.returns).toHaveLength(1);
    const none = await runOperation(readReturns, { projectId: PROJECT, query: "rappel" }, ctx);
    expect(none).toMatchObject({ returns: [], total: 1 });
  });

  it("keeps no proposal without AI, or when Koklo answers beside the point, and takes a local agent's own", async () => {
    const { ctx, returnId, rows, warn } = await withReturn();
    const out = await runDoor(proposeClass, { projectId: PROJECT, return: returnId }, ctx);
    expect(out.proposal).toBeNull();
    expect(warn).toHaveBeenCalled();
    expect(rows(acceptanceReturns)[0]).toMatchObject({ proposedClass: null });
    expect(proposeClass.log?.({ input: {} as never, output: out })).toBeNull();
    const one = await runOperation(readReturn, { projectId: PROJECT, return: returnId }, ctx);
    expect(one.return).toMatchObject({ proposed: true, proposal: null });
    const odd = await withReturn({
      agent: async () => ({
        status: "draft",
        output: { class: "bug" },
        depth: "essential",
        notices: [],
      }),
    });
    const kept = await runDoor(proposeClass, { projectId: PROJECT, return: odd.returnId }, odd.ctx);
    expect(kept.proposal).toBeNull();
    const given = await runDoor(
      proposeClass,
      {
        projectId: PROJECT,
        return: odd.returnId,
        proposal: { class: "minor", reason: "Un défaut." },
      },
      odd.ctx,
    );
    expect(given.proposal).toEqual({ class: "minor", reason: "Un défaut." });
  });

  it("puts a change request in the next version, as asked by Marie, and closes it", async () => {
    const { ctx, returnId, rows, tickets, emit } = await withReturn();
    const out = await runOperation(
      classify,
      { projectId: PROJECT, return: returnId, class: "change", note: "C’est noté pour la suite." },
      ctx,
    );
    expect(out).toEqual({
      id: returnId,
      title: "Payer un acompte",
      class: "change",
      ticket: null,
      plannedIn: "0.2.0",
    });
    expect(tickets.calls["functional.planRequest"]).toHaveBeenCalledWith({
      projectId: PROJECT,
      version: "0.1.0",
      group: "acompte",
      text: "J’aimerais choisir le montant de l’acompte.",
      by: "awa",
      answer: "C’est noté pour la suite.",
      planIn: "0.2.0",
    });
    expect(rows(acceptanceReturns)[0]).toMatchObject({
      class: "change",
      plannedIn: "0.2.0",
      clientNote: "C’est noté pour la suite.",
      classifiedBy: "awa",
    });
    expect((rows(acceptanceReturns)[0] as { closedAt: Date | null }).closedAt).toBeInstanceOf(Date);
    expect(emit).toHaveBeenCalledWith("acceptance.changed", {});
    expect(classify.log?.({ input: {} as never, output: out })).toEqual({
      key: "acceptance.log.classified",
      params: { title: "Payer un acompte", class: "change", ticket: "" },
    });
    const listed = await runOperation(readReturns, { projectId: PROJECT }, ctx);
    expect(listed).toMatchObject({
      open: 0,
      returns: [{ followUp: { kind: "planned", version: "0.2.0" } }],
    });
    // Planned, it does not come back to a defect.
    await expect(
      runOperation(classify, { projectId: PROJECT, return: returnId, class: "minor" }, ctx),
    ).rejects.toMatchObject({ messageKey: "acceptance.error.classLocked" });
    // Her trial reads "Ça marche · idée envoyée" (KO-1005).
    const trial = await runOperation(readTrial, { projectId: PROJECT, trial: "E-02" }, ctx);
    expect(trial.classification?.return.class).toBe("change");
  });

  it("puts a change request in Later when no version follows", async () => {
    const { ctx, returnId, rows, tickets } = await withReturn({
      versions: [{ number: "0.1.0", state: "acceptance" }],
    });
    await runOperation(classify, { projectId: PROJECT, return: returnId, class: "change" }, ctx);
    expect(tickets.calls["functional.planRequest"]).toHaveBeenCalledWith(
      expect.objectContaining({ planIn: null }),
    );
    expect(rows(acceptanceReturns)[0]).toMatchObject({ plannedIn: "later" });
    const listed = await runOperation(readReturns, { projectId: PROJECT }, ctx);
    expect(listed.returns[0]?.followUp).toEqual({ kind: "planned", version: null });
  });

  it("makes a blocking defect's ticket, changes its kind while it is to do, and keeps the report not ready", async () => {
    const { ctx, returnId, rows, tickets } = await withReturn();
    const out = await runOperation(
      classify,
      { projectId: PROJECT, return: returnId, class: "blocking" },
      ctx,
    );
    expect(out).toMatchObject({ class: "blocking", ticket: "TK-115", plannedIn: null });
    expect(tickets.made).toEqual([
      expect.objectContaining({ key: "TK-115", returnId, defect: "blocking" }),
    ]);
    const overview = await runOperation(readOverview, { projectId: PROJECT }, ctx);
    expect(overview.returns).toEqual({ open: 1, blocking: 1 });
    const listed = await runOperation(readReturns, { projectId: PROJECT }, ctx);
    expect(listed.returns[0]?.followUp).toEqual({
      kind: "ticket",
      key: "TK-115",
      state: "to_do",
      assignee: "Moussa",
      doneAt: null,
    });
    const group = await runOperation(readGroup, { projectId: PROJECT, group: "acompte" }, ctx);
    expect(group.trials.find((trial) => trial.key === "E-02")?.ticket).toBe("TK-115");
    await runOperation(classify, { projectId: PROJECT, return: returnId, class: "minor" }, ctx);
    expect(tickets.made).toHaveLength(1);
    expect(tickets.made[0]?.defect).toBe("minor");
    await expect(
      runOperation(classify, { projectId: PROJECT, return: returnId, class: "change" }, ctx),
    ).rejects.toMatchObject({ messageKey: "acceptance.error.classLocked" });
    (tickets.made[0] as { state: string }).state = "in_progress";
    await expect(
      runOperation(classify, { projectId: PROJECT, return: returnId, class: "blocking" }, ctx),
    ).rejects.toMatchObject({ messageKey: "acceptance.error.classLocked" });
    // The same class again only changes the note.
    await runOperation(
      classify,
      { projectId: PROJECT, return: returnId, class: "minor", note: "On corrige." },
      ctx,
    );
    expect(rows(acceptanceReturns)[0]).toMatchObject({ clientNote: "On corrige." });
  });

  it("closes the return once its ticket is done and sends Marie's trial back to replay", async () => {
    const { ctx, returnId, rows, tickets, emit } = await withReturn();
    await runOperation(classify, { projectId: PROJECT, return: returnId, class: "blocking" }, ctx);
    emit.mockClear();
    const at = new Date("2027-02-28T10:00:00Z");
    const event = (payload: unknown) =>
      ({
        id: "e1",
        name: "tickets.defectChanged",
        payload,
        occurredAt: at,
      }) as unknown as EmittedEvent;
    await closeFixedReturn.run({ event: event({ returnId, ticket: "TK-115", done: true }), ctx });
    expect(rows(acceptanceReturns)[0]).toMatchObject({ closedAt: at });
    expect(rows(acceptanceTrials).find((trial) => trial.number === 2)).toMatchObject({
      state: "to_replay",
    });
    expect(emit).toHaveBeenCalledTimes(1);
    // Told twice, it does nothing more.
    await closeFixedReturn.run({ event: event({ returnId, ticket: "TK-115", done: true }), ctx });
    expect(emit).toHaveBeenCalledTimes(1);
    Object.assign(tickets.made[0] as object, { state: "done", doneAt: at.toISOString() });
    const listed = await runOperation(readReturns, { projectId: PROJECT }, ctx);
    expect(listed).toMatchObject({ open: 0 });
    expect(listed.returns[0]?.followUp).toMatchObject({ state: "done", doneAt: at.toISOString() });
    // Back out of done: the return opens again.
    await closeFixedReturn.run({ event: event({ returnId, ticket: "TK-115", done: false }), ctx });
    expect(rows(acceptanceReturns)[0]).toMatchObject({ closedAt: null });
    // Nothing for an unknown return, a change request or a payload it does not read.
    await closeFixedReturn.run({ event: event({ nothing: true }), ctx });
    await closeFixedReturn.run({
      event: event({
        returnId: "00000000-0000-4000-8000-00000000ffff",
        ticket: "TK-1",
        done: true,
      }),
      ctx,
    });
    expect(emit).toHaveBeenCalledTimes(2);
  });

  it("adds a return found while reviewing, to classify, and refuses an unknown group or a sent report", async () => {
    const { ctx, rows, emit } = await withReturn();
    const out = await runOperation(
      addReturn,
      {
        projectId: PROJECT,
        title: "Le bouton Annuler est trop petit sur téléphone",
        group: "acompte",
      },
      ctx,
    );
    expect(out.title).toBe("Le bouton Annuler est trop petit sur téléphone");
    expect(rows(acceptanceReturns)[1]).toMatchObject({
      origin: "review",
      groupId: "acompte",
      foundBy: "awa",
      words: "",
      featureIds: ["F-016", "F-017"],
      class: "to_classify",
    });
    expect(emit).toHaveBeenCalledWith("acceptance.changed", {});
    expect(addReturn.log?.({ input: {} as never, output: out })).toEqual({
      key: "acceptance.log.returnAdded",
      params: { title: "Le bouton Annuler est trop petit sur téléphone" },
    });
    const listed = await runOperation(readReturns, { projectId: PROJECT }, ctx);
    expect(listed.returns[0]).toMatchObject({ origin: "review", foundBy: "Marie", trial: null });
    await expect(
      runOperation(addReturn, { projectId: PROJECT, title: "x", group: "nope" }, ctx),
    ).rejects.toMatchObject({ messageKey: "acceptance.error.noGroup" });
    await expect(
      runOperation(
        readReturn,
        { projectId: PROJECT, return: "00000000-0000-4000-8000-00000000ffff" },
        ctx,
      ),
    ).rejects.toMatchObject({ messageKey: "acceptance.error.noReturn" });
    for (const row of rows(acceptanceCampaigns)) row.state = "sent";
    await expect(
      runOperation(addReturn, { projectId: PROJECT, title: "x", group: "acompte" }, ctx),
    ).rejects.toMatchObject({ messageKey: "acceptance.error.frozen" });
    const [first] = rows(acceptanceReturns) as { id: string }[];
    await expect(
      runOperation(classify, { projectId: PROJECT, return: first?.id ?? "", class: "minor" }, ctx),
    ).rejects.toMatchObject({ messageKey: "acceptance.error.frozen" });
    await expect(
      runDoor(proposeClass, { projectId: PROJECT, return: first?.id }, ctx),
    ).rejects.toMatchObject({ messageKey: "acceptance.error.frozen" });
    const frozen = await runOperation(readReturns, { projectId: PROJECT }, ctx);
    expect(frozen).toMatchObject({ canAdd: false, canClassify: false });
  });
});
