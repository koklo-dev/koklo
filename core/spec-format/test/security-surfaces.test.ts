import { describe, expect, it } from "vitest";
import { exposedSurfaces, surfacesToComplete, unansweredRequirements } from "../src/index.ts";

/** TK-117 batch B (B806): what the Security agent has to handle, shared by the API and the worker. */
describe("surfaces and requirements to handle", () => {
  it("surfaces served by the operations, otherwise all features, plus the API", () => {
    const operations = [{ sert: ["F-009", "F-004"] }, { sert: ["F-004"] }, {}];
    expect(exposedSurfaces(operations, ["F-001"])).toEqual(["F-004", "F-009", "api"]);
    expect(exposedSurfaces([], ["F-002", "F-001"])).toEqual(["F-001", "F-002", "api"]);
  });

  it("to complete: without a threat, or with a threat without a mitigation", () => {
    const threats = [
      { surfaces: ["F-001" as const], parades: ["x"] },
      { surfaces: ["F-002" as const, "api" as const], parades: [] },
    ];
    const exposed = ["F-001", "F-002", "F-003", "api"];
    expect(surfacesToComplete(exposed, threats)).toEqual(["F-002", "F-003", "api"]);
  });

  it("requirements without an answer up to the effective level", () => {
    const requirement = (id: string, niveau: 1 | 2, reponse?: string) => ({
      id,
      chapitre: "api" as const,
      titre: id,
      niveau,
      ...(reponse === undefined ? {} : { reponse }),
    });
    const exigences = [requirement("a", 1), requirement("b", 2), requirement("c", 1, "oui")];
    const ids = (categorie: "technique" | "contact") =>
      unansweredRequirements({ exigences }, [{ categorie }]).map((entry) => entry.id);
    expect(ids("technique")).toEqual(["a"]);
    expect(ids("contact")).toEqual(["a", "b"]);
  });
});
