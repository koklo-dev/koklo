import { type OperationContext, runOperation } from "@koklo/kit";
import { describe, expect, it, vi } from "vitest";
import { tickets } from "../koklo.module.ts";
import { ticketsSprints, ticketsTickets } from "../src/db/tables.ts";
import {
  addDays,
  featureReadiness,
  groupReadiness,
  monthPartOf,
  stepsOf,
} from "../src/domain/progress.ts";
import { readProgress } from "../src/operations/progress.ts";

const PROJECT = "7c9e6679-7425-40de-944b-e07fc1f90ae7";

describe("a feature's readiness (KO-912)", () => {
  it("is ready once every ticket carrying it is done, being built once one is started, else to come", () => {
    const done = { featureIds: ["F-011", "F-012"], state: "done" };
    expect(featureReadiness("F-011", [done])).toBe("ready");
    expect(featureReadiness("F-011", [done, { featureIds: ["F-011"], state: "to_do" }])).toBe(
      "building",
    );
    expect(featureReadiness("F-011", [{ featureIds: ["F-011"], state: "in_review" }])).toBe(
      "building",
    );
    expect(featureReadiness("F-011", [{ featureIds: ["F-011"], state: "to_do" }])).toBe("coming");
    expect(featureReadiness("F-099", [done])).toBe("coming");
  });

  it("makes a group ready when all its features are, to come when none is started", () => {
    expect(groupReadiness(["ready", "ready"])).toBe("ready");
    expect(groupReadiness(["ready", "coming"])).toBe("building");
    expect(groupReadiness(["coming", "building"])).toBe("building");
    expect(groupReadiness(["coming"])).toBe("coming");
    expect(groupReadiness([])).toBe("coming");
  });

  it("dates the construction by the last sprint, the trials the day after, going live a week later", () => {
    expect(addDays("2027-02-28", 1)).toBe("2027-03-01");
    expect(
      stepsOf({
        ideaPublishedAt: "2027-02-02T10:00:00Z",
        handedAt: "2027-02-06T10:00:00Z",
        signedAt: "2027-02-09T10:00:00Z",
        sprints: [
          { number: 2, startsOn: "2027-02-18", endsOn: "2027-02-24" },
          { number: 1, startsOn: "2027-02-10", endsOn: "2027-02-17" },
        ],
      }),
    ).toEqual({
      idea: "2027-02-02T10:00:00Z",
      preparation: "2027-02-06T10:00:00Z",
      validation: "2027-02-09T10:00:00Z",
      construction: "2027-02-24",
      trials: "2027-02-25",
      trialsEnd: null,
      live: "2027-03-04",
    });
    expect(
      stepsOf({ ideaPublishedAt: null, handedAt: null, signedAt: null, sprints: [] }),
    ).toMatchObject({ construction: null, trials: null, trialsEnd: null, live: null });
    // Once her campaign is open, the trials' days are the campaign's (KO-1012).
    expect(
      stepsOf({
        ideaPublishedAt: null,
        handedAt: null,
        signedAt: null,
        sprints: [{ number: 1, startsOn: "2027-02-10", endsOn: "2027-02-24" }],
        campaign: { startsOn: "2027-02-26", endsOn: "2027-03-03" },
      }),
    ).toMatchObject({ trials: "2027-02-26", trialsEnd: "2027-03-03", live: "2027-03-04" });
    expect([
      monthPartOf("2027-03-04"),
      monthPartOf("2027-03-15"),
      monthPartOf("2027-03-28"),
    ]).toEqual(["early", "mid", "late"]);
  });
});

/** Board FinMarieAvancement's "Paiement de l’acompte" and "Rappels": F-011 to F-017. */
const SPEC = {
  version: "0.1.0",
  groups: [
    {
      id: "paiement",
      title: "Paiement de l’acompte",
      description: "L’acompte de 10 €, le reçu et le remboursement.",
      features: ["F-011", "F-012", "F-013", "F-014"].map((id) => ({
        id,
        title: `Titre ${id.slice(2)}`,
        summary: "",
        criteria: ["Un critère."],
      })),
    },
    {
      id: "rappels",
      title: "Rappels",
      description: "Ce qui évite les rendez-vous oubliés.",
      features: ["F-015", "F-016", "F-017"].map((id) => ({
        id,
        title: `Titre ${id.slice(2)}`,
        summary: "Un résumé.",
        criteria: [],
      })),
    },
  ],
};

const TICKETS = [
  { id: "t1", featureIds: ["F-011", "F-012"], state: "in_progress" },
  { id: "t2", featureIds: ["F-013", "F-014"], state: "to_do" },
  { id: "t3", featureIds: ["F-015", "F-016", "F-017"], state: "done" },
];

const VERSIONS = [
  {
    number: "0.1.0",
    current: false,
    signed: true,
    state: "construction",
    submitted: { at: "2027-02-06T10:00:00.000Z", by: "awa" },
    signature: { at: "2027-02-09T10:00:00.000Z", by: "marie" },
  },
  { number: "0.2.0", current: true, signed: false, state: "framing" },
];

function contextOf(
  options: {
    tickets?: unknown[];
    versions?: unknown[];
    idea?: "off";
    campaign?: { startsOn: string; endsOn: string } | null;
  } = {},
) {
  const call = vi.fn(async (operation: string, input: unknown) => {
    if (operation === "acceptance.clientWindow" && options.campaign !== undefined) {
      return { campaign: options.campaign };
    }
    if (operation === "functional.signedSpec") return { ...SPEC, asked: input };
    if (operation === "idea.get") {
      if (options.idea === "off") throw new Error("off");
      return { published: { version: 2, publishedAt: "2027-02-02T10:00:00.000Z" } };
    }
    throw new Error(`Unexpected ${operation}`);
  });
  const select = vi.fn(async (table: unknown) => {
    if (table === ticketsTickets) return options.tickets ?? TICKETS;
    if (table === ticketsSprints)
      return [
        { number: 1, startsOn: "2027-02-10", endsOn: "2027-02-17" },
        { number: 2, startsOn: "2027-02-18", endsOn: "2027-02-24" },
      ];
    throw new Error("Unexpected table");
  });
  const ctx = {
    organizationId: "org",
    projectId: PROJECT,
    actor: { kind: "person", userId: "marie" },
    can: async (permission: string) => permission === "functional.comment",
    call,
    // The client's spaces do not include the project's: the operation reads across them (KO-913).
    db: { unscoped: () => ({ select }) },
    spec: { versions: async () => options.versions ?? VERSIONS },
  } as unknown as OperationContext;
  return { ctx, call, select };
}

describe("tickets.progress (KO-912)", () => {
  it("gives the version being built, its steps, its groups and features with their readiness, in her words only", async () => {
    const { ctx, call, select } = contextOf();
    const out = await runOperation(readProgress, { projectId: PROJECT }, ctx);
    expect(out).toMatchObject({
      version: "0.1.0",
      brokenDown: true,
      current: "construction",
      steps: {
        idea: "2027-02-02T10:00:00.000Z",
        preparation: "2027-02-06T10:00:00.000Z",
        validation: "2027-02-09T10:00:00.000Z",
        construction: "2027-02-24",
        trials: "2027-02-25",
        live: "2027-03-04",
      },
      features: { ready: 3, total: 7 },
      canRequest: true,
    });
    expect(out.groups.map(({ features: _, ...group }) => group)).toEqual([
      {
        id: "paiement",
        title: "Paiement de l’acompte",
        description: "L’acompte de 10 €, le reçu et le remboursement.",
        ready: 0,
        total: 4,
        state: "building",
      },
      {
        id: "rappels",
        title: "Rappels",
        description: "Ce qui évite les rendez-vous oubliés.",
        ready: 3,
        total: 3,
        state: "ready",
      },
    ]);
    expect(out.groups[0]?.features.map((feature) => feature.state)).toEqual([
      "building",
      "building",
      "coming",
      "coming",
    ]);
    expect(call).toHaveBeenCalledWith("functional.signedSpec", {
      projectId: PROJECT,
      version: "0.1.0",
    });
    expect(select).toHaveBeenCalledWith(ticketsTickets, {
      where: { organizationId: "org", projectId: PROJECT, version: "0.1.0" },
    });
    // Never a ticket, a person, an agent nor a feature's number.
    const said = JSON.stringify(out);
    for (const word of ["F-01", "TK-", "t1", "awa", "marie", "agent"]) {
      expect(said).not.toContain(word);
    }
  });

  it("reads F-011 ready once every ticket carrying it is done", async () => {
    const { ctx } = contextOf({
      tickets: [
        { featureIds: ["F-011"], state: "done" },
        { featureIds: ["F-011", "F-012"], state: "done" },
        { featureIds: ["F-012"], state: "in_review" },
      ],
    });
    const out = await runOperation(readProgress, { projectId: PROJECT }, ctx);
    expect(out.groups[0]?.features.slice(0, 2).map((feature) => feature.state)).toEqual([
      "ready",
      "building",
    ]);
  });

  it("says when the version is not broken down, or none was signed, and does without the Idea", async () => {
    const before = contextOf({ tickets: [] });
    expect(await runOperation(readProgress, { projectId: PROJECT }, before.ctx)).toMatchObject({
      version: "0.1.0",
      brokenDown: false,
      groups: [],
      features: { ready: 0, total: 0 },
    });
    expect(before.call).not.toHaveBeenCalled();
    const unsigned = contextOf({ versions: [{ number: "0.1.0", current: true, signed: false }] });
    expect(await runOperation(readProgress, { projectId: PROJECT }, unsigned.ctx)).toMatchObject({
      version: null,
      brokenDown: false,
    });
    const delivered = contextOf({
      idea: "off",
      versions: [{ number: "0.1.0", current: false, signed: true, state: "delivered" }],
    });
    const out = await runOperation(readProgress, { projectId: PROJECT }, delivered.ctx);
    expect(out).toMatchObject({ current: "delivery", steps: { idea: null, preparation: null } });
    const trials = contextOf({
      versions: [{ number: "0.1.0", current: false, signed: true, state: "acceptance" }],
    });
    expect((await runOperation(readProgress, { projectId: PROJECT }, trials.ctx)).current).toBe(
      "acceptance",
    );
    // Her campaign open from 25 Feb to 3 Mar: the trials read its days (KO-1012).
    const campaign = contextOf({
      versions: [{ number: "0.1.0", current: false, signed: true, state: "acceptance" }],
      campaign: { startsOn: "2027-02-25", endsOn: "2027-03-03" },
    });
    expect(
      (await runOperation(readProgress, { projectId: PROJECT }, campaign.ctx)).steps,
    ).toMatchObject({ trials: "2027-02-25", trialsEnd: "2027-03-03" });
    expect(campaign.call).toHaveBeenCalledWith("acceptance.clientWindow", { projectId: PROJECT });
    const untold = contextOf({ versions: [{ number: "0.1.0", current: false, signed: true }] });
    expect((await runOperation(readProgress, { projectId: PROJECT }, untold.ctx)).version).toBe(
      "0.1.0",
    );
  });

  it("is the client's only: a read of tickets.clientRead, a permission no agency role holds", () => {
    const operation = tickets.operations.find((op) => op.id === "tickets.progress");
    expect(operation).toMatchObject({ permission: "tickets.clientRead", effect: "read" });
    expect(tickets.clientOnly).toContain("tickets.clientRead");
  });
});
