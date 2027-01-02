import { describe, expect, it } from "vitest";
import { functional } from "../koklo.module.ts";
import { titleOfRequest } from "../src/domain/client.ts";
import { diffFeatures } from "../src/domain/diff.ts";
import { type SpecVersion, world } from "./world.ts";

const feature = (
  id: string,
  criteria: string[],
  more: Partial<{ group: string; title: string; summary: string; description: string }> = {},
) => ({
  id,
  group: "rappels",
  title: `Titre ${id}`,
  summary: "",
  description: "",
  criteria: criteria.map((text, index) => ({ id: `C${index + 1}`, text })),
  ...more,
});

const options = {
  groupTitle: (id: string) => (id === "rappels" ? "Rappels" : "Fidélité"),
  groupRank: (id: string) => (id === "fidelite" ? 0 : 1),
  requested: new Map([["F-020", { by: "Marie Lefèvre", at: "2027-02-08T10:00:00.000Z" }]]),
  open: (id: string, side: "from" | "to") => ({
    app: "functional",
    path: `/feature/${id}#${side}`,
  }),
};

describe("diffFeatures (KO-607, diffResolved of ADR 0003)", () => {
  const SMS = ["Le SMS part la veille à 18 h.", "Le SMS rappelle l’heure.", "Un lien annule."];

  it("gives the new, the modified with the criteria that changed, and the retired; unchanged ones are left out", () => {
    const before = [feature("F-020", SMS), feature("F-021", ["Un e-mail."]), feature("F-022", [])];
    const after = [
      feature("F-020", [SMS[0] as string, "Le SMS commence par le prénom.", SMS[2] as string]),
      feature("F-021", ["Un e-mail."]),
      feature("F-029", ["Des points.", "Un solde.", "Une remise."], { group: "fidelite" }),
    ];
    const changes = diffFeatures(before, after, options);
    expect(changes.map((change) => [change.id, change.change, change.what])).toEqual([
      ["F-029", "new", { unit: "criterion", changed: 3, of: 3, fields: [] }],
      ["F-020", "modified", { unit: "criterion", changed: 1, of: 3, fields: [] }],
      ["F-022", "retired", { unit: "criterion", changed: 0, of: 0, fields: [] }],
    ]);
    const sms = changes[1];
    expect(sms?.before?.map((line) => line.mark)).toEqual(["same", "removed", "same"]);
    expect(sms?.after?.map((line) => [line.text, line.mark])).toEqual([
      [SMS[0], "same"],
      ["Le SMS commence par le prénom.", "added"],
      [SMS[2], "same"],
    ]);
    expect(sms?.requested).toEqual({ by: "Marie Lefèvre", at: "2027-02-08T10:00:00.000Z" });
    expect(sms?.part).toEqual({ id: "rappels", title: "Rappels" });
    expect(changes[0]?.before).toBeNull();
    expect(changes[0]?.after?.every((line) => line.mark === "added")).toBe(true);
    expect(changes[2]?.after).toBeNull();
    expect(changes[2]?.open.path).toBe("/feature/F-022#from");
  });

  it("counts criteria added and removed, and says the fields that changed with their lines first", () => {
    const [change] = diffFeatures(
      [feature("F-001", ["Un.", "Deux."], { title: "Avant", summary: "Court." })],
      [
        feature("F-001", ["Un.", "Trois."], {
          title: "Après",
          summary: "Court.",
          group: "fidelite",
        }),
      ],
      options,
    );
    expect(change?.what).toEqual({
      unit: "criterion",
      changed: 1,
      of: 2,
      fields: ["title", "part"],
    });
    expect(change?.before?.map((line) => line.id)).toEqual(["title", "C1", "C2"]);
    expect(change?.after?.map((line) => [line.id, line.mark])).toEqual([
      ["title", "added"],
      ["C1", "same"],
      ["C2", "added"],
    ]);
    const [grown] = diffFeatures(
      [feature("F-001", ["Un."])],
      [feature("F-001", ["Un.", "Deux."])],
      options,
    );
    expect(grown?.what.changed).toBe(1);
    expect(grown?.before?.map((line) => line.mark)).toEqual(["same"]);
  });
});

describe("titleOfRequest (KO-607)", () => {
  it("takes her first sentence on one line, cut at a word when too long", () => {
    expect(titleOfRequest("J’aimerais le prénom dans le SMS. Et l’heure aussi.")).toBe(
      "J’aimerais le prénom dans le SMS.",
    );
    expect(titleOfRequest("Une ligne\nsans point")).toBe("Une ligne sans point");
    const long = titleOfRequest(Array(60).fill("mot").join(" "));
    expect(long.length).toBeLessThanOrEqual(200);
    expect(long.endsWith("mot…")).toBe(true);
  });
});

const MARIE = ["functional.read", "functional.validate", "functional.comment"];
const AWA = ["functional.read", "functional.write", "team.members"];
const NAMES = { awa: "Awa Diallo", marie: "Marie Lefèvre" };

/** v0.1.0 handed to Marie, its spec frozen, v0.2.0 in framing, v0.3.0 opened. */
const versionsWithClient = (): SpecVersion[] => [
  {
    number: "0.1.0",
    current: true,
    signed: false,
    state: "with_client",
    submitted: { at: "2027-02-07T09:30:00.000Z", by: "awa" },
    deliverables: { functional: "frozen" },
  },
  { number: "0.2.0", current: false, signed: false, state: "framing", submitted: null },
  { number: "0.3.0", current: false, signed: false, state: "ideas", submitted: null },
];

/** Rappels: F-001 (SMS, three criteria) and F-002 (e-mail) in v0.1.0, F-003 for v0.2.0, F-004 for v0.3.0; Paiement. */
async function project() {
  const versions = versionsWithClient();
  const team = world({ versions: versions.map(({ deliverables: _, ...version }) => version) });
  await team.run("createGroup", { title: "Rappels" });
  await team.run("createFeature", {
    group: "rappels",
    title: "Recevoir un rappel par SMS la veille",
    criteria: [
      "Le SMS part la veille à 18 h.",
      "Le SMS rappelle l’heure et le nom du salon.",
      "Un lien permet d’annuler jusqu’à 2 h avant.",
    ],
  });
  await team.run("createFeature", { group: "rappels", title: "Rappel par e-mail" });
  await team.run("createFeature", {
    group: "rappels",
    title: "Gagner des points",
    criteria: ["Des points.", "Un solde."],
    plannedFor: "0.2.0",
  });
  await team.run("createFeature", { group: "rappels", title: "Rappel vocal", plannedFor: "0.3.0" });
  await team.run("createGroup", { title: "Paiement" });
  await team.run("createFeature", { group: "paiement", title: "Payer un acompte" });
  const tables = { validations: [], changes: [] };
  const as = (permissions = MARIE, actor = "marie") => {
    const someone = world({ permissions, actor, versions, names: NAMES, tables });
    for (const [key, item] of team.store) someone.store.set(key, item);
    return someone;
  };
  return { as, tables, versions };
}

describe("functional.diff (KO-607)", () => {
  it("is a read of the team's, declared as the deliverable's part of the changes of a version", () => {
    expect(functional.versionChanges).toEqual({
      deliverable: "functional",
      diff: "functional.diff",
      requested: "functional.requested",
    });
    const diff = functional.operations.find((op) => op.id === "functional.diff");
    expect(diff).toMatchObject({ effect: "read", permission: "functional.read" });
  });

  it("lists F-003 new and F-001's C2 changed in v0.2.0, and reads a signed v0.1.0 from its snapshot", async () => {
    const { as } = await project();
    const awa = as(AWA, "awa");
    await awa.run("updateFeature", {
      feature: "F-001",
      baseVersion: 0,
      forVersion: "0.2.0",
      criteria: [
        { id: "C1", text: "Le SMS part la veille à 18 h." },
        { id: "C2", text: "Le SMS commence par le prénom de la cliente." },
        { id: "C3", text: "Un lien permet d’annuler jusqu’à 2 h avant." },
      ],
    });
    const diff = await awa.run("diff", { from: "0.1.0", to: "v0.2.0" });
    expect(diff.from).toBe("0.1.0");
    expect(diff.to).toBe("0.2.0");
    expect(
      diff.changes.map((change: { id: string; change: string }) => [change.id, change.change]),
    ).toEqual([
      ["F-001", "modified"],
      ["F-003", "new"],
    ]);
    const sms = diff.changes[0];
    expect(sms.what).toEqual({ unit: "criterion", changed: 1, of: 3, fields: [] });
    expect(sms.before[1]).toEqual({
      id: "C2",
      text: "Le SMS rappelle l’heure et le nom du salon.",
      mark: "removed",
    });
    expect(sms.after[1]).toEqual({
      id: "C2",
      text: "Le SMS commence par le prénom de la cliente.",
      mark: "added",
    });
    expect(sms.open).toEqual({ app: "functional", path: "/feature/F-001?at=0.2.0" });
    // v0.3.0 holds what v0.2.0 does, and F-004.
    const third = await awa.run("diff", { from: "0.2.0", to: "0.3.0" });
    expect(third.changes.map((change: { id: string }) => change.id)).toEqual(["F-004"]);
    expect((await awa.run("diff", { from: "0.2.0", to: "0.2.0" })).changes).toEqual([]);
    // Once v0.1.0 is signed, it reads as signed and the working copy moved on: the diff stays.
    awa.sign("0.1.0");
    const signed = await awa.run("diff", { from: "0.1.0", to: "0.2.0" });
    expect(
      signed.changes.map((change: { id: string; change: string }) => [change.id, change.change]),
    ).toEqual([
      ["F-001", "modified"],
      ["F-003", "new"],
    ]);
    expect(signed.changes[0].before[1].text).toBe("Le SMS rappelle l’heure et le nom du salon.");
  });

  it("is refused to the client side and for a version the project does not have", async () => {
    const { as } = await project();
    await expect(as().run("diff", { from: "0.1.0", to: "0.2.0" })).rejects.toMatchObject({
      messageKey: "kit.error.notFound",
    });
    await expect(as(AWA, "awa").run("diff", { from: "0.1.0", to: "0.9.0" })).rejects.toMatchObject({
      messageKey: "kit.error.notFound",
    });
  });
});

describe("functional.answerChange with planIn (KO-607)", () => {
  it("writes the feature's modification for v0.2.0, linked to her request, then the diff says she asked for it", async () => {
    const { as, tables } = await project();
    const asked = await as().run("requestChange", {
      group: "rappels",
      feature: 1,
      text: "J’aimerais que le SMS commence par le prénom de la cliente.",
    });
    const awa = as(AWA, "awa");
    const out = await awa.run("answerChange", {
      id: asked.id,
      text: "On l’ajoute à la version suivante.",
      planIn: { version: "v0.2.0" },
    });
    expect(out.planned).toEqual({
      version: "0.2.0",
      feature: "F-001",
      title: "Recevoir un rappel par SMS la veille",
      change: "modified",
    });
    expect(awa.evolutions.get("F-001@0.2.0")).toMatchObject({ version: "0.2.0", revision: 1 });
    expect(tables.changes[0]).toMatchObject({ plannedVersion: "0.2.0", plannedFeatureId: "F-001" });
    const operation = functional.operations.find((op) => op.id === "functional.answerChange");
    expect(operation?.log?.({ input: {}, output: out } as never)).toMatchObject({
      key: "functional.log.changeAnsweredPlanned",
      params: { group: "Rappels", id: "F-001", version: "0.2.0" },
    });
    expect(await awa.run("requested", { version: "0.2.0" })).toEqual({
      requested: [{ id: "F-001", by: "Marie Lefèvre", at: expect.any(String) }],
    });
    expect((await awa.run("requested", { version: "0.3.0" })).requested).toEqual([]);
    // Both sides read where it went.
    const changes = await awa.run("changes", { version: "0.1.0" });
    expect(changes.changes[0].plannedIn).toBe("0.2.0");
    // Unchanged yet: not in the diff. Once the team writes it, it is, asked for by her.
    const read = await awa.run("get", { feature: "F-001", at: "0.2.0" });
    await awa.run("updateFeature", {
      feature: "F-001",
      baseVersion: read.feature.version,
      forVersion: "0.2.0",
      title: "Recevoir un rappel par SMS avec son prénom",
    });
    const diff = await awa.run("diff", { from: "0.1.0", to: "0.2.0" });
    const sms = diff.changes.find((change: { id: string }) => change.id === "F-001");
    expect(sms).toMatchObject({
      change: "modified",
      what: { changed: 0, of: 3, fields: ["title"] },
      requested: { by: "Marie Lefèvre" },
    });
  });

  it("plans a new feature of the group for a request on the whole group", async () => {
    const { as, tables } = await project();
    const asked = await as().run("requestChange", {
      group: "rappels",
      text: "Un rappel le matin aussi. Pas trop tôt.",
    });
    const awa = as(AWA, "awa");
    const out = await awa.run("answerChange", {
      id: asked.id,
      text: "C’est noté.",
      planIn: { version: "0.3.0" },
    });
    expect(out.planned).toEqual({
      version: "0.3.0",
      feature: "F-006",
      title: "Un rappel le matin aussi.",
      change: "new",
    });
    const created = await awa.run("get", { feature: "F-006" });
    expect(created.feature).toMatchObject({
      group: "rappels",
      title: "Un rappel le matin aussi.",
      description: "Un rappel le matin aussi. Pas trop tôt.",
      plannedFor: "0.3.0",
    });
    expect(tables.changes[0]).toMatchObject({ plannedVersion: "0.3.0", plannedFeatureId: "F-006" });
  });

  it("names another feature of the group, and leaves one already planned there as it is", async () => {
    const { as } = await project();
    const asked = await as().run("requestChange", { group: "rappels", text: "Les points." });
    const awa = as(AWA, "awa");
    const out = await awa.run("answerChange", {
      id: asked.id,
      text: "Oui.",
      planIn: { version: "0.2.0", item: "F-003" },
    });
    expect(out.planned).toMatchObject({ feature: "F-003", change: "new" });
    expect(awa.evolutions.size).toBe(0);
  });

  it("is refused for an unknown version, one not above hers, a frozen one, another group or a later feature", async () => {
    const { as, versions } = await project();
    const marie = as();
    const asked = await marie.run("requestChange", { group: "rappels", text: "Le prénom." });
    const awa = as(AWA, "awa");
    const answer = (planIn: Record<string, unknown>) =>
      awa.run("answerChange", { id: asked.id, text: "Oui.", planIn });
    await expect(answer({ version: "0.9.0" })).rejects.toMatchObject({
      messageKey: "functional.error.planUnknown",
    });
    await expect(answer({ version: "0.1.0" })).rejects.toMatchObject({
      messageKey: "functional.error.planBelow",
    });
    await expect(answer({ version: "0.2.0", item: "F-005" })).rejects.toMatchObject({
      messageKey: "functional.error.planGroup",
    });
    await expect(answer({ version: "0.2.0", item: "F-004" })).rejects.toMatchObject({
      messageKey: "functional.error.planLater",
    });
    Object.assign(versions[1] as SpecVersion, { deliverables: { functional: "frozen" } });
    await expect(answer({ version: "0.2.0" })).rejects.toMatchObject({
      messageKey: "functional.error.frozen",
    });
    // Nothing was answered meanwhile: the answer can still go, unplanned.
    expect((await awa.run("answerChange", { id: asked.id, text: "Oui." })).planned).toBeNull();
  });
});

describe("functional.planRequest (KO-1007)", () => {
  it("plans a change asked during her trials in v0.2.0 as asked by her, answered, else in Later", async () => {
    const { as, tables } = await project();
    const awa = as(AWA, "awa");
    const out = await awa.run("planRequest", {
      version: "0.1.0",
      group: "paiement",
      text: "J’aimerais choisir le montant de l’acompte selon la prestation.",
      by: "marie",
      planIn: "v0.2.0",
    });
    expect(out.planned).toEqual({
      version: "0.2.0",
      feature: "F-006",
      title: "J’aimerais choisir le montant de l’acompte selon la prestation.",
      change: "new",
    });
    expect(tables.changes[0]).toMatchObject({
      version: "0.1.0",
      groupId: "paiement",
      userId: "marie",
      origin: "acceptance",
      answer: "C’est noté pour la version 0.2.0.",
      answeredByUserId: "awa",
      plannedVersion: "0.2.0",
      plannedFeatureId: "F-006",
    });
    expect(await awa.run("requested", { version: "0.2.0" })).toEqual({
      requested: [{ id: "F-006", by: "Marie Lefèvre", at: expect.any(String) }],
    });
    const operation = functional.operations.find((op) => op.id === "functional.planRequest");
    expect(operation?.log?.({ input: {}, output: out } as never)).toEqual({
      key: "functional.log.requestPlanned",
      params: { id: "F-006", version: "0.2.0", later: "no" },
    });
    const later = await awa.run("planRequest", {
      version: "0.1.0",
      group: "rappels",
      text: "Le prénom dans le SMS.",
      answer: "Pour plus tard.",
      planIn: null,
    });
    expect(later.planned).toMatchObject({ version: null, feature: "F-007", change: "new" });
    expect((await awa.run("get", { feature: "F-007" })).feature.plannedFor).toBeNull();
    expect(tables.changes[1]).toMatchObject({ userId: null, answer: "Pour plus tard." });
    expect(operation?.log?.({ input: {}, output: later } as never)).toMatchObject({
      params: { later: "yes", version: "" },
    });
  });

  it("is refused to the client side, without words, and for an unknown group", async () => {
    const { as } = await project();
    await expect(
      as().run("planRequest", { version: "0.1.0", group: "rappels", text: "x", planIn: null }),
    ).rejects.toMatchObject({ messageKey: "kit.error.notFound" });
    const awa = as(AWA, "awa");
    await expect(
      awa.run("planRequest", { version: "0.1.0", group: "rappels", text: "  ", planIn: null }),
    ).rejects.toMatchObject({ messageKey: "functional.error.changeEmpty" });
    await expect(
      awa.run("planRequest", { version: "0.1.0", group: "nope", text: "x", planIn: null }),
    ).rejects.toBeTruthy();
  });
});
