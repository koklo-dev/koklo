import { describe, expect, it } from "vitest";
import { checkSpec } from "../src/index.ts";
import {
  ASVS_PATH,
  ASVS_YAML,
  DATA_PATH,
  DATA_YAML,
  RIGHTS_PATH,
  RIGHTS_YAML,
  securityFiles,
  THREAT_PATH,
  THREAT_YAML,
} from "./security-helpers.ts";

/** TK-117 batch A (case 1): Security references, `SEC_UNKNOWN_*` errors and warnings. */
const securityIssues = (changes: Record<string, string | null> = {}) =>
  checkSpec(securityFiles(changes)).issues.filter((i) => i.code.startsWith("SEC_"));
const found = (changes: Record<string, string | null>) =>
  securityIssues(changes)
    .map((i) => [i.code, i.pointer, i.severity, i.rule])
    .sort();

describe("Security references", () => {
  it("a consistent deliverable: no error, no SEC_ warning", () => {
    const report = checkSpec(securityFiles());
    expect(report.issues.filter((i) => i.severity === "error")).toEqual([]);
    expect(securityIssues()).toEqual([]);
  });

  it("threat: unknown feature and role as errors, other links as warnings", () => {
    const content = THREAT_YAML.replace("[F-001, api]", "[F-999, api]").replace(
      /^liens: .*$/m,
      "liens: [absent.operation, T-zzz, user.disparu, RL-zzz, NFR-999, R-999]",
    );
    expect(found({ [THREAT_PATH]: content })).toEqual([
      ["SEC_UNKNOWN_FEATURE", "/surfaces/0", "error", 4],
      ["SEC_UNKNOWN_FIELD", "/liens/2", "warning", 7],
      ["SEC_UNKNOWN_LINK", "/liens/0", "warning", 7],
      ["SEC_UNKNOWN_LINK", "/liens/1", "warning", 7],
      ["SEC_UNKNOWN_LINK", "/liens/4", "warning", 7],
      ["SEC_UNKNOWN_LINK", "/liens/5", "warning", 7],
      ["SEC_UNKNOWN_ROLE", "/liens/3", "error", 4],
    ]);
  });

  it("data: a field gone from the model is only a warning", () => {
    const content = DATA_YAML.replace("[user.email]", "[user.disparu]");
    expect(found({ [DATA_PATH]: content })).toEqual([
      ["SEC_UNKNOWN_FIELD", "/donnees/0/champs/0", "warning", 7],
    ]);
  });

  it("restrictions: unknown role as an error, unknown permission as a warning", () => {
    const content = RIGHTS_YAML.replace(
      "{ role: RL-admin, permission: PM-compte.supprimer,",
      "{ role: RL-zzz, permission: PM-compte.zzz,",
    );
    expect(found({ [RIGHTS_PATH]: content })).toEqual([
      ["SEC_UNKNOWN_LINK", "/restrictions/0/permission", "warning", 7],
      ["SEC_UNKNOWN_ROLE", "/restrictions/0/role", "error", 4],
    ]);
  });

  it("ASVS: unknown feature as an error, unknown threat as a warning", () => {
    const content = ASVS_YAML.replace("[F-001, SEC-T01]", "[F-999, SEC-T99]");
    expect(found({ [ASVS_PATH]: content })).toEqual([
      ["SEC_UNKNOWN_FEATURE", "/exigences/0/liens/0", "error", 4],
      ["SEC_UNKNOWN_LINK", "/exigences/0/liens/1", "warning", 7],
    ]);
  });

  it("the message names the unknown reference", () => {
    const content = THREAT_YAML.replace("[F-001, api]", "[F-999]");
    expect(securityIssues({ [THREAT_PATH]: content })[0]).toMatchObject({
      entityId: "SEC-T01",
      path: THREAT_PATH,
      message: "La fonctionnalité F-999 n'existe pas.",
    });
  });
});
