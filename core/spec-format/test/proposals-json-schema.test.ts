import { describe, expect, it } from "vitest";
import { z } from "zod";
import { featureProposalSchema, jsonSchemaOf } from "../src/index.ts";

/** TK-99a batch B: the JSON schema asked of the provider lives here (the API and the worker share it). */
const keysOf = (node: unknown): string[] =>
  typeof node !== "object" || node === null
    ? []
    : Object.entries(node).flatMap(([key, value]) => [key, ...keysOf(value)]);

describe("jsonSchemaOf", () => {
  it("keeps the structure and removes the constraint keywords the provider does not handle", () => {
    const json = jsonSchemaOf(featureProposalSchema);
    const keys = keysOf(json);
    for (const unsupported of ["$schema", "minLength", "maxLength", "minItems", "maxItems"]) {
      expect(keys).not.toContain(unsupported);
    }
    expect(json).toMatchObject({ type: "object", additionalProperties: false });
    expect(Object.keys((json as { properties: object }).properties)).toEqual([
      "title",
      "priority",
      "description",
      "criteria",
    ]);
  });

  it("leaves the bounds to Zod: the structure alone is not enough to validate", () => {
    const schema = z.object({ text: z.string().max(3) }).strict();
    expect(jsonSchemaOf(schema)).toMatchObject({ properties: { text: { type: "string" } } });
    expect(schema.safeParse({ text: "trop long" }).success).toBe(false);
  });
});
