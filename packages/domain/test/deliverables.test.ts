import { describe, expect, it } from "vitest";
import {
  DELIVERABLE_DEPENDENCIES,
  type DeliverableKey,
  type DeliverableStatus,
  deliverableAfterOf,
  deliverableConditionOf,
  deliverablesAvailabilityOf,
} from "../src/index.ts";

/**
 * TK-100 batch A (B1, B325 i): availability of the seven deliverables, pure rule. Features from `idea-v1` on (or
 * features already indexed); Data and Design as soon as the Features deliverable contains an entity; Architecture,
 * Technical, Security and Quality when each upstream is "Validé". An override opens without signing anything off.
 */
const KEYS = Object.keys(DELIVERABLE_DEPENDENCIES) as DeliverableKey[];
const ALL_TODO = Object.fromEntries(KEYS.map((key) => [key, "todo"])) as Record<
  DeliverableKey,
  DeliverableStatus
>;
const facts = (over: {
  ideaFrozen?: boolean;
  functionalHasEntity?: boolean;
  validated?: DeliverableKey[];
  forced?: DeliverableKey[];
  statuses?: Partial<Record<DeliverableKey, DeliverableStatus>>;
}) => ({
  ideaFrozen: over.ideaFrozen ?? true,
  functionalHasEntity: over.functionalHasEntity ?? false,
  statuses: {
    ...ALL_TODO,
    ...Object.fromEntries((over.validated ?? []).map((key) => [key, "validated"])),
    ...over.statuses,
  },
  forced: over.forced ?? [],
});
const availableOf = (over: Parameters<typeof facts>[0]) =>
  Object.fromEntries(
    deliverablesAvailabilityOf(facts(over)).map(({ key, available }) => [key, available]),
  );

describe("TK-100 A graphe B1", () => {
  it("seven deliverables in writing order, Security 5th", () => {
    expect(KEYS).toEqual([
      "functional",
      "data",
      "architecture",
      "technical",
      "security",
      "design",
      "quality",
    ]);
  });

  it("upstream of each deliverable (B1, B325 h)", () => {
    expect(DELIVERABLE_DEPENDENCIES).toEqual({
      functional: [],
      data: ["functional"],
      architecture: ["data"],
      technical: ["architecture"],
      security: ["technical"],
      design: ["functional"],
      quality: ["technical", "security", "design"],
    });
  });

  it('the "after" text is taken from the current server; the Features deliverable waits for the idea', () => {
    expect(deliverableAfterOf("data")).toBe("le fonctionnel");
    expect(deliverableAfterOf("architecture")).toBe("les données");
    expect(deliverableAfterOf("technical")).toBe("l'architecture");
    expect(deliverableAfterOf("security")).toBe("le technique");
    expect(deliverableAfterOf("quality")).toBe("le technique, la sécurité et le design");
    expect(deliverableAfterOf("functional")).toBe("la première version de l'idée");
  });
});

describe("TK-100 A availability: truth table", () => {
  it("Features: closed without a frozen idea, open with idea-v1", () => {
    expect(availableOf({ ideaFrozen: false }).functional).toBe(false);
    expect(availableOf({ ideaFrozen: true }).functional).toBe(true);
  });

  it("Features: open for a project that already has features, even without a frozen idea", () => {
    expect(availableOf({ ideaFrozen: false, functionalHasEntity: true }).functional).toBe(true);
  });

  it.each(["data", "design"] as const)(
    "%s: open as soon as the Features deliverable contains an entity, without it being signed off",
    (key) => {
      expect(availableOf({ functionalHasEntity: false })[key]).toBe(false);
      expect(availableOf({ functionalHasEntity: true })[key]).toBe(true);
    },
  );

  it.each([
    ["architecture", ["data"]],
    ["technical", ["architecture"]],
    ["security", ["technical"]],
    ["quality", ["technical", "security", "design"]],
  ] as const)(
    "%s: open when all its upstream is signed off, closed as soon as one upstream is not",
    (key, upstream) => {
      expect(availableOf({ validated: [...upstream] })[key]).toBe(true);
      for (const missing of upstream) {
        const validated = upstream.filter((other) => other !== missing);
        expect(availableOf({ validated: [...validated] })[key], `sans ${missing}`).toBe(false);
      }
      for (const status of ["todo", "pending", "revise"] as const) {
        const statuses = Object.fromEntries(upstream.map((u) => [u, status]));
        expect(availableOf({ statuses })[key], status).toBe(false);
      }
    },
  );

  it("a signed-off Features deliverable without an entity does not open Data (the entity counts, not the status)", () => {
    expect(availableOf({ validated: ["functional"], functionalHasEntity: false }).data).toBe(false);
  });
});

describe("TK-100 A override and condition", () => {
  it("an override opens the deliverable without touching the others or the status", () => {
    const result = deliverablesAvailabilityOf(facts({ ideaFrozen: false, forced: ["technical"] }));
    const byKey = Object.fromEntries(result.map((r) => [r.key, r]));
    expect(byKey.technical).toMatchObject({ available: true, forced: true });
    expect(byKey.security).toMatchObject({ available: false, forced: false });
    expect(byKey.technical?.status).toBe("todo");
  });

  it("forcing an already open deliverable marks it forced without changing its availability", () => {
    const [functional] = deliverablesAvailabilityOf(facts({ forced: ["functional"] }));
    expect(functional).toMatchObject({ key: "functional", available: true, forced: true });
  });

  it('condition: "Disponible après …" while the deliverable is closed, null otherwise', () => {
    expect(deliverableConditionOf("data")).toBe("Disponible après le fonctionnel");
    const result = deliverablesAvailabilityOf(facts({ functionalHasEntity: true }));
    const byKey = Object.fromEntries(result.map((r) => [r.key, r.condition]));
    expect(byKey.data).toBeNull();
    expect(byKey.architecture).toBe("Disponible après les données");
    expect(byKey.quality).toBe("Disponible après le technique, la sécurité et le design");
  });

  it("outputs the seven entries in order, with the given status", () => {
    const result = deliverablesAvailabilityOf(facts({ statuses: { functional: "pending" } }));
    expect(result.map((r) => r.key)).toEqual(KEYS);
    expect(result[0]?.status).toBe("pending");
  });
});
