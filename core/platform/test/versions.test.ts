import { describe, expect, it } from "vitest";
import { isModuleEnabled, previewModulesOf } from "../src/preview-modules.ts";
import {
  currentVersionOf,
  evolutionRefusal,
  formatVersion,
  isSignable,
  nextAbove,
  nextVersionOf,
  parseVersion,
  resolveVersion,
  stageOfVersion,
  VERSION_STATES,
  type VersionState,
  versionOperationSpecs,
} from "../src/versions.ts";

const version = (id: string, text: string, state: VersionState = "framing") => ({
  id,
  state,
  ...(parseVersion(text) as { major: number; minor: number; patch: number }),
});

const versions = [
  version("v2", "0.2.0", "ideas"),
  version("v1", "0.1.0"),
  version("v10", "0.10.0", "ideas"),
];

const element = (name: string, planned: string | null, retired: string | null = null) => ({
  name,
  plannedVersionId: planned,
  retiredInVersionId: retired,
});

const elements = [
  element("first", "v1"),
  element("second", "v2"),
  element("tenth", "v10"),
  element("later", null),
  element("retired in 0.2.0", "v1", "v2"),
];

const contentOf = (id: string) => resolveVersion(elements, versions, id).map((item) => item.name);

describe("resolveVersion (ADR 0003, KO-401)", () => {
  it("leaves an element planned for v0.2.0 out of v0.1.0 and holds it in v0.2.0", () => {
    expect(contentOf("v1")).toEqual(["first", "retired in 0.2.0"]);
    expect(contentOf("v2")).toEqual(["first", "second"]);
  });

  it("orders versions by number, not by text, and never holds what is planned for Later", () => {
    expect(contentOf("v10")).toEqual(["first", "second", "tenth"]);
  });

  it("refuses a version the project does not have", () => {
    expect(() => resolveVersion(elements, versions, "v3")).toThrow("Unknown version v3");
  });
});

describe("resolveVersion with evolutions (ADR 0003, KO-604)", () => {
  const signed = [
    version("v1", "0.1.0", "validated"),
    version("v2", "0.2.0"),
    version("v3", "0.3.0", "ideas"),
  ];
  const f020 = {
    id: "f020",
    plannedVersionId: "v1",
    retiredInVersionId: null,
    data: { c2: "old" },
  };
  const later = { id: "later", plannedVersionId: null, retiredInVersionId: null, data: {} };
  const evolutions = [
    { entityId: "f020", versionId: "v2", data: { c2: "new" } },
    { entityId: "f020", versionId: "v3", data: { c2: "newer" } },
    { entityId: "later", versionId: "v2", data: { c2: "nothing" } },
  ];
  const at = (id: string) => resolveVersion([f020, later], signed, id, evolutions);

  it("keeps the base in the signed version and applies the highest evolution not above each version", () => {
    expect(at("v1")).toEqual([f020]);
    expect(at("v2")).toEqual([{ ...f020, data: { c2: "new" }, evolvedIn: "v2" }]);
    expect(at("v3")).toEqual([{ ...f020, data: { c2: "newer" }, evolvedIn: "v3" }]);
  });

  it("leaves out an evolution at or below the element's base", () => {
    const moved = { ...f020, plannedVersionId: "v2" };
    expect(resolveVersion([moved], signed, "v2", evolutions)).toEqual([moved]);
  });

  it("says where an element may evolve", () => {
    const [v1, v2] = signed as [(typeof signed)[0], (typeof signed)[0]];
    expect(evolutionRefusal(v1, v2)).toBeUndefined();
    expect(evolutionRefusal(undefined, v2)).toBe("later");
    expect(evolutionRefusal(v2, v1)).toBe("notAbove");
    expect(evolutionRefusal(v2, v2)).toBe("notAbove");
    expect(evolutionRefusal(v1, { ...v2, state: "validated" })).toBe("signed");
  });
});

describe("the current version and the stage told", () => {
  it("is the lowest unsigned version, else the highest", () => {
    expect(currentVersionOf(versions)?.id).toBe("v1");
    expect(currentVersionOf([version("v1", "0.1.0", "delivered"), versions[0]!])?.id).toBe("v2");
    expect(
      currentVersionOf([version("v1", "0.1.0", "delivered"), version("v2", "0.2.0", "validated")])
        ?.id,
    ).toBe("v2");
    expect(currentVersionOf([])).toBeUndefined();
  });

  it("keeps the first version at the idea until it is published, then in framing, as before", () => {
    const framing = { state: "framing" as const };
    expect(stageOfVersion(framing, { first: true, ideaPublished: false })).toBe("idea");
    expect(stageOfVersion(framing, { first: true, ideaPublished: true })).toBe("framing");
    expect(stageOfVersion(framing, { first: false, ideaPublished: false })).toBe("framing");
    const told = VERSION_STATES.map((state) =>
      stageOfVersion({ state }, { first: false, ideaPublished: true }),
    );
    expect(told).toEqual([
      "idea",
      "framing",
      "validation",
      "framing",
      "validation",
      "construction",
      "acceptance",
      "delivery",
    ]);
  });

  it("reads and writes numbers", () => {
    expect(formatVersion(parseVersion("v1.20.3")!)).toBe("1.20.3");
    for (const text of ["1.2", "01.2.3", "a.b.c", "1.2.3-rc"]) {
      expect(parseVersion(text), text).toBeUndefined();
    }
    const input = versionOperationSpecs.create.input;
    const projectId = "00000000-0000-4000-8000-000000000000";
    expect(input.safeParse({ projectId, title: "Payer", number: "two" }).success).toBe(false);
    expect(input.parse({ projectId, title: " Payer\n en ligne " })).toEqual({
      projectId,
      title: "Payer en ligne",
      goal: "",
    });
  });

  it("proposes the minor after the highest version, and opens one with a number alone (KO-601)", () => {
    const at = (minor: number, major = 0) => ({ major, minor, patch: 0 });
    expect(formatVersion(nextVersionOf([]))).toBe("0.1.0");
    expect(formatVersion(nextVersionOf([at(3), at(1), { ...at(2), patch: 4 }]))).toBe("0.4.0");
    expect(formatVersion(nextVersionOf([at(1), at(0, 1)]))).toBe("1.1.0");
    const projectId = "00000000-0000-4000-8000-000000000000";
    expect(versionOperationSpecs.create.input.parse({ projectId, number: "v0.4.0" })).toEqual({
      projectId,
      number: "v0.4.0",
      title: "",
      goal: "",
    });
  });
});

describe("KOKLO_PREVIEW_MODULES (KO-401)", () => {
  it("turns on the listed preview modules only, and leaves the other modules alone", () => {
    expect(previewModulesOf(undefined)).toEqual([]);
    expect(previewModulesOf(" framing, functional,framing ")).toEqual(["framing", "functional"]);
    expect(isModuleEnabled("framing", [])).toBe(false);
    expect(isModuleEnabled("framing", ["framing"])).toBe(true);
    expect(isModuleEnabled("idea", [])).toBe(true);
  });

  it("stops on a name that is no preview module", () => {
    expect(() => previewModulesOf("functional")).toThrow(/"functional" needs "framing"/);
    expect(previewModulesOf("framing")).toEqual(["framing"]);
    expect(() => previewModulesOf("framing,idea")).toThrow(/KOKLO_PREVIEW_MODULES.*"idea"/);
  });

  it("turns the Review on with the framing it reviews (KO-501)", () => {
    expect(previewModulesOf("framing,functional,review")).toEqual([
      "framing",
      "functional",
      "review",
    ]);
    expect(previewModulesOf("framing,review")).toEqual(["framing", "review"]);
    expect(() => previewModulesOf("review")).toThrow(/"review" needs "framing"/);
    expect(isModuleEnabled("review", ["framing", "functional"])).toBe(false);
  });

  it("turns Versions on with the framing whose deliverables it submits (KO-506)", () => {
    expect(previewModulesOf("framing,versions")).toEqual(["framing", "versions"]);
    expect(() => previewModulesOf("versions")).toThrow(/"versions" needs "framing"/);
    expect(isModuleEnabled("versions", ["framing"])).toBe(false);
  });

  it("turns the Design on with the framing whose folder opens it (KO-701)", () => {
    expect(previewModulesOf("framing,design")).toEqual(["framing", "design"]);
    expect(() => previewModulesOf("design")).toThrow(/"design" needs "framing"/);
    expect(isModuleEnabled("design", ["framing"])).toBe(false);
    expect(isModuleEnabled("design", ["framing", "design"])).toBe(true);
  });

  it("turns Mockups on with the Design whose screens it draws (KO-801)", () => {
    expect(previewModulesOf("framing,design,mockups")).toEqual(["framing", "design", "mockups"]);
    expect(() => previewModulesOf("framing,mockups")).toThrow(/"mockups" needs "design"/);
    expect(isModuleEnabled("mockups", ["framing", "design"])).toBe(false);
    expect(isModuleEnabled("mockups", ["framing", "design", "mockups"])).toBe(true);
  });

  it("turns Data on with the framing whose folder opens it (KO-1304)", () => {
    expect(previewModulesOf("framing,data")).toEqual(["framing", "data"]);
    expect(() => previewModulesOf("data")).toThrow(/"data" needs "framing"/);
    expect(isModuleEnabled("data", ["framing"])).toBe(false);
    expect(isModuleEnabled("data", ["framing", "data"])).toBe(true);
  });

  it("turns Technical on with the framing whose folder opens it (KO-1308)", () => {
    expect(previewModulesOf("framing,technical")).toEqual(["framing", "technical"]);
    expect(() => previewModulesOf("technical")).toThrow(/"technical" needs "framing"/);
    expect(isModuleEnabled("technical", ["framing"])).toBe(false);
    expect(isModuleEnabled("technical", ["framing", "technical"])).toBe(true);
  });

  it("turns Architecture on with the framing whose folder opens it (KO-1310)", () => {
    expect(previewModulesOf("framing,architecture")).toEqual(["framing", "architecture"]);
    expect(() => previewModulesOf("architecture")).toThrow(/"architecture" needs "framing"/);
    expect(isModuleEnabled("architecture", ["framing"])).toBe(false);
    expect(isModuleEnabled("architecture", ["framing", "architecture"])).toBe(true);
  });

  it("turns Tickets on with the Versions and the Design it breaks down (KO-901)", () => {
    expect(previewModulesOf("framing,versions,design,tickets")).toEqual([
      "framing",
      "versions",
      "design",
      "tickets",
    ]);
    expect(() => previewModulesOf("framing,design,tickets")).toThrow(/"tickets" needs "versions"/);
    expect(() => previewModulesOf("framing,versions,tickets")).toThrow(/"tickets" needs "design"/);
    expect(isModuleEnabled("tickets", ["framing", "versions", "design"])).toBe(false);
    expect(isModuleEnabled("tickets", ["framing", "versions", "design", "tickets"])).toBe(true);
  });
});

describe("isSignable and nextAbove (KO-605)", () => {
  it("signs a version only once every lower one is signed", () => {
    const v1 = version("v1", "0.1.0", "with_client");
    const v2 = version("v2", "0.2.0", "with_client");
    const v3 = version("v3", "0.3.0", "ideas");
    expect(isSignable(v1, [v2, v1, v3])).toEqual({ signable: true });
    expect(isSignable(v2, [v2, v1, v3])).toEqual({ signable: false, first: v1 });
    const signed = { ...v1, state: "validated" as const };
    expect(isSignable(v2, [v2, signed, v3])).toEqual({ signable: true });
    // A deleted version is gone from the list: it no longer holds the next one back.
    expect(isSignable(v3, [v3, signed])).toEqual({ signable: true });
  });

  it("gives the lowest version above, whatever its state", () => {
    expect(nextAbove(versions[1] as (typeof versions)[number], versions)?.id).toBe("v2");
    expect(nextAbove(versions[0] as (typeof versions)[number], versions)?.id).toBe("v10");
    expect(nextAbove(versions[2] as (typeof versions)[number], versions)).toBeUndefined();
  });
});
