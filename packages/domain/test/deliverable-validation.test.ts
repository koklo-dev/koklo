import { describe, expect, it } from "vitest";
import {
  DELIVERABLE_DEPENDENCIES,
  DELIVERABLE_ENTITY_KINDS,
  type DeliverableKey,
  deliverableStatusOf,
} from "../src/index.ts";

/**
 * TK-100 batch B (B325 b, c): which entities make up a deliverable and how the status is deduced from the sign-offs
 * of its targets (items, block, whole deliverable). Pure rule.
 */
describe("entities of a deliverable (B325 c)", () => {
  it("Features = feature, rule, roles, flow; Data = table, relations, fixture; Architecture = component, archflow, adr; Technical = stack, endpoint, nfr, environments; Security = threat, sensitive, rights, asvs, security_summary; the others without an indexed entity", () => {
    expect(DELIVERABLE_ENTITY_KINDS.functional).toEqual(["feature", "rule", "roles", "flow"]);
    expect(DELIVERABLE_ENTITY_KINDS.data).toEqual(["table", "relations", "fixture"]);
    expect(DELIVERABLE_ENTITY_KINDS.architecture).toEqual(["component", "archflow", "adr"]);
    expect(DELIVERABLE_ENTITY_KINDS.technical).toEqual([
      "stack",
      "endpoint",
      "nfr",
      "environments",
    ]);
    expect(DELIVERABLE_ENTITY_KINDS.security).toEqual([
      "threat",
      "sensitive",
      "rights",
      "asvs",
      "security_summary",
    ]);
    for (const key of ["design", "quality"] as const) {
      expect(DELIVERABLE_ENTITY_KINDS[key]).toEqual([]);
    }
  });

  it("covers exactly the seven keys of the B1 graph", () => {
    expect(Object.keys(DELIVERABLE_ENTITY_KINDS)).toEqual(
      Object.keys(DELIVERABLE_DEPENDENCIES) as DeliverableKey[],
    );
  });
});

describe("status of a deliverable from its sign-offs (B325)", () => {
  const status = deliverableStatusOf;

  it('"À faire" without an entity, whatever the sign-offs', () => {
    expect(status({ hasEntity: false, targets: [], whole: "to_validate" })).toBe("todo");
  });

  it('"À valider" as soon as there is an entity and nothing signed off', () => {
    expect(
      status({ hasEntity: true, targets: ["to_validate", "to_validate"], whole: "to_validate" }),
    ).toBe("pending");
  });

  it('"Validé" when all targets are signed off', () => {
    expect(
      status({ hasEntity: true, targets: ["validated", "validated"], whole: "to_validate" }),
    ).toBe("validated");
  });

  it('"Validé" through the whole deliverable even without an item target', () => {
    expect(status({ hasEntity: true, targets: [], whole: "validated" })).toBe("validated");
  });

  it('one target signed off out of two: "À valider"', () => {
    expect(
      status({ hasEntity: true, targets: ["validated", "to_validate"], whole: "to_validate" }),
    ).toBe("pending");
  });

  it('a change request: "À revoir", even if other targets are signed off', () => {
    expect(
      status({ hasEntity: true, targets: ["validated", "to_revise"], whole: "to_validate" }),
    ).toBe("revise");
    expect(status({ hasEntity: true, targets: [], whole: "to_revise" })).toBe("revise");
  });
});
