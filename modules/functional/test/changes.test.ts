import { describe, expect, it } from "vitest";
import { functional } from "../koklo.module.ts";
import { PROJECT, type SpecVersion, world } from "./world.ts";

/** v0.1.0 handed to Marie by Awa on 7 February (KO-506), v0.2.0 in framing, v0.3.0 opened. */
const withClient = (): SpecVersion[] => [
  {
    number: "0.1.0",
    current: true,
    signed: false,
    state: "with_client" as const,
    submitted: { at: "2027-02-07T09:30:00.000Z", by: "awa" },
    deliverables: { functional: "frozen" as const },
  },
  { number: "0.2.0", current: false, signed: false, state: "framing" as const, submitted: null },
  { number: "0.3.0", current: false, signed: false, state: "ideas" as const, submitted: null },
];

const MARIE = ["functional.read", "functional.validate", "functional.comment"];
const VIEWER = ["functional.read"];
const AWA = ["functional.read", "functional.write", "team.members"];
const NAMES = { awa: "Awa Diallo", marie: "Marie Lefèvre" };

/** Rappels for v0.1.0 (two features, one more for v0.2.0, one for later, one proposal to review), Paiement too. */
async function project(versions = withClient()) {
  // The team wrote the spec before freezing it for v0.1.0.
  const team = world({
    versions: versions.map(({ deliverables: _, ...version }) => ({ ...version })),
  });
  await team.run("createGroup", { title: "Rappels", description: "Ce qui évite les oublis." });
  await team.run("createFeature", {
    group: "rappels",
    title: "Rappel par SMS",
    summary: "La veille.",
  });
  await team.run("createFeature", { group: "rappels", title: "Rappel par e-mail" });
  await team.run("createFeature", {
    group: "rappels",
    title: "Prénom dans le SMS",
    summary: "Le SMS commence par le prénom.",
    plannedFor: "0.2.0",
  });
  await team.run("createFeature", { group: "rappels", title: "Rappel vocal", plannedFor: "0.3.0" });
  await team.run("createFeature", { group: "rappels", title: "Rappel WhatsApp" });
  await team.run("createFeature", {
    group: "rappels",
    title: "Rappel proposé",
    plannedFor: "0.2.0",
  });
  await team.run("createGroup", { title: "Paiement" });
  await team.run("createFeature", { group: "paiement", title: "Payer un acompte" });
  const byTitle = (title: string) =>
    [...team.store.values()].find((item) => item.data.title === title);
  // WhatsApp is planned for no version ("Later"); Koklo's proposal waits in the Review.
  Object.assign(byTitle("Rappel WhatsApp") ?? {}, { plannedFor: null });
  Object.assign(byTitle("Rappel proposé")?.data ?? {}, { proposedBy: "koklo", toReview: true });
  const tables = { validations: [], changes: [] };
  /** The same project read by someone: Marie by default, or Awa of the agency. */
  const as = (permissions = MARIE, actor = "marie", read = versions) => {
    const someone = world({ permissions, actor, versions: read, names: NAMES, tables });
    for (const [key, item] of team.store) someone.store.set(key, item);
    return someone;
  };
  return { as, tables };
}

describe("functional.requestChange (KO-508)", () => {
  it("records her words on the group, tells the team once, and the group reads change requested", async () => {
    const { as, tables } = await project();
    const marie = as();
    const out = await marie.run("requestChange", {
      group: "rappels",
      text: "  J’aimerais que le SMS commence par le prénom.\u202E\n ",
    });
    expect(out).toEqual({
      id: expect.any(String),
      version: "0.1.0",
      group: { id: "rappels", title: "Rappels" },
      feature: null,
      at: expect.any(String),
    });
    expect(tables.changes).toEqual([
      expect.objectContaining({
        organizationId: "lune",
        spaceId: "space-lune",
        projectId: PROJECT,
        version: "0.1.0",
        groupId: "rappels",
        userId: "marie",
        text: "J’aimerais que le SMS commence par le prénom.",
      }),
    ]);
    expect(marie.notices).toEqual([
      {
        to: { holding: "functional.write" },
        app: "versions",
        message: expect.objectContaining({
          key: "functional.notice.changeRequested",
          params: expect.objectContaining({ person: "Marie Lefèvre", group: "Rappels" }),
        }),
        detail: expect.objectContaining({ params: { version: "0.1.0" } }),
      },
    ]);
    const operation = functional.operations.find((op) => op.id === "functional.requestChange");
    expect(operation).toMatchObject({ permission: "functional.comment", effect: "irreversible" });
    expect(operation?.log?.({ input: {}, output: out } as never)).toMatchObject({
      key: "functional.log.changeRequested",
      params: { group: "Rappels", version: "0.1.0" },
    });
    const spec = await marie.run("clientSpec");
    expect(spec.canRequest).toBe(true);
    expect(spec.agency).toEqual({ name: "Atelier Lumière", elide: "yes" });
    expect(spec.groups.find((group: { id: string }) => group.id === "rappels")).toMatchObject({
      state: "change_requested",
      validated: null,
      changes: [
        {
          part: { id: "rappels", title: "Rappels" },
          item: null,
          text: "J’aimerais que le SMS commence par le prénom.",
          author: "Marie Lefèvre",
          mine: true,
          answer: null,
        },
      ],
    });
  });

  it("names a feature by its place in the group, and keeps its title only", async () => {
    const { as, tables } = await project();
    const out = await as().run("requestChange", {
      group: "rappels",
      feature: 2,
      text: "Aussi le soir.",
    });
    expect(out.feature).toBe("Rappel par e-mail");
    expect(tables.changes[0]).toMatchObject({ featureTitle: "Rappel par e-mail" });
    const said = JSON.stringify(await as().run("clientSpec"));
    expect(said).toContain('"item":"Rappel par e-mail"');
    expect(said).not.toContain("F-00");
    expect(said).not.toContain('"marie"');
    expect(said).not.toContain('"awa"');
  });

  it("is refused empty, out of her version, on a group or feature she does not read, validated, or waiting", async () => {
    const { as, tables } = await project();
    const marie = as();
    await expect(
      marie.run("requestChange", { group: "rappels", text: " \u200B\n" }),
    ).rejects.toMatchObject({
      messageKey: "functional.error.changeEmpty",
    });
    await expect(
      marie.run("requestChange", { group: "rappels", text: "x".repeat(2001) }),
    ).rejects.toMatchObject({ messageKey: "kit.error.invalidInput" });
    const framing = withClient().map((version) => ({ ...version, state: "framing" as const }));
    await expect(
      as(MARIE, "marie", framing).run("requestChange", { group: "rappels", text: "Oui" }),
    ).rejects.toMatchObject({ messageKey: "functional.error.notWithClient" });
    // A version past her validation that the host does not say she signed.
    const unsigned = withClient().map((version) => ({ ...version, state: "validated" as const }));
    await expect(
      as(MARIE, "marie", unsigned).run("requestChange", { group: "rappels", text: "Oui" }),
    ).rejects.toMatchObject({ messageKey: "functional.error.notWithClient" });
    await expect(
      marie.run("requestChange", { group: "nowhere", text: "Oui" }),
    ).rejects.toMatchObject({
      messageKey: "kit.error.notFound",
    });
    await expect(
      marie.run("requestChange", { group: "rappels", feature: 3, text: "Oui" }),
    ).rejects.toMatchObject({ messageKey: "kit.error.notFound" });
    await marie.run("requestChange", { group: "rappels", text: "Le prénom." });
    await expect(
      marie.run("requestChange", { group: "rappels", text: "Encore" }),
    ).rejects.toMatchObject({
      messageKey: "functional.error.changeWaiting",
    });
    await marie.run("validateGroup", { group: "paiement" });
    await expect(
      marie.run("requestChange", { group: "paiement", text: "Oui" }),
    ).rejects.toMatchObject({
      messageKey: "functional.error.alreadyValidated",
    });
    expect(tables.changes).toHaveLength(1);
    expect(marie.notices).toHaveLength(2);
  });

  it("records a request on the version she signed, for a later version, whatever she validated (KO-912)", async () => {
    const { as, tables } = await project();
    const marie = as();
    await marie.run("validateGroup", { group: "rappels" });
    const signed = withClient().map((version, index) =>
      index === 0
        ? { ...version, signed: true, state: "construction" as const, current: false }
        : version,
    );
    const out = await as(MARIE, "marie", signed).run("requestChange", {
      group: "rappels",
      feature: 1,
      text: "Le prénom dans le SMS.",
    });
    expect(out).toMatchObject({ version: "0.1.0", feature: "Rappel par SMS" });
    expect(tables.changes).toEqual([
      expect.objectContaining({
        version: "0.1.0",
        groupId: "rappels",
        featureTitle: "Rappel par SMS",
      }),
    ]);
    await expect(
      as(MARIE, "marie", signed).run("requestChange", { group: "rappels", text: "Encore" }),
    ).rejects.toMatchObject({ messageKey: "functional.error.changeWaiting" });
  });

  it("is the client's: the agency cannot ask in her name, a Viewer reads only", async () => {
    const { as } = await project();
    await expect(
      as([...MARIE, "functional.write"], "awa").run("requestChange", {
        group: "rappels",
        text: "Oui",
      }),
    ).rejects.toMatchObject({ messageKey: "functional.error.changeClientOnly" });
    expect(functional.clientOnly).toContain("functional.comment");
    expect(functional.permissions).toContain("functional.comment");
    // The platform checks `functional.comment` before `run` (over the API); the spec says she cannot ask.
    expect((await as(VIEWER).run("clientSpec")).canRequest).toBe(false);
  });
});

describe("functional.answerChange (KO-508)", () => {
  it("signs the team's answer, tells her once, and the group waits for her validation", async () => {
    const { as, tables } = await project();
    const marie = as();
    const asked = await marie.run("requestChange", { group: "rappels", text: "Le prénom." });
    const awa = as(AWA, "awa");
    const out = await awa.run("answerChange", {
      id: asked.id,
      text: "Bonne idée, on l’ajoute à la version suivante.",
    });
    expect(out).toEqual({
      id: asked.id,
      group: { id: "rappels", title: "Rappels" },
      at: expect.any(String),
      planned: null,
    });
    expect(tables.changes[0]).toMatchObject({
      answer: "Bonne idée, on l’ajoute à la version suivante.",
      answeredByUserId: "awa",
      answeredAt: expect.any(Date),
    });
    expect(awa.notices).toEqual([
      {
        to: { holding: "functional.read", userIds: ["marie"] },
        app: "idea",
        path: "/functional/rappels",
        message: expect.objectContaining({
          key: "functional.notice.changeAnswered",
          params: expect.objectContaining({ person: "Awa Diallo", group: "Rappels" }),
        }),
        detail: expect.objectContaining({ key: "functional.notice.changeAnsweredDetail" }),
      },
    ]);
    const operation = functional.operations.find((op) => op.id === "functional.answerChange");
    expect(operation).toMatchObject({ permission: "functional.write", effect: "irreversible" });
    expect(operation?.log?.({ input: {}, output: out } as never)).toMatchObject({
      key: "functional.log.changeAnswered",
      params: { group: "Rappels" },
    });
    const group = (await marie.run("clientSpec")).groups.find(
      (item: { id: string }) => item.id === "rappels",
    );
    expect(group).toMatchObject({
      state: "change_requested",
      changes: [
        {
          mine: true,
          answer: { text: "Bonne idée, on l’ajoute à la version suivante.", by: "Awa Diallo" },
        },
      ],
    });
    // She may ask again, or validate the group as it is.
    await marie.run("requestChange", { group: "rappels", text: "Et le soir ?" });
    await marie.run("validateGroup", { group: "rappels" });
    const after = (await marie.run("clientSpec")).groups.find(
      (item: { id: string }) => item.id === "rappels",
    );
    expect(after.state).toBe("validated");
    expect(after.changes).toHaveLength(2);
  });

  it("is refused twice, empty, for a request of another project, and to the client side", async () => {
    const { as } = await project();
    const asked = await as().run("requestChange", { group: "rappels", text: "Le prénom." });
    const awa = as(AWA, "awa");
    await expect(awa.run("answerChange", { id: asked.id, text: "  " })).rejects.toMatchObject({
      messageKey: "functional.error.changeEmpty",
    });
    await awa.run("answerChange", { id: asked.id, text: "Oui." });
    await expect(awa.run("answerChange", { id: asked.id, text: "Encore." })).rejects.toMatchObject({
      messageKey: "functional.error.changeAnswered",
    });
    await expect(
      awa.run("answerChange", { id: "11111111-1111-4111-8111-111111111111", text: "Oui." }),
    ).rejects.toMatchObject({ messageKey: "kit.error.notFound" });
    // Someone of the client side given `functional.write` by mistake still does not answer.
    await expect(
      as([...MARIE, "functional.write"]).run("answerChange", { id: asked.id, text: "Oui." }),
    ).rejects.toMatchObject({ messageKey: "kit.error.notFound" });
    expect(awa.notices).toHaveLength(1);
  });
});

describe("functional.changes (KO-508)", () => {
  it("gives the team every request of the version with its answer, and lets it answer", async () => {
    const { as } = await project();
    await as().run("requestChange", { group: "rappels", feature: 1, text: "Le prénom." });
    await as().run("requestChange", { group: "paiement", text: "Un acompte de 5 €." });
    const awa = as(AWA, "awa");
    const read = await awa.run("changes", { version: "v0.1.0" });
    expect(read).toMatchObject({
      version: "0.1.0",
      canAnswer: true,
      changes: [
        {
          part: { id: "rappels", title: "Rappels" },
          item: "Rappel par SMS",
          text: "Le prénom.",
          author: "Marie Lefèvre",
          mine: false,
        },
        { part: { id: "paiement", title: "Paiement" }, item: null, text: "Un acompte de 5 €." },
      ],
    });
    expect(await awa.run("changes", { version: "0.2.0" })).toEqual({
      version: "0.2.0",
      changes: [],
      canAnswer: true,
    });
  });

  it("gives the client side the requests of her version only, without a way to answer or anyone's id", async () => {
    const { as } = await project();
    const asked = await as().run("requestChange", { group: "rappels", text: "Le prénom." });
    await as(AWA, "awa").run("answerChange", { id: asked.id, text: "Oui." });
    const viewer = as(VIEWER, "lea");
    const read = await viewer.run("changes", {});
    expect(read).toMatchObject({
      version: "0.1.0",
      canAnswer: false,
      changes: [
        { author: "Marie Lefèvre", mine: false, answer: { text: "Oui.", by: "Awa Diallo" } },
      ],
    });
    const said = JSON.stringify(read);
    expect(said).not.toContain('"marie"');
    expect(said).not.toContain('"awa"');
    expect(await viewer.run("changes", { version: "0.2.0" })).toEqual({
      version: null,
      changes: [],
      canAnswer: false,
    });
    const framing = withClient().map((version) => ({ ...version, state: "framing" as const }));
    expect((await as(MARIE, "marie", framing).run("changes", {})).changes).toEqual([]);
  });
});

describe("Prévu plus tard (KO-508)", () => {
  it("lists the group's kept features planned after her version, as next or later, never by number", async () => {
    const { as } = await project();
    const spec = await as().run("clientSpec");
    const rappels = spec.groups.find((group: { id: string }) => group.id === "rappels");
    expect(rappels.features.map((feature: { title: string }) => feature.title)).toEqual([
      "Rappel par SMS",
      "Rappel par e-mail",
    ]);
    expect(rappels.later).toEqual([
      { title: "Prénom dans le SMS", summary: "Le SMS commence par le prénom.", when: "next" },
      { title: "Rappel vocal", summary: "", when: "later" },
      { title: "Rappel WhatsApp", summary: "", when: "later" },
    ]);
    expect(JSON.stringify(rappels.later)).not.toContain("0.2.0");
    expect(JSON.stringify(spec)).not.toContain("Rappel proposé");
    expect(spec.groups.find((group: { id: string }) => group.id === "paiement").later).toEqual([]);
  });
});
