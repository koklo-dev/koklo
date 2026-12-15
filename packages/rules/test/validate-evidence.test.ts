import { describe, expect, it } from "vitest";
import {
  EVIDENCE_ERROR_CODES,
  type EvidenceReport,
  type Resolution,
  VERDICT_REASONS,
  VERDICTS,
  validateEvidence,
} from "../src/index.ts";
import { layer, newRule, override, resolveOk } from "./compose-fixtures.ts";

/** Reference resolution (developer, node profile): global.secrets (locked blocking gate),
 *  global.scope (blocking evidence), node.tests (blocking evidence, qa-reviewer too), node.esm (advisory instruction). */
const resolution = (): Resolution =>
  resolveOk({
    layers: [
      layer("project", {
        add: [
          newRule("web.snapshot", {
            severity: "advisory",
            enforcement: { kind: "evidence", evidence: "Capture" },
          }),
          newRule("api.gate-lint", {
            severity: "advisory",
            enforcement: { kind: "gate", adapter: "biome" },
          }),
        ],
      }),
    ],
  });
const ok = (artifact: unknown, res: Resolution = resolution()): EvidenceReport => {
  const result = validateEvidence(res, artifact);
  if (!result.ok) throw new Error(`refusé : ${result.error.code}`);
  return result.value;
};
const verdictOf = (report: EvidenceReport, id: string) =>
  report.verdicts.find((v) => v.ruleId === id);
const proof = (ruleId: string, ...references: string[]) => ({ ruleId, references });
const pass = (ruleId: string) => ({ ruleId, status: "pass" });

describe("constantes", () => {
  it("three verdicts, reasons and error code frozen", () => {
    expect(VERDICTS).toEqual(["PASS", "FAIL", "UNVERIFIED"]);
    expect(VERDICT_REASONS).toEqual([
      "gate-passed",
      "gate-failed",
      "gate-not-run",
      "evidence-provided",
      "evidence-missing",
      "evidence-incomplete",
    ]);
    expect(EVIDENCE_ERROR_CODES).toEqual(["evidence.invalid-shape"]);
  });
});

describe("blocking rule without evidence = UNVERIFIED, never PASS", () => {
  it("empty artefact: all blocking rules are UNVERIFIED", () => {
    const report = ok({});
    for (const id of ["global.secrets", "global.scope", "node.tests"]) {
      expect(verdictOf(report, id), id).toMatchObject({
        verdict: "UNVERIFIED",
        severity: "blocking",
      });
    }
    expect(report.overall).toBe("UNVERIFIED");
    expect(report.canPass).toBe(false);
  });

  it("reasons: gate-not-run for a gate, evidence-missing for an evidence", () => {
    const report = ok({});
    expect(verdictOf(report, "global.secrets")).toMatchObject({
      kind: "gate",
      reason: "gate-not-run",
    });
    expect(verdictOf(report, "global.scope")).toMatchObject({
      kind: "evidence",
      reason: "evidence-missing",
    });
  });

  it("a locked rule without evidence does not pass either", () => {
    expect(verdictOf(ok({}), "global.secrets")?.verdict).toBe("UNVERIFIED");
  });

  it("the id of a gate alone in the evidence does not count as running the gate", () => {
    const report = ok({ evidence: [proof("global.secrets", "log")] });
    expect(verdictOf(report, "global.secrets")).toMatchObject({
      verdict: "UNVERIFIED",
      reason: "gate-not-run",
    });
  });

  it("a gate result does not count as evidence for an `evidence` rule", () => {
    const report = ok({ gates: [pass("global.scope")] });
    expect(verdictOf(report, "global.scope")?.verdict).toBe("UNVERIFIED");
  });
});

describe("PASS and FAIL", () => {
  const full = {
    evidence: [proof("global.scope", "diff.txt"), proof("node.tests", "report.html", "ci/42")],
    gates: [pass("global.secrets")],
  };

  it("all blocking rules proven: global PASS", () => {
    const report = ok(full);
    expect(report.overall).toBe("PASS");
    expect(report.canPass).toBe(true);
    expect(verdictOf(report, "global.scope")).toMatchObject({
      verdict: "PASS",
      reason: "evidence-provided",
    });
    expect(verdictOf(report, "global.secrets")).toMatchObject({
      verdict: "PASS",
      reason: "gate-passed",
    });
  });

  it("a failing gate: global FAIL, even if the rest is proven", () => {
    const report = ok({ ...full, gates: [{ ruleId: "global.secrets", status: "fail" }] });
    expect(verdictOf(report, "global.secrets")).toMatchObject({
      verdict: "FAIL",
      reason: "gate-failed",
    });
    expect(report.overall).toBe("FAIL");
    expect(report.canPass).toBe(false);
  });

  it("FAIL wins over UNVERIFIED", () => {
    const report = ok({ gates: [{ ruleId: "global.secrets", status: "fail" }] });
    expect(report.overall).toBe("FAIL");
  });

  it("gate both pass and fail: the worst wins", () => {
    const report = ok({
      ...full,
      gates: [pass("global.secrets"), { ruleId: "global.secrets", status: "fail" }],
    });
    expect(verdictOf(report, "global.secrets")?.verdict).toBe("FAIL");
  });

  it("duplicate evidence: still PASS", () => {
    const report = ok({
      ...full,
      evidence: [...full.evidence, proof("global.scope", "autre.txt")],
    });
    expect(verdictOf(report, "global.scope")?.verdict).toBe("PASS");
  });

  it("a resolution without any gate rule or evidence: empty PASS", () => {
    const empty: Resolution = { ...resolution(), rules: [] };
    const report = ok({}, empty);
    expect(report).toEqual({ verdicts: [], unknownRuleIds: [], overall: "PASS", canPass: true });
  });
});

describe("incomplete evidence", () => {
  it.each([
    ["références vides", proof("global.scope")],
    ["références blanches", proof("global.scope", "   ", "")],
  ])("%s : UNVERIFIED evidence-incomplete", (_n, item) => {
    const report = ok({ evidence: [item], gates: [pass("global.secrets")] });
    expect(verdictOf(report, "global.scope")).toMatchObject({
      verdict: "UNVERIFIED",
      reason: "evidence-incomplete",
    });
    expect(report.canPass).toBe(false);
  });

  it("one complete evidence among incomplete ones is enough", () => {
    const report = ok({ evidence: [proof("global.scope"), proof("global.scope", "diff.txt")] });
    expect(verdictOf(report, "global.scope")?.verdict).toBe("PASS");
  });
});

describe("advisory rules", () => {
  it("advisory evidence/gate without evidence: UNVERIFIED, overall PASS, canPass true", () => {
    const res = resolution();
    const advisory = res.rules.filter(
      (r) => r.severity === "advisory" && r.enforcement.kind !== "instruction",
    );
    expect(advisory.length).toBeGreaterThan(0);
    const report = ok(
      {
        evidence: [proof("global.scope", "a"), proof("node.tests", "b")],
        gates: [pass("global.secrets")],
      },
      res,
    );
    for (const rule of advisory) {
      expect(verdictOf(report, rule.id), rule.id).toMatchObject({
        severity: "advisory",
        verdict: "UNVERIFIED",
      });
    }
    expect(report.overall).toBe("PASS");
    expect(report.canPass).toBe(true);
  });

  it("failing advisory: FAIL listed but overall stays PASS", () => {
    const report = ok({
      evidence: [proof("global.scope", "a"), proof("node.tests", "b")],
      gates: [pass("global.secrets"), { ruleId: "api.gate-lint", status: "fail" }],
    });
    expect(verdictOf(report, "api.gate-lint")).toMatchObject({
      verdict: "FAIL",
      severity: "advisory",
    });
    expect(report.canPass).toBe(true);
  });

  it("`instruction` rules have no verdict", () => {
    expect(verdictOf(ok({}), "node.esm")).toBeUndefined();
  });
});

describe("evidence for an unknown rule", () => {
  it("listed in unknownRuleIds (sorted, unique) without changing the verdicts", () => {
    const base = ok({});
    const report = ok({
      evidence: [proof("zzz.unknown", "a"), proof("aaa.ghost", "b"), proof("zzz.unknown", "c")],
      gates: [pass("mmm.phantom")],
    });
    expect(report.unknownRuleIds).toEqual(["aaa.ghost", "mmm.phantom", "zzz.unknown"]);
    expect(report.verdicts).toEqual(base.verdicts);
    expect(report.overall).toBe(base.overall);
  });

  it("evidence for an instruction rule or one outside the role is reported too", () => {
    expect(ok({ evidence: [proof("node.esm", "a")] }).unknownRuleIds).toEqual(["node.esm"]);
  });

  it("a rule disabled by an override becomes unknown", () => {
    const res = resolveOk({
      layers: [layer("project", { override: [override("global.scope", { disabled: true })] })],
    });
    const report = ok({ evidence: [proof("global.scope", "a")] }, res);
    expect(verdictOf(report, "global.scope")).toBeUndefined();
    expect(report.unknownRuleIds).toEqual(["global.scope"]);
  });
});
