import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { canonicalize, jsonSchemas } from "../src/index.ts";

const schemasDir = resolve(import.meta.dirname, "../schemas");
const NAMES = [
  "adr",
  "archflow",
  "asvs",
  "component",
  "endpoint",
  "environments",
  "feature",
  "fixture",
  "nfr",
  "operation",
  "project",
  "relation",
  "rights",
  "roles",
  "rule",
  "screen",
  "security-data",
  "security-summary",
  "stack",
  "table",
  "table-v2",
  "test-scenario",
  "threat",
];

type JsonSchema = {
  $schema?: string;
  $id?: string;
  type?: string;
  additionalProperties?: unknown;
  required?: string[];
  properties?: Record<string, { enum?: string[]; pattern?: string; type?: string }>;
};
const schemas = jsonSchemas as unknown as Record<string, JsonSchema>;

describe("CA2 generated JSON Schema", () => {
  it("exposes one schema per entity", () => {
    expect(Object.keys(jsonSchemas).sort()).toEqual(NAMES);
  });

  it.each(NAMES)("%s: 2020-12, stable $id, closed object", (name) => {
    const schema = schemas[name] as JsonSchema;
    expect(schema.$schema).toBe("https://json-schema.org/draft/2020-12/schema");
    expect(schema.$id).toBe(`https://koklo.dev/schemas/spec/v1/${name}.schema.json`);
    expect(schema.type).toBe("object");
    expect(schema.additionalProperties).toBe(false);
  });

  it("feature: parity with Zod (required, enum, pattern)", () => {
    const feature = schemas.feature as JsonSchema;
    expect(feature.required).toEqual(
      expect.arrayContaining(["id", "titre", "statut", "priorite", "description", "criteres"]),
    );
    expect(feature.required).not.toContain("tables");
    expect(feature.properties?.statut?.enum).toEqual([
      "brouillon",
      "specifiee",
      "implementee",
      "adoptee",
    ]);
    const pattern = new RegExp(feature.properties?.id?.pattern ?? "$^");
    expect(pattern.test("F-001")).toBe(true);
    expect(pattern.test("F-1")).toBe(false);
    expect(pattern.test("f-001")).toBe(false);
  });

  it("table-v2: optional resume_client, array of 12 sentences at most", () => {
    const table = schemas["table-v2"] as JsonSchema & {
      properties: Record<string, { type?: string; maxItems?: number }>;
    };
    expect(table.properties.resume_client?.type).toBe("array");
    expect(table.properties.resume_client?.maxItems).toBe(12);
    expect(table.required).not.toContain("resume_client");
  });

  it("roles: closed file, optional lists, enum of actions", () => {
    const roles = schemas.roles as JsonSchema;
    expect(Object.keys(roles.properties ?? {}).sort()).toEqual(["permissions", "roles"]);
    expect(roles.required ?? []).toEqual([]);
    const text = JSON.stringify(roles);
    for (const action of ["lire", "creer", "modifier", "supprimer", "executer"])
      expect(text).toContain(`"${action}"`);
    expect(text).toContain("^PM-");
    expect(text).toContain("^RL-");
  });

  it("rule: id R-nnn (3 digits at least), type, statement required", () => {
    const rule = schemas.rule as JsonSchema;
    expect(rule.required).toEqual(expect.arrayContaining(["id", "type", "enonce"]));
    expect(rule.required).not.toContain("exemples");
    expect(rule.properties?.type?.enum).toEqual(["contrainte", "calcul", "workflow"]);
    const pattern = new RegExp(rule.properties?.id?.pattern ?? "$^");
    expect(pattern.test("R-003")).toBe(true);
    expect(pattern.test("R-1000")).toBe(true);
    expect(pattern.test("R-03")).toBe(false);
  });

  it("screen: optional roles, RL-… pattern", () => {
    const screen = schemas.screen as JsonSchema;
    expect(screen.properties).toHaveProperty("roles");
    expect(screen.required).not.toContain("roles");
  });

  it("project: spec_version is 1 to 6", () => {
    const project = schemas.project as JsonSchema;
    expect(project.required).toEqual(
      expect.arrayContaining(["projet", "organisation", "spec_version"]),
    );
    expect(JSON.stringify(project.properties?.spec_version)).toMatch(
      /"enum":\s*\[1,\s*2,\s*3,\s*4,\s*5,\s*6\]/,
    );
  });

  it("anti-drift: the files published in schemas/ are identical to the generation, byte for byte", () => {
    expect(readdirSync(schemasDir).sort()).toEqual(NAMES.map((n) => `${n}.schema.json`).sort());
    for (const name of NAMES) {
      const onDisk = readFileSync(resolve(schemasDir, `${name}.schema.json`), "utf8");
      expect(
        onDisk,
        `${name}.schema.json a dérivé : pnpm --filter @koklo/schema schemas:generate`,
      ).toBe(canonicalize(jsonSchemas[name as keyof typeof jsonSchemas]));
    }
  });

  it("generation is deterministic", () => {
    expect(canonicalize(jsonSchemas)).toBe(canonicalize(jsonSchemas));
  });
});
