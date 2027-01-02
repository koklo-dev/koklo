import { describe, expect, it } from "vitest";
import { type SpecVersion, world } from "./world.ts";

/** KO-605: once v0.1.0 is signed, the team reads it as signed and the working copy as its state in v0.2.0. */

const OLD_C2 = "Ça marche aussi sur téléphone.";
const NEW_C2 = "Le SMS commence par le prénom de la cliente.";
const criteria = (texts: string[]) => texts.map((text, index) => ({ id: `C${index + 1}`, text }));

/** F-001 in v0.1.0, its change planned for v0.2.0, then v0.1.0 signed: the change folds into the working copy. */
async function signedWithChange() {
  const versions: SpecVersion[] = [
    { number: "0.1.0", current: true, signed: false },
    { number: "0.2.0", current: false, signed: false },
    { number: "0.3.0", current: false, signed: false },
  ];
  const w = world({ versions });
  await w.run("createGroup", { title: "Rappels" });
  await w.run("createFeature", {
    group: "rappels",
    title: "Recevoir un rappel par SMS",
    criteria: ["La veille à 18 h.", OLD_C2],
    plannedFor: "0.1.0",
  });
  await w.run("updateFeature", {
    feature: "F-001",
    baseVersion: 0,
    forVersion: "0.2.0",
    criteria: criteria(["La veille à 18 h.", NEW_C2]),
  });
  w.sign("0.1.0");
  (versions[0] as SpecVersion).current = false;
  (versions[1] as SpecVersion).current = true;
  return w;
}

const textOf = (feature: { criteria: { text: string }[] }) => feature.criteria[1]?.text;

describe("the Functional spec after a signature (KO-605)", () => {
  it("reads F-001 in v0.1.0 as signed, and in v0.2.0 as the working copy now holds it", async () => {
    const w = await signedWithChange();
    expect(w.evolutions.size).toBe(0);
    const own = await w.run("get", { feature: "F-001" });
    expect(textOf(own.feature)).toBe(OLD_C2);
    expect(own.changes).toEqual([{ version: "0.2.0", line: NEW_C2, revision: 0 }]);
    const next = await w.run("get", { feature: "F-001", at: "0.2.0" });
    expect(textOf(next.feature)).toBe(NEW_C2);
    expect(next.feature.version).toBe(0);

    const v1 = await w.run("list", { version: "0.1.0" });
    expect(v1.features).toMatchObject([{ id: "F-001", state: "frozen" }]);
    const v2 = await w.run("list", { version: "0.2.0" });
    expect(v2.features).toMatchObject([{ id: "F-001", evolvedIn: ["0.2.0"] }]);
  });

  it("writes the next change as a modification of v0.2.0, starting from what the working copy holds", async () => {
    const w = await signedWithChange();
    await w.run("updateFeature", {
      feature: "F-001",
      baseVersion: 0,
      forVersion: "0.2.0",
      title: "Recevoir un rappel par SMS avec le prénom",
    });
    const next = await w.run("get", { feature: "F-001", at: "0.2.0" });
    expect(next.feature).toMatchObject({ title: "Recevoir un rappel par SMS avec le prénom" });
    expect(textOf(next.feature)).toBe(NEW_C2);
    expect(textOf((await w.run("get", { feature: "F-001" })).feature)).toBe(OLD_C2);
  });

  it("still refuses a direct write on a feature of the signed version", async () => {
    const w = await signedWithChange();
    await expect(
      w.run("updateFeature", { feature: "F-001", baseVersion: 1, title: "Autre" }),
    ).rejects.toMatchObject({ messageKey: "functional.error.signed" });
    await expect(
      w.run("updateFeature", { feature: "F-001", baseVersion: 1, plannedFor: "0.2.0" }),
    ).rejects.toMatchObject({ messageKey: "functional.error.signed" });
  });
});

describe("functional.signedSpec (KO-912)", () => {
  it("gives the signed version's groups and features as she signed them, with their numbers", async () => {
    const w = await signedWithChange();
    await w.run("createFeature", { group: "rappels", title: "Plus tard", plannedFor: "0.2.0" });
    expect(await w.run("signedSpec", { version: "v0.1.0" })).toEqual({
      version: "0.1.0",
      groups: [
        {
          id: "rappels",
          title: "Rappels",
          description: "",
          features: [
            {
              id: "F-001",
              title: "Recevoir un rappel par SMS",
              summary: "",
              criteria: ["La veille à 18 h.", OLD_C2],
            },
          ],
        },
      ],
    });
  });

  it("gives nothing for a version not signed, or that the project does not have", async () => {
    const w = await signedWithChange();
    expect(await w.run("signedSpec", { version: "0.2.0" })).toEqual({ version: null, groups: [] });
    expect(await w.run("signedSpec", { version: "9.0.0" })).toEqual({ version: null, groups: [] });
  });
});
