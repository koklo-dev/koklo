import { describe, expect, it } from "vitest";
import { functional } from "../koklo.module.ts";
import { changeTextOf, contentKeyOf, fingerprintOf } from "../src/domain/changes.ts";
import { PROJECT, type SpecVersion, world } from "./world.ts";

/**
 * KO-608: v0.1.0 signed by Marie, then v0.2.0 handed to her with three changes (a new group, a modified feature she
 * asked for, a new feature in a group she validated): she reads what changes and validates it change by change; what
 * did not change stays validated (ADR 0003).
 */

const MARIE = ["functional.read", "functional.validate", "functional.comment", "versions.validate"];
const TEAM = ["functional.read", "functional.write", "team.members"];
const NAMES = { awa: "Awa Diallo", marie: "Marie Lefèvre" };
const OLD_C2 = "« Rappel : rendez-vous demain… »";
const NEW_C2 = "« Bonjour Inès, rendez-vous demain à 10 h 30… »";

const versionsOf = (): SpecVersion[] => [
  {
    number: "0.1.0",
    current: true,
    signed: false,
    state: "with_client",
    submitted: { at: "2027-02-07T09:30:00.000Z", by: "awa" },
  },
  { number: "0.2.0", current: false, signed: false, state: "framing", submitted: null },
];

/** The rows of the client's tables, shared by the team's world and hers. */
const tables = () => ({ validations: [], changes: [], features: [] });

type World = ReturnType<typeof world>;

/** The same project read by Marie (or another person): the spec, its planned changes and the signed snapshots. */
function her(team: World, shared: ReturnType<typeof tables>, permissions = MARIE, actor = "marie") {
  const other = world({
    permissions,
    actor,
    versions: team.versions,
    names: NAMES,
    tables: shared,
  });
  for (const [key, item] of team.store) other.store.set(key, item);
  for (const [at, change] of team.evolutions) other.evolutions.set(at, change);
  for (const [number, copy] of team.snapshots) other.snapshots.set(number, copy);
  return other;
}

/** v0.1.0 validated and signed, then v0.2.0 written and handed to her (unless `handed` is false). */
async function nextVersion(options: { handed?: boolean } = {}) {
  const shared = tables();
  const team = world({ permissions: TEAM, versions: versionsOf(), names: NAMES, tables: shared });
  await team.run("createGroup", { title: "Prestations" });
  await team.run("createFeature", {
    group: "prestations",
    title: "Voir les prestations",
    summary: "Avec la durée et le prix.",
    criteria: ["La liste s’affiche."],
    plannedFor: "0.1.0",
  });
  await team.run("createGroup", { title: "Paiement de l’acompte" });
  await team.run("createFeature", {
    group: "paiement-de-l-acompte",
    title: "Payer un acompte",
    summary: "Elle paie 10 € en réservant.",
    criteria: ["Le montant s’affiche."],
    plannedFor: "0.1.0",
  });
  await team.run("createGroup", { title: "Rappels" });
  await team.run("createFeature", {
    group: "rappels",
    title: "Recevoir un rappel par SMS",
    summary: "La veille à 18 h.",
    criteria: ["La veille à 18 h.", OLD_C2],
    plannedFor: "0.1.0",
  });
  const marie = her(team, shared);
  for (const group of ["prestations", "paiement-de-l-acompte", "rappels"]) {
    await marie.run("validateGroup", { group });
  }
  team.sign("0.1.0");
  const [v1, v2] = team.versions as [SpecVersion, SpecVersion];
  v1.current = false;
  v2.current = true;
  // v0.2.0: her request on the SMS, a new feature in the deposit, a new group.
  await team.run("updateFeature", {
    feature: "F-003",
    baseVersion: 0,
    forVersion: "0.2.0",
    title: "Le SMS de rappel dit le prénom",
    criteria: [
      { id: "C1", text: "La veille à 18 h." },
      { id: "C2", text: NEW_C2 },
    ],
  });
  await team.run("createFeature", {
    group: "paiement-de-l-acompte",
    title: "Vous choisissez le montant de l’acompte",
    summary: "Entre 0 et 30 €, prestation par prestation.",
    criteria: ["Le montant se règle par prestation."],
    plannedFor: "0.2.0",
  });
  await team.run("createGroup", { title: "Fidélité" });
  await team.run("createFeature", {
    group: "fidelite",
    title: "Une carte de fidélité",
    summary: "Au bout de 10 rendez-vous, votre cliente a une prestation offerte.",
    criteria: ["Un tampon par rendez-vous."],
    plannedFor: "0.2.0",
  });
  // Awa's answer to her request on the Rappels planned it in v0.2.0 (KO-607).
  shared.changes.push({
    id: "00000000-0000-4000-8000-000000000001",
    organizationId: "lune",
    projectId: PROJECT,
    version: "0.1.0",
    groupId: "rappels",
    featureId: "F-003",
    featureTitle: "Recevoir un rappel par SMS",
    userId: "marie",
    text: "J’aimerais que le SMS commence par le prénom de la cliente.",
    answer: "On l’ajoute à la version suivante.",
    answeredByUserId: "awa",
    answeredAt: new Date("2027-02-08T11:20:00Z"),
    plannedVersion: "0.2.0",
    plannedFeatureId: "F-003",
    createdAt: new Date("2027-02-08T09:10:00Z"),
  } as never);
  if (options.handed !== false) {
    v2.state = "with_client";
    v2.submitted = { at: "2027-03-10T09:00:00.000Z", by: "awa" };
  }
  return { team, shared, marie: her(team, shared) };
}

describe("functional.clientSpec after a signed version (KO-608)", () => {
  it("lists the three changes in her words, what waits first, and keeps the unchanged group validated", async () => {
    const { marie } = await nextVersion();
    const spec = await marie.run("clientSpec");
    expect(spec.version).toBe("0.2.0");
    expect(spec.whatChanges).toMatchObject({ live: false, total: 3, validated: 0 });
    expect(spec.whatChanges.changes).toEqual([
      {
        kind: "new",
        group: { id: "paiement-de-l-acompte", title: "Paiement de l’acompte" },
        feature: 2,
        title: "Vous choisissez le montant de l’acompte",
        text: "Entre 0 et 30 €, prestation par prestation.",
        instead: null,
        where: "group",
        requestedAt: null,
        state: "to_validate",
        fingerprint: expect.stringMatching(/^[0-9a-f]{64}$/),
      },
      expect.objectContaining({
        kind: "new",
        group: { id: "fidelite", title: "Fidélité" },
        feature: 1,
        title: "Une carte de fidélité",
        where: "new_group",
      }),
      expect.objectContaining({
        kind: "modified",
        group: { id: "rappels", title: "Rappels" },
        feature: 1,
        title: "Le SMS de rappel dit le prénom",
        text: NEW_C2,
        instead: OLD_C2,
        where: "requested",
        requestedAt: "2027-02-08T09:10:00.000Z",
        state: "to_validate",
      }),
    ]);
    const states = Object.fromEntries(
      spec.groups.map((group: { id: string; state: string }) => [group.id, group.state]),
    );
    expect(states).toEqual({
      prestations: "validated",
      "paiement-de-l-acompte": "to_validate",
      rappels: "to_validate",
      fidelite: "to_validate",
    });
    // Validated by her signature of v0.1.0.
    expect(spec.groups[0].validated).toEqual({
      at: "2027-02-09T10:00:00.000Z",
      by: "Marie Lefèvre",
      mine: true,
    });
    expect(spec.canSign).toBe(false);
  });

  it("never names a feature by its number", async () => {
    const { marie } = await nextVersion();
    const said = JSON.stringify(await marie.run("clientSpec"));
    expect(said).not.toMatch(/F-\d{3}/);
    expect(JSON.stringify(await marie.run("clientChanges"))).not.toMatch(/F-\d{3}/);
  });

  it("says the site is live when the version before is delivered", async () => {
    const { team, shared } = await nextVersion();
    (team.versions[0] as SpecVersion).state = "delivered";
    expect((await her(team, shared).run("clientSpec")).whatChanges.live).toBe(true);
  });

  it("gives no changes for a first version, and none before the next version is handed to her", async () => {
    const { marie } = await nextVersion({ handed: false });
    const spec = await marie.run("clientSpec");
    // She still reads v0.1.0, which she signed.
    expect(spec).toMatchObject({ version: "0.1.0", whatChanges: null });
    expect(await marie.run("clientChanges")).toEqual({
      version: null,
      canValidate: false,
      whatChanges: null,
    });
  });
});

describe("functional.validateChange (KO-608)", () => {
  it("validates the two waiting changes, then KO-605's signature is open for v0.2.0", async () => {
    const { marie, shared } = await nextVersion();
    const { whatChanges } = await marie.run("clientChanges");
    const [deposit, loyalty, sms] = whatChanges.changes;
    // One validated beforehand, as the board shows it.
    await marie.run("validateChange", {
      group: deposit.group.id,
      feature: deposit.feature,
      fingerprint: deposit.fingerprint,
    });
    let spec = await marie.run("clientSpec");
    expect(spec.whatChanges).toMatchObject({ total: 3, validated: 1 });
    expect(spec.whatChanges.changes.map((card: { state: string }) => card.state)).toEqual([
      "to_validate",
      "to_validate",
      "validated",
    ]);
    expect(spec.groups[1]).toMatchObject({ id: "paiement-de-l-acompte", state: "validated" });
    for (const card of [loyalty, sms]) {
      await marie.run("validateChange", {
        group: card.group.id,
        feature: card.feature,
        fingerprint: card.fingerprint,
      });
    }
    spec = await marie.run("clientSpec");
    expect(spec.whatChanges).toMatchObject({ total: 3, validated: 3 });
    expect(spec.groups.every((group: { state: string }) => group.state === "validated")).toBe(true);
    expect(spec.canSign).toBe(true);
    expect(await marie.run("validationProgress")).toEqual({
      version: "0.2.0",
      validated: 4,
      total: 4,
    });
    expect(shared.features).toEqual([
      expect.objectContaining({
        organizationId: "lune",
        spaceId: "space-lune",
        projectId: PROJECT,
        version: "0.2.0",
        featureId: "F-004",
        groupId: "paiement-de-l-acompte",
        fingerprint: deposit.fingerprint,
        userId: "marie",
      }),
      expect.objectContaining({ featureId: "F-005" }),
      expect.objectContaining({ featureId: "F-003" }),
    ]);
  });

  it("logs it and tells the team", async () => {
    const { marie } = await nextVersion();
    const [card] = (await marie.run("clientChanges")).whatChanges.changes;
    const out = await marie.run("validateChange", {
      group: card.group.id,
      feature: card.feature,
      fingerprint: card.fingerprint,
    });
    expect(out).toMatchObject({
      version: "0.2.0",
      group: { id: "paiement-de-l-acompte", title: "Paiement de l’acompte" },
      title: "Vous choisissez le montant de l’acompte",
    });
    expect(marie.notices.at(-1)).toMatchObject({
      to: { holding: "functional.write" },
      app: "functional",
      path: "/feature/F-004?at=0.2.0",
      message: {
        key: "functional.notice.changeValidated",
        params: { person: "Marie Lefèvre", title: "Vous choisissez le montant de l’acompte" },
      },
    });
    const operation = functional.operations.find((op) => op.id === "functional.validateChange");
    expect(operation).toMatchObject({ permission: "functional.validate", effect: "irreversible" });
    expect(operation?.log?.({ input: {}, output: out } as never)).toMatchObject({
      key: "functional.log.changeValidated",
      params: { title: "Vous choisissez le montant de l’acompte", version: "0.2.0" },
    });
  });

  it("asks again once the team changes what she validated", async () => {
    const { team, shared, marie } = await nextVersion();
    const loyalty = (await marie.run("clientChanges")).whatChanges.changes[1];
    await marie.run("validateChange", {
      group: "fidelite",
      feature: 1,
      fingerprint: loyalty.fingerprint,
    });
    const card = [...team.store.values()].find((item) => item.key === "F-005");
    await team.run("updateFeature", {
      feature: "F-005",
      baseVersion: card?.version,
      summary: "Au bout de 8 rendez-vous.",
    });
    const again = (await her(team, shared).run("clientChanges")).whatChanges.changes;
    expect(
      again.find((item: { title: string }) => item.title === "Une carte de fidélité"),
    ).toMatchObject({
      state: "to_validate",
      text: "Au bout de 8 rendez-vous.",
    });
  });

  it("is refused for a content changed since she read it, twice, and for what is not a change", async () => {
    const { marie } = await nextVersion();
    const [deposit] = (await marie.run("clientChanges")).whatChanges.changes;
    await expect(
      marie.run("validateChange", {
        group: deposit.group.id,
        feature: deposit.feature,
        fingerprint: "0".repeat(64),
      }),
    ).rejects.toMatchObject({ messageKey: "functional.error.changeMoved" });
    await marie.run("validateChange", {
      group: deposit.group.id,
      feature: deposit.feature,
      fingerprint: deposit.fingerprint,
    });
    await expect(
      marie.run("validateChange", {
        group: deposit.group.id,
        feature: deposit.feature,
        fingerprint: deposit.fingerprint,
      }),
    ).rejects.toMatchObject({ messageKey: "functional.error.changeValidated" });
    // The first feature of the services did not change: nothing to validate there.
    await expect(
      marie.run("validateChange", {
        group: "prestations",
        feature: 1,
        fingerprint: deposit.fingerprint,
      }),
    ).rejects.toMatchObject({ messageKey: "kit.error.notFound" });
  });

  it("is refused before the version is handed to her, and to the agency", async () => {
    const early = await nextVersion({ handed: false });
    await expect(
      early.marie.run("validateChange", {
        group: "fidelite",
        feature: 1,
        fingerprint: "a".repeat(64),
      }),
    ).rejects.toMatchObject({ messageKey: "functional.error.notWithClient" });
    const { team, shared } = await nextVersion();
    const awa = her(team, shared, [...MARIE, "functional.write"], "awa");
    await expect(
      awa.run("validateChange", { group: "fidelite", feature: 1, fingerprint: "a".repeat(64) }),
    ).rejects.toMatchObject({ messageKey: "functional.error.clientOnly" });
  });
});

describe("a change request on a change (KO-608)", () => {
  it("reads change_requested until she validates it", async () => {
    const { marie } = await nextVersion();
    await marie.run("requestChange", {
      group: "fidelite",
      feature: 1,
      text: "Plutôt au bout de 8 rendez-vous.",
    });
    const cards = (await marie.run("clientChanges")).whatChanges.changes;
    expect(
      cards.find((card: { group: { id: string } }) => card.group.id === "fidelite"),
    ).toMatchObject({
      state: "change_requested",
    });
  });

  it("is refused on a group that did not change, which stays validated", async () => {
    const { marie } = await nextVersion();
    await expect(
      marie.run("requestChange", { group: "prestations", text: "Autre chose." }),
    ).rejects.toMatchObject({ messageKey: "functional.error.alreadyValidated" });
  });
});

describe("the fingerprint and the sentence of a change (KO-608)", () => {
  const feature = {
    group: "rappels",
    title: "SMS",
    summary: "La veille.",
    description: "",
    criteria: [
      { id: "C2", text: "Deux" },
      { id: "C10", text: "Dix" },
      { id: "C1", text: "Un" },
    ],
  };

  it("is the same whatever the order of the criteria, and changes with any field", async () => {
    const reordered = { ...feature, criteria: [...feature.criteria].reverse() };
    expect(contentKeyOf(reordered)).toBe(contentKeyOf(feature));
    expect(await fingerprintOf(reordered)).toBe(await fingerprintOf(feature));
    expect(await fingerprintOf({ ...feature, description: "x" })).not.toBe(
      await fingerprintOf(feature),
    );
    expect(await fingerprintOf({ ...feature, group: "agenda" })).not.toBe(
      await fingerprintOf(feature),
    );
  });

  it("says the summary of a new feature, or its first criterion", () => {
    expect(changeTextOf(null, feature)).toEqual({ text: "La veille.", instead: null });
    expect(changeTextOf(null, { ...feature, summary: "" })).toEqual({
      text: "Deux",
      instead: null,
    });
  });

  it("shows the new summary, else the rewritten criterion with the words it replaces", () => {
    expect(changeTextOf(feature, { ...feature, summary: "Le matin." })).toEqual({
      text: "Le matin.",
      instead: "La veille.",
    });
    const rewritten = { ...feature, criteria: [{ id: "C2", text: "Deux bis" }] };
    expect(changeTextOf(feature, rewritten)).toEqual({ text: "Deux bis", instead: "Deux" });
    const added = { ...feature, criteria: [...feature.criteria, { id: "C11", text: "Onze" }] };
    expect(changeTextOf(feature, added)).toEqual({ text: "Onze", instead: null });
    expect(changeTextOf(feature, { ...feature, title: "Autre" })).toEqual({
      text: "La veille.",
      instead: null,
    });
  });
});
