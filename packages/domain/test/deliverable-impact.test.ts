import { describe, expect, it } from "vitest";
import {
  DELIVERABLE_DEPENDENCIES,
  DELIVERABLE_SOURCES,
  type DeliverableKey,
  deliverablesAvailabilityOf,
  ideaPagesDiff,
  staleLivrables,
} from "../src/index.ts";

/**
 * TK-100 batch C (B1, B328): graph of the deliverables' sources, upstream impact of a change (transitive, in graph
 * order), diff of two idea versions. Pure rules.
 */
describe("graph of the sources", () => {
  it("the Features deliverable reads the idea; each other deliverable reads its B1 upstream", () => {
    expect(DELIVERABLE_SOURCES.functional).toEqual(["idea"]);
    for (const [key, upstream] of Object.entries(DELIVERABLE_DEPENDENCIES)) {
      if (key !== "functional") {
        expect(DELIVERABLE_SOURCES[key as DeliverableKey], key).toEqual(upstream);
      }
    }
  });
});

describe("staleLivrables", () => {
  it("a change of the idea touches the seven deliverables, in graph order", () => {
    expect(staleLivrables(["idea"])).toEqual([
      "functional",
      "data",
      "architecture",
      "technical",
      "security",
      "design",
      "quality",
    ]);
  });

  it("transitivity: Data touches Architecture, Technical, Security and Quality, not Data", () => {
    expect(staleLivrables(["data"])).toEqual(["architecture", "technical", "security", "quality"]);
  });

  it("Design only touches Quality; Quality touches nothing; nothing touches nothing", () => {
    expect(staleLivrables(["design"])).toEqual(["quality"]);
    expect(staleLivrables(["quality"])).toEqual([]);
    expect(staleLivrables([])).toEqual([]);
  });

  it("several sources: union without duplicates", () => {
    expect(staleLivrables(["design", "security"])).toEqual(["quality"]);
  });
});

describe("the override does not hide a deliverable to review", () => {
  it('a forced deliverable to review stays "revise", open and marked forced', () => {
    const todo = Object.fromEntries(
      Object.keys(DELIVERABLE_DEPENDENCIES).map((key) => [key, "todo"]),
    ) as Record<DeliverableKey, "todo" | "revise">;
    const out = deliverablesAvailabilityOf({
      ideaFrozen: true,
      functionalHasEntity: true,
      statuses: { ...todo, architecture: "revise" },
      forced: ["architecture"],
    }).find((entry) => entry.key === "architecture");
    expect(out).toMatchObject({ status: "revise", forced: true, available: true });
  });
});

describe("ideaPagesDiff", () => {
  it("pages added, changed and removed between two versions", () => {
    const diff = ideaPagesDiff(
      { vision: 1, personas: 1, old: 3 },
      { vision: 2, personas: 1, new: 1 },
    );
    expect(diff).toEqual({
      added: ["new"],
      modified: ["vision"],
      removed: ["old"],
      changedPages: 3,
    });
  });

  it("two identical versions: no change", () => {
    expect(ideaPagesDiff({ a: 1 }, { a: 1 })).toEqual({
      added: [],
      modified: [],
      removed: [],
      changedPages: 0,
    });
  });

  it("lists sorted by page identifier, independent of the order of keys", () => {
    const diff = ideaPagesDiff({}, { b: 1, a: 1 });
    expect(diff.added).toEqual(["a", "b"]);
  });
});
