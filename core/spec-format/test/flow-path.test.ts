import { describe, expect, it } from "vitest";
import { isFlowPath, kindOf } from "../src/index.ts";

/**
 * TK-100 batch B (B325 g): the journeys `design/flows/P-*.json` are raw JSON entities, without a schema. They do not
 * change `kindOf` (the validator still ignores them): `isFlowPath` points the indexer to them.
 */
describe("isFlowPath", () => {
  it("recognizes design/flows/P-*.json and nothing else", () => {
    expect(isFlowPath("design/flows/P-001-inscription.json")).toBe(true);
    expect(isFlowPath("design/flows/P-1.json")).toBe(true);
    expect(isFlowPath("design/flows/_layout.yaml")).toBe(false);
    expect(isFlowPath("design/flows/inscription.json")).toBe(false);
    expect(isFlowPath("design/flows/sous/P-1.json")).toBe(false);
    expect(isFlowPath("design/screens/S-1.json")).toBe(false);
  });

  it("is not a model kind: kindOf ignores them, and so does the validator", () => {
    expect(kindOf("design/flows/P-001.json")).toBeUndefined();
  });
});
