import { describe, expect, it } from "vitest";
import { functional } from "../koklo.module.ts";
import { PROJECT, type SpecVersion, world } from "./world.ts";

/** The version handed to Marie by Awa on 7 February (KO-506), and v0.2.0 still in framing. */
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
];

const MARIE = ["functional.read", "functional.validate"];
const VIEWER = ["functional.read"];
const NAMES = { awa: "Awa Diallo", marie: "Marie Lefèvre" };

/** Two groups for v0.1.0 (one with a feature Koklo proposed, reviewed, with its reason), one for v0.2.0 only. */
async function written(versions = withClient()) {
  const team = world({
    versions: [{ number: "0.1.0", current: true, signed: false }, versions[1]!],
  });
  await team.run("createGroup", {
    title: "Paiement de l’acompte",
    description: "L’acompte de 10 €.",
  });
  await team.run("createFeature", {
    group: "paiement-de-l-acompte",
    title: "Payer un acompte",
    summary: "Elle paie 10 € en réservant.",
    criteria: ["Le montant s’affiche avant le paiement.", "Le paiement passe par Stripe."],
  });
  await team.run("createFeature", {
    group: "paiement-de-l-acompte",
    title: "Recevoir un reçu",
    criteria: ["Un e-mail juste après le paiement."],
  });
  await team.run("createGroup", { title: "Rappels" });
  await team.run("createFeature", {
    group: "rappels",
    title: "Rappel par SMS",
    criteria: ["La veille."],
  });
  await team.run("createGroup", { title: "Plus tard" });
  await team.run("createFeature", {
    group: "plus-tard",
    title: "Carte cadeau",
    plannedFor: "0.2.0",
  });
  // Koklo proposed the SMS reminder, with its reason, and Awa accepted it.
  const sms = [...team.store.values()].find((item) => item.data.title === "Rappel par SMS");
  Object.assign(sms?.data ?? {}, {
    proposedBy: "koklo",
    reviewed: "accepted",
    proposedWhy: "L’idée dit que les clientes oublient.",
    source: { page: "besoin", version: 1 },
  });
  return team;
}

/** The same spec read by someone else (Marie by default). */
function as(
  team: Awaited<ReturnType<typeof written>>,
  permissions = MARIE,
  actor = "marie",
  versions = withClient(),
) {
  const her = world({ permissions, actor, versions, names: NAMES });
  for (const [key, item] of team.store) her.store.set(key, item);
  return her;
}

describe("functional.clientSpec (KO-507)", () => {
  it("gives her the groups planned for her version, who sent it and when, all to validate", async () => {
    const marie = as(await written());
    const spec = await marie.run("clientSpec");
    expect(spec).toMatchObject({
      version: "0.1.0",
      state: "with_client",
      submitted: { at: "2027-02-07T09:30:00.000Z", by: "Awa Diallo" },
      canValidate: true,
    });
    expect(spec.groups.map((group: { title: string }) => group.title)).toEqual([
      "Paiement de l’acompte",
      "Rappels",
    ]);
    expect(spec.groups[0]).toEqual({
      id: "paiement-de-l-acompte",
      title: "Paiement de l’acompte",
      description: "L’acompte de 10 €.",
      state: "to_validate",
      validated: null,
      features: [
        {
          title: "Payer un acompte",
          summary: "Elle paie 10 € en réservant.",
          criteria: ["Le montant s’affiche avant le paiement.", "Le paiement passe par Stripe."],
        },
        {
          title: "Recevoir un reçu",
          summary: "",
          criteria: ["Un e-mail juste après le paiement."],
        },
      ],
      changes: [],
      later: [],
    });
  });

  it("never gives her the agency's fields: numbers, Koklo's proposal and reason, the review, the source", async () => {
    const said = JSON.stringify(await as(await written()).run("clientSpec"));
    for (const word of [
      "proposedBy",
      "proposedWhy",
      "reviewed",
      "toReview",
      "source",
      "koklo",
      "les clientes oublient",
      "F-00",
      '"C1"',
      "plannedFor",
      'description":"","criteria',
    ]) {
      expect(said).not.toContain(word);
    }
    expect(said).not.toContain("Carte cadeau");
  });

  it("gives nothing while the version is in framing, or was never handed to her", async () => {
    const framing = withClient().map((version) => ({ ...version, state: "framing" as const }));
    expect(await as(await written(), MARIE, "marie", framing).run("clientSpec")).toEqual({
      version: null,
      state: null,
      submitted: null,
      canValidate: false,
      canRequest: false,
      agency: { name: "", elide: "no" },
      groups: [],
    });
    const never = withClient().map((version) => ({ ...version, submitted: null }));
    expect((await as(await written(), MARIE, "marie", never).run("clientSpec")).version).toBeNull();
  });

  it("lets a Viewer read but not validate", async () => {
    const viewer = as(await written(), VIEWER, "paul");
    const spec = await viewer.run("clientSpec");
    expect(spec.groups).toHaveLength(2);
    expect(spec.canValidate).toBe(false);
  });

  it("keeps reading a signed version, without validating it again", async () => {
    const signed = withClient().map((version, index) =>
      index === 0 ? { ...version, state: "validated" as const, signed: true } : version,
    );
    const spec = await as(await written(), MARIE, "marie", signed).run("clientSpec");
    expect(spec).toMatchObject({ version: "0.1.0", state: "validated", canValidate: false });
  });
});

describe("functional.validateGroup (KO-507)", () => {
  it("records her validation for the version, logs it and tells the team", async () => {
    const marie = as(await written());
    const out = await marie.run("validateGroup", { group: "rappels" });
    expect(out).toEqual({
      version: "0.1.0",
      group: { id: "rappels", title: "Rappels" },
      validatedAt: "2027-02-08T10:00:00.000Z",
    });
    expect(marie.validations).toEqual([
      expect.objectContaining({
        organizationId: "lune",
        spaceId: "space-lune",
        projectId: PROJECT,
        version: "0.1.0",
        groupId: "rappels",
        userId: "marie",
      }),
    ]);
    expect(marie.notices).toEqual([
      expect.objectContaining({
        to: { holding: "functional.write" },
        app: "functional",
        path: "/group/rappels",
        message: expect.objectContaining({
          key: "functional.notice.validated",
          params: expect.objectContaining({ person: "Marie Lefèvre", group: "Rappels" }),
        }),
      }),
    ]);
    const operation = functional.operations.find((op) => op.id === "functional.validateGroup");
    expect(operation?.log?.({ input: {}, output: out } as never)).toMatchObject({
      key: "functional.log.groupValidated",
      params: { group: "Rappels", version: "0.1.0" },
    });
    const spec = await marie.run("clientSpec");
    expect(spec.groups[1]).toMatchObject({
      state: "validated",
      validated: { at: "2027-02-08T10:00:00.000Z", by: "Marie Lefèvre", mine: true },
    });
    expect(await marie.run("validationProgress", {})).toEqual({
      version: "0.1.0",
      validated: 1,
      total: 2,
    });
  });

  it("is refused while no version waits for her, for a group not in it, and twice", async () => {
    const framing = withClient().map((version) => ({ ...version, state: "framing" as const }));
    await expect(
      as(await written(), MARIE, "marie", framing).run("validateGroup", { group: "rappels" }),
    ).rejects.toMatchObject({ messageKey: "functional.error.notWithClient" });
    const signed = withClient().map((version) => ({ ...version, state: "validated" as const }));
    await expect(
      as(await written(), MARIE, "marie", signed).run("validateGroup", { group: "rappels" }),
    ).rejects.toMatchObject({ messageKey: "functional.error.notWithClient" });
    const marie = as(await written());
    await expect(marie.run("validateGroup", { group: "plus-tard" })).rejects.toMatchObject({
      messageKey: "kit.error.notFound",
    });
    await expect(marie.run("validateGroup", { group: "nowhere" })).rejects.toMatchObject({
      messageKey: "kit.error.notFound",
    });
    await marie.run("validateGroup", { group: "rappels" });
    await expect(marie.run("validateGroup", { group: "rappels" })).rejects.toMatchObject({
      messageKey: "functional.error.alreadyValidated",
    });
    expect(marie.validations).toHaveLength(1);
  });

  it("is the client's: a Viewer and the agency cannot validate", async () => {
    const team = await written();
    // The platform checks the permission before `run` (tested over the API): a Viewer holds no `functional.validate`.
    const operation = functional.operations.find((op) => op.id === "functional.validateGroup");
    expect(operation).toMatchObject({ permission: "functional.validate", effect: "irreversible" });
    // Someone who holds both (a misconfigured role) is still of the agency.
    await expect(
      as(team, [...MARIE, "functional.write"], "awa").run("validateGroup", { group: "rappels" }),
    ).rejects.toMatchObject({ messageKey: "functional.error.clientOnly" });
    expect(functional.clientOnly).toContain("functional.validate");
  });
});

describe("functional.validationProgress (KO-507)", () => {
  it("counts the groups of a named version, none validated before it reaches her", async () => {
    const team = as(
      await written(),
      ["functional.read", "functional.write", "team.members"],
      "awa",
    );
    expect(await team.run("validationProgress", { version: "v0.1.0" })).toEqual({
      version: "0.1.0",
      validated: 0,
      total: 2,
    });
    expect(await team.run("validationProgress", { version: "0.2.0" })).toEqual({
      version: "0.2.0",
      validated: 0,
      total: 1,
    });
    expect(await team.run("validationProgress", { version: "9.9.9" })).toEqual({
      version: null,
      validated: 0,
      total: 0,
    });
  });

  it("tells the client side of the version handed to her only", async () => {
    const marie = as(await written(), MARIE, "marie");
    expect(await marie.run("validationProgress")).toEqual({
      version: "0.1.0",
      validated: 0,
      total: 2,
    });
    expect(await marie.run("validationProgress", { version: "0.2.0" })).toEqual({
      version: null,
      validated: 0,
      total: 0,
    });
  });
});
