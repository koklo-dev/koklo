import { describe, expect, it } from "vitest";
import {
  blockerReasonOf,
  expandDataFields,
  modelFields,
  parseSpecFiles,
  securityBlockers,
  threatStateOf,
} from "../src/index.ts";
import { validFiles } from "./helpers.ts";
import {
  DATA_PATH,
  DATA_YAML,
  securityFiles,
  THREAT_PATH,
  THREAT_YAML,
} from "./security-helpers.ts";

/** TK-117 batch A (case 3, B795): state of a threat, unclassified fields, blockers of the sign-off. */
const blockersOf = (changes: Record<string, string | null> = {}) => {
  const { spec } = parseSpecFiles(securityFiles(changes));
  return securityBlockers({
    threats: spec.threats.map((t) => t.value),
    data: spec.securityData[0]?.value,
    tables: spec.tables.map((t) => t.value),
  });
};
const NO_COUNTER = THREAT_YAML.replace("parades:\n  - Lien à usage unique.\n", "");

describe("menaces", () => {
  it("without a mitigation: to be handled; with one: handled", () => {
    expect(threatStateOf({ parades: [] })).toBe("todo");
    expect(threatStateOf({ parades: ["x"] })).toBe("ok");
  });

  it("high without a mitigation blocks; medium without a mitigation does not block", () => {
    expect(blockersOf({ [THREAT_PATH]: NO_COUNTER }).openHighThreats).toEqual(["SEC-T01"]);
    const medium = NO_COUNTER.replace("gravite: elevee", "gravite: moyenne");
    expect(blockersOf({ [THREAT_PATH]: medium }).openHighThreats).toEqual([]);
  });
});

describe("data", () => {
  it("a complete deliverable does not block", () => {
    const blockers = blockersOf();
    expect(blockers).toEqual({ openHighThreats: [], unclassified: [], undecided: [] });
    expect(blockerReasonOf(blockers)).toBeUndefined();
  });

  it("a new field in a table is not covered", () => {
    const content = DATA_YAML.replace("session.id, session.user_id", "session.id");
    expect(blockersOf({ [DATA_PATH]: content }).unclassified).toEqual(["session.user_id"]);
  });

  it("without a data file, every field is to be classified", () => {
    expect(blockersOf({ [DATA_PATH]: null }).unclassified).toHaveLength(5);
  });

  it("personal, contact or sensitive without retention: to be decided; suggestion not counted", () => {
    for (const category of ["personnelle", "contact", "sensible"]) {
      const content = DATA_YAML.replace("categorie: contact", `categorie: ${category}`).replace(
        "    conservation: 3 ans après la dernière connexion\n",
        "    conservation_proposee: 3 ans\n",
      );
      expect(blockersOf({ [DATA_PATH]: content }).undecided, category).toEqual(["user.email"]);
    }
  });

  it("secret and technical: the category is enough", () => {
    expect(blockersOf().undecided).toEqual([]);
  });

  it("model: fields of v1 and v2 tables", () => {
    const { spec } = parseSpecFiles(validFiles());
    const fields = modelFields(spec.tables.map((t) => t.value));
    expect(fields.length).toBeGreaterThan(0);
    expect(fields.every((field) => /^[a-z0-9-]+\.[a-z_][a-z0-9_]*$/.test(field))).toBe(true);
    const tables = [{ id: "T-user", champs: [{ nom: "id" }, { nom: "email" }] }];
    expect(modelFields(tables)).toEqual(["user.id", "user.email"]);
  });

  it("a table entered alone is expanded into its current fields (B795)", () => {
    const tables = [{ id: "T-user", champs: [{ nom: "id" }, { nom: "email" }] }];
    expect(expandDataFields(["user", "user.email", "autre.x", "inconnue"], tables)).toEqual([
      "user.id",
      "user.email",
      "autre.x",
      "inconnue",
    ]);
  });
});

describe("reason for the validation refusal (B804)", () => {
  const none = { openHighThreats: [], unclassified: [], undecided: [] };
  it("the threats first, then the data", () => {
    expect(blockerReasonOf({ ...none, openHighThreats: ["SEC-T08"], unclassified: ["a.b"] })).toBe(
      "threats_open",
    );
    expect(blockerReasonOf({ ...none, unclassified: ["a.b"] })).toBe("data_unclassified");
    expect(blockerReasonOf({ ...none, undecided: ["a.b"] })).toBe("data_unclassified");
  });
});
