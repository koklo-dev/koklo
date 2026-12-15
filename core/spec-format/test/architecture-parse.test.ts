import { describe, expect, it } from "vitest";
import { checkSpec, kindOf, parseSpecFiles } from "../src/index.ts";
import { ADR_MD, archFiles, componentYaml, FLOW_YAML } from "./architecture-helpers.ts";
import { codes } from "./helpers.ts";

/** TK-111 batch A: `kindOf`, parsing and indexing of the three new kinds (case 1). */
describe("kindOf architecture", () => {
  it("recognizes component, archflow and adr; the rest of the folder is ignored", () => {
    expect(kindOf("architecture/components/api.yaml")).toBe("component");
    expect(kindOf("architecture/components/C-api.yaml")).toBe("component");
    expect(kindOf("architecture/flows/P-inscription.yaml")).toBe("archflow");
    expect(kindOf("architecture/adr/ADR-001-base.md")).toBe("adr");
    expect(kindOf("design/flows/P-inscription.yaml")).toBe("flow");
    for (const ignored of [
      "architecture/schema.mmd",
      "architecture/flows/P-inscription.mmd",
      "architecture/components/.gitkeep",
      "architecture/adr/.gitkeep",
      "architecture/overview/01-contexte.md",
      "architecture/flows/autre.yaml",
      "architecture/adr/note.md",
    ]) {
      expect(kindOf(ignored), ignored).toBeUndefined();
    }
  });
});

describe("parseSpecFiles : architecture", () => {
  const files = archFiles({
    "architecture/components/api.yaml": componentYaml("C-api", "possede: [T-user]\n"),
    "architecture/components/db.yaml": componentYaml("C-db"),
    "architecture/flows/P-inscription.yaml": FLOW_YAML,
    "architecture/adr/ADR-001-base.md": ADR_MD,
  });

  it("stores components, technical flows and decisions in the snapshot", () => {
    const { spec, issues } = parseSpecFiles(files);
    expect(issues).toEqual([]);
    expect(spec.components.map((c) => c.value.id)).toEqual(["C-api", "C-db"]);
    expect(spec.archFlows.map((f) => f.value.id)).toEqual(["P-inscription"]);
    expect(spec.adrs.map((a) => a.value.id)).toEqual(["ADR-001"]);
    expect(spec.flows).toEqual([]);
  });

  it("the slug alone is enough as a file name: C-api ↔ api.yaml", () => {
    const { issues } = parseSpecFiles(
      archFiles({ "architecture/components/api.yaml": componentYaml("C-api") }),
    );
    expect(issues).toEqual([]);
  });

  it("identifier different from the file name: STRUCT_ID_MISMATCH, entity excluded", () => {
    const { spec, issues } = parseSpecFiles(
      archFiles({ "architecture/components/web.yaml": componentYaml("C-api") }),
    );
    expect(codes(issues)).toEqual(["STRUCT_ID_MISMATCH"]);
    expect(spec.components).toEqual([]);
  });

  it("duplicate identifier (C-api.yaml and api.yaml): STRUCT_DUPLICATE_ID", () => {
    const { spec, issues } = parseSpecFiles(
      archFiles({
        "architecture/components/api.yaml": componentYaml("C-api"),
        "architecture/components/C-api.yaml": componentYaml("C-api"),
      }),
    );
    expect(codes(issues)).toEqual(["STRUCT_DUPLICATE_ID"]);
    expect(spec.components).toHaveLength(1);
  });

  it("schema violated: type outside the list reported with a pointer, component excluded", () => {
    const { spec, issues } = parseSpecFiles(
      archFiles({
        "architecture/components/api.yaml": componentYaml("C-api").replace("service", "lambda"),
      }),
    );
    expect(codes(issues)).toEqual(["STRUCT_SCHEMA_VIOLATION"]);
    expect(issues[0]?.pointer).toBe("/type");
    expect(spec.components).toEqual([]);
  });

  it("a technical flow and a journey with the same P-id coexist without a duplicate", () => {
    const withBoth = archFiles({
      "design/flows/P-inscription.yaml":
        "id: P-inscription\ntitre: Inscription\nacteur: Visiteur\ndepart: { libelle: Ouvre }\n",
      "architecture/components/api.yaml": componentYaml("C-api"),
      "architecture/components/db.yaml": componentYaml("C-db"),
      "architecture/flows/P-inscription.yaml": FLOW_YAML,
    });
    expect(parseSpecFiles(withBoth).issues).toEqual([]);
  });

  it("tolerant files: _zones.yaml, actors.yaml and .mmd produce no issue", () => {
    const tolerated = archFiles({
      "architecture/_zones.yaml": "zones: [{ nom: Noyau }]\n",
      "architecture/actors.yaml": "acteurs: []\n",
      "architecture/schema.mmd": "flowchart LR\n",
    });
    expect(checkSpec(tolerated).issues.filter((i) => i.rule === "structure")).toEqual([]);
  });
});
