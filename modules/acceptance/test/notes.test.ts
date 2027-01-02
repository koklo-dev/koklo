import { runOperation } from "@koklo/kit";
import { describe, expect, it } from "vitest";
import {
  acceptanceCampaigns,
  acceptanceReleaseNotes,
  acceptanceReturns,
} from "../src/db/tables.ts";
import {
  audienceOf,
  joinTitles,
  laterTitles,
  lineHolds,
  notesOf,
  rulesLine,
} from "../src/domain/notes.ts";
import { readClientNotes } from "../src/operations/client-notes.ts";
import { editNotes, readNotes, writeNotes } from "../src/operations/notes.ts";
import { openCampaign } from "../src/operations/open.ts";
import { proposeCampaign } from "../src/operations/proposal.ts";
import { contextOf, type Options, PROJECT, runDoor } from "./fake.ts";

const TEAM = [
  "acceptance.read",
  "acceptance.manage",
  "acceptance.comment",
  "acceptance.clientRead",
];
const VERSIONS = [
  { number: "0.1.0", state: "acceptance" },
  { number: "0.2.0", state: "framing" },
];

const KOKLO = {
  audience: "Marie et l’équipe du salon",
  lines: [
    { group: "prestations", text: "Vos clientes voient toutes vos prestations, avec leur prix." },
    { group: "acompte", text: "F-016 permet de payer un acompte." },
    { group: "rappels", text: "La veille à 18 h, un SMS rappelle l’heure et l’adresse." },
  ],
};

const draft = (output: unknown) => async () => ({
  status: "draft",
  output,
  depth: "essential",
  notices: [],
});

/** Campaign R-1 open on v0.1.0, with a change request planned in v0.2.0 and the next version's new features. */
async function withCampaign(options: Options = {}) {
  const context = contextOf({
    names: { awa: "Awa Ndiaye" },
    versions: VERSIONS,
    ...options,
    permissions: options.permissions ?? TEAM,
    calls: {
      "functional.diff": () => ({
        changes: [
          { title: "La fidélité", change: "new" },
          { title: "Le prénom dans le SMS", change: "new" },
          { title: "Prestations", change: "modified" },
        ],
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
  const [campaign] = context.rows(acceptanceCampaigns) as { id: string }[];
  await context.db.insert(acceptanceReturns, {
    projectId: PROJECT,
    campaignId: (campaign as { id: string }).id,
    title: "Choisir le montant de l’acompte",
    words: "",
    origin: "review",
    featureIds: [],
    class: "change",
    plannedIn: "0.2.0",
    closedAt: new Date(),
  } as never);
  context.emit.mockClear();
  return context;
}

describe("the release notes, pure (KO-1008)", () => {
  it("holds a plain line, refuses a number of the team's tools, and the rules write from the description", () => {
    expect(lineHolds("Un acompte de 10 € confirme le rendez-vous.")).toBe(true);
    expect(lineHolds("F-016 permet de payer.")).toBe(false);
    expect(lineHolds("Corrigé dans TK-115.")).toBe(false);
    expect(lineHolds("Tagué @TS-016-1.")).toBe(false);
    expect(lineHolds("  ")).toBe(false);
    expect(lineHolds("x".repeat(201))).toBe(false);
    expect(rulesLine({ id: "a", title: "Rappels", description: "" })).toBe("Rappels");
    expect(rulesLine({ id: "a", title: "A", description: `${"mot ".repeat(80)}fin` })).toMatch(
      /…$/,
    );
    expect(
      rulesLine({ id: "a", title: "A", description: "Voir (F-016) et @TS-016-1 la suite" }),
    ).toBe("Voir et la suite");
  });

  it("keeps Koklo's line per group when it holds, the rules' otherwise", () => {
    const groups = [
      { id: "a", title: "A", description: "Le groupe A." },
      { id: "b", title: "B", description: "Le groupe B." },
    ];
    expect(notesOf(groups, null)).toEqual({
      lines: [
        { group: "a", text: "Le groupe A." },
        { group: "b", text: "Le groupe B." },
      ],
      worded: false,
    });
    expect(
      notesOf(groups, [
        { group: "a", text: " Bien.  " },
        { group: "b", text: "Un" },
        { group: "b", text: "Deux" },
      ]),
    ).toEqual({
      lines: [
        { group: "a", text: "Bien." },
        { group: "b", text: "Le groupe B." },
      ],
      worded: true,
    });
    expect(audienceOf(" Marie  et son équipe ")).toBe("Marie et son équipe");
    expect(audienceOf(42)).toBeNull();
    expect(audienceOf("x".repeat(81))).toBeNull();
  });

  it("joins what comes next in one sentence, each title once", () => {
    expect(laterTitles(["Choisir le montant"], ["La fidélité", "choisir le montant", ""])).toEqual([
      "Choisir le montant",
      "La fidélité",
    ]);
    expect(joinTitles(["Choisir le montant"], "et")).toBe("Choisir le montant");
    expect(joinTitles(["Choisir le montant", "La fidélité", "Le prénom"], "et")).toBe(
      "Choisir le montant, la fidélité et le prénom",
    );
    expect(joinTitles(["A", "SMS groupés"], "et")).toBe("A et SMS groupés");
  });
});

describe("acceptance.writeNotes, editNotes, notes (KO-1008)", () => {
  it("lets Koklo write one line per group, refuses its line with a feature number, and says what comes next", async () => {
    const { ctx, emit, rows } = await withCampaign({ agent: draft(KOKLO) });
    expect(await runDoor(writeNotes, { projectId: PROJECT }, ctx)).toEqual({
      written: true,
      writtenBy: "koklo",
      lines: 3,
    });
    expect(emit).toHaveBeenCalledWith("acceptance.changed", {});
    const read = await runOperation(readNotes, { projectId: PROJECT }, ctx);
    expect(read.notes?.lines).toEqual([
      {
        group: "prestations",
        title: "Prestations",
        text: "Vos clientes voient toutes vos prestations, avec leur prix.",
      },
      // Koklo named F-016: the rules wrote the line, from the group's title (no description).
      { group: "acompte", title: "Paiement de l’acompte", text: "Paiement de l’acompte" },
      {
        group: "rappels",
        title: "Rappels",
        text: "La veille à 18 h, un SMS rappelle l’heure et l’adresse.",
      },
    ]);
    expect(read.notes).toMatchObject({
      audience: "Marie et l’équipe du salon",
      later:
        "Choisir le montant de l’acompte, la fidélité et le prénom dans le SMS arrivent dans la version 0.2.0.",
      writtenBy: "koklo",
      editedBy: null,
    });
    expect(read).toMatchObject({ client: "Marie", canEdit: true });
    expect(JSON.stringify(rows(acceptanceReleaseNotes))).not.toMatch(/F-016/);
    // Written already: opening the page again keeps them.
    expect(await runDoor(writeNotes, { projectId: PROJECT }, ctx)).toEqual({
      written: false,
      writtenBy: "koklo",
      lines: 3,
    });
    expect(writeNotes.log?.({ output: { written: false } } as never)).toBeNull();
  });

  it("writes by the rules without AI, and nothing for later without a next version", async () => {
    const { ctx, warn } = await withCampaign({
      versions: [{ number: "0.1.0", state: "acceptance" }],
    });
    expect(await runDoor(writeNotes, { projectId: PROJECT }, ctx)).toMatchObject({
      writtenBy: "rules",
    });
    expect(warn).toHaveBeenCalled();
    const read = await runOperation(readNotes, { projectId: PROJECT }, ctx);
    expect(read.notes).toMatchObject({ later: null, audience: null, writtenBy: "rules" });
    expect(read.notes?.lines[0]?.text).toBe("Ce que le salon propose.");
  });

  it("takes the words Koklo passes in its conversation, and a model that answers nonsense as no answer", async () => {
    const given = await withCampaign({ agent: draft({ nonsense: true }) });
    expect(await runDoor(writeNotes, { projectId: PROJECT }, given.ctx)).toMatchObject({
      writtenBy: "rules",
    });
    expect(
      await runDoor(writeNotes, { projectId: PROJECT, rewrite: true, notes: KOKLO }, given.ctx),
    ).toMatchObject({ written: true, writtenBy: "koklo" });
  });

  it("keeps Awa's edit, says she reviewed them, and a new campaign starts from her words", async () => {
    const { ctx, rows, db } = await withCampaign({ agent: draft(KOKLO) });
    await expect(
      runOperation(
        editNotes,
        { projectId: PROJECT, lines: [{ group: "prestations", text: "Seule." }] },
        ctx,
      ),
    ).rejects.toMatchObject({ messageKey: "acceptance.error.notesGroups" });
    const lines = [
      { group: "prestations", text: "Toutes vos prestations, avec leur prix." },
      { group: "acompte", text: "Un acompte de 10 € confirme le rendez-vous." },
      { group: "rappels", text: "Un SMS la veille." },
    ];
    expect(await runOperation(editNotes, { projectId: PROJECT, lines, later: "" }, ctx)).toEqual({
      lines: 3,
      writtenBy: "team",
    });
    expect(editNotes.log?.({ output: { lines: 3 } } as never)).toMatchObject({
      key: "acceptance.log.notesEdited",
    });
    const read = await runOperation(readNotes, { projectId: PROJECT }, ctx);
    expect(read.notes).toMatchObject({ writtenBy: "team", editedBy: "Awa Ndiaye", later: null });
    // Koklo never rewrites her words unless asked.
    expect(await runDoor(writeNotes, { projectId: PROJECT }, ctx)).toMatchObject({
      written: false,
      writtenBy: "team",
    });
    // A second campaign of the version (the first one sent) starts from her words.
    const [first] = rows(acceptanceCampaigns) as { id: string; number: number }[];
    await db.update(acceptanceCampaigns, { id: first?.id }, { state: "sent" });
    const second = await db.insert(acceptanceCampaigns, {
      ...(first as object),
      id: undefined,
      number: 2,
      state: "open",
    } as never);
    expect(await runDoor(writeNotes, { projectId: PROJECT }, ctx)).toMatchObject({
      written: true,
      writtenBy: "team",
    });
    const copied = (rows(acceptanceReleaseNotes) as { campaignId: string; lines: unknown }[]).find(
      (row) => row.campaignId === (second as { id: string }).id,
    );
    expect(copied?.lines).toEqual(lines);
    // Asked, Koklo rewrites them.
    expect(await runDoor(writeNotes, { projectId: PROJECT, rewrite: true }, ctx)).toMatchObject({
      written: true,
      writtenBy: "koklo",
    });
  });

  it("freezes them once the report is sent, and Marie reads them only then", async () => {
    const { ctx, rows, db } = await withCampaign({ agent: draft(KOKLO) });
    expect(await runOperation(readClientNotes, { projectId: PROJECT }, ctx)).toEqual({
      version: "0.1.0",
      notes: null,
    });
    await runDoor(writeNotes, { projectId: PROJECT }, ctx);
    const [campaign] = rows(acceptanceCampaigns) as { id: string }[];
    await db.update(acceptanceCampaigns, { id: campaign?.id }, { state: "sent" });
    await expect(
      runDoor(writeNotes, { projectId: PROJECT, rewrite: true }, ctx),
    ).rejects.toMatchObject({ messageKey: "acceptance.error.notesFrozen" });
    const lines = [{ group: "prestations", text: "x" }];
    await expect(runOperation(editNotes, { projectId: PROJECT, lines }, ctx)).rejects.toMatchObject(
      {
        messageKey: "acceptance.error.notesFrozen",
      },
    );
    const client = await runOperation(readClientNotes, { projectId: PROJECT }, ctx);
    expect(client.notes?.lines[0]).toEqual({
      title: "Prestations",
      text: "Vos clientes voient toutes vos prestations, avec leur prix.",
    });
    expect(client.notes?.later).toMatch(/arrivent dans la version 0.2.0/);
    expect((await runOperation(readNotes, { projectId: PROJECT }, ctx)).canEdit).toBe(false);
  });

  it("gives Marie nothing before a campaign, and a sent campaign without notes reads none", async () => {
    const none = contextOf({ permissions: TEAM, versions: VERSIONS });
    expect(await runOperation(readClientNotes, { projectId: PROJECT }, none.ctx)).toEqual({
      version: null,
      notes: null,
    });
    const { ctx, rows, db } = await withCampaign();
    const [campaign] = rows(acceptanceCampaigns) as { id: string }[];
    await db.update(acceptanceCampaigns, { id: campaign?.id }, { state: "sent" });
    expect(await runOperation(readClientNotes, { projectId: PROJECT }, ctx)).toEqual({
      version: "0.1.0",
      notes: null,
    });
    expect(await runOperation(readNotes, { projectId: PROJECT }, ctx)).toMatchObject({
      notes: null,
    });
  });
});
