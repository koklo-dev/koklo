import { describe, expect, it } from "vitest";
import { type Resolution, validateEvidence } from "../src/index.ts";
import { resolveOk } from "./compose-fixtures.ts";
import { activated, resolveStrict } from "./koklo-strict-fixtures.ts";

const SECRET = "SECRET-PROOF-TEXT-9f3a";
const base = (): Resolution => resolveOk();
const run = (artifact: unknown, res: Resolution = base()) => validateEvidence(res, artifact);

describe("sorted, serializable, deterministic output", () => {
  const artifact = {
    evidence: [
      { ruleId: "node.tests", references: ["r"] },
      { ruleId: "global.scope", references: ["d"] },
      { ruleId: "z.unknown", references: ["x"] },
      { ruleId: "a.unknown", references: ["y"] },
    ],
    gates: [{ ruleId: "global.secrets", status: "pass" }],
  };

  it("verdicts sorted by ruleId, unknown ones sorted", () => {
    const result = run(artifact);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const ids = result.value.verdicts.map((v) => v.ruleId);
    expect(ids).toEqual([...ids].sort());
    expect(result.value.unknownRuleIds).toEqual(["a.unknown", "z.unknown"]);
  });

  it("the order of the input evidence has no effect", () => {
    const reversed = {
      evidence: [...artifact.evidence].reverse(),
      gates: [...artifact.gates].reverse(),
    };
    expect(run(reversed)).toEqual(run(artifact));
  });

  it("the report is identical after a JSON round trip", () => {
    const result = run(artifact);
    expect(JSON.parse(JSON.stringify(result))).toEqual(result);
  });

  it("alters neither the resolution nor the artefact", () => {
    const res = base();
    const before = JSON.stringify(res);
    const input = JSON.parse(JSON.stringify(artifact));
    validateEvidence(res, input);
    expect(JSON.stringify(res)).toBe(before);
    expect(input).toEqual(artifact);
  });

  it("a set of strict (locked) rules is evaluated like the others", () => {
    const res = resolveStrict({ layers: [activated] });
    const result = validateEvidence(res, {
      gates: [{ ruleId: "strict.fn-lines", status: "fail" }],
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.verdicts.find((v) => v.ruleId === "strict.fn-lines")?.verdict).toBe("FAIL");
    expect(result.value.verdicts.find((v) => v.ruleId === "strict.adr-per-decision")?.verdict).toBe(
      "UNVERIFIED",
    );
    expect(result.value.overall).toBe("FAIL");
  });
});

describe("invalid artefact: typed error that repeats no evidence text", () => {
  const invalid: readonly [string, unknown][] = [
    ["null", null],
    ["tableau", []],
    ["texte", "evidence"],
    ["evidence non tableau", { evidence: SECRET }],
    ["item sans ruleId", { evidence: [{ references: [SECRET] }] }],
    ["références non texte", { evidence: [{ ruleId: "global.scope", references: [SECRET, 42] }] }],
    ["references non tableau", { evidence: [{ ruleId: "global.scope", references: SECRET }] }],
    ["statut inconnu", { gates: [{ ruleId: "global.secrets", status: SECRET }] }],
    ["clé inconnue", { evidence: [], [SECRET]: true }],
    ["clé inconnue dans un item", { evidence: [{ ruleId: "a.b", references: [], [SECRET]: 1 }] }],
    ["ruleId vide", { evidence: [{ ruleId: "", references: [SECRET] }] }],
  ];

  it.each(invalid)("%s : ok=false, code evidence.invalid-shape", (_n, artifact) => {
    const result = run(artifact);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe("evidence.invalid-shape");
      expect(result.error.message.length).toBeGreaterThan(0);
    }
  });

  it.each(invalid)("%s: neither message nor path contain the evidence text", (_n, artifact) => {
    const result = run(artifact);
    expect(JSON.stringify(result)).not.toContain(SECRET);
  });

  it("the error's path locates the faulty field", () => {
    const result = run({ evidence: [{ ruleId: "global.scope", references: [1] }] });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.path).toBe("evidence.0.references.0");
  });

  it("never throws, even on hostile inputs", () => {
    const cyclic: Record<string, unknown> = {};
    cyclic.self = cyclic;
    for (const artifact of [cyclic, Symbol("x"), () => 1, 10n, Number.NaN, undefined]) {
      expect(() => run(artifact)).not.toThrow();
      expect(run(artifact).ok).toBe(false);
    }
  });

  it("a valid artefact copies no reference into the report", () => {
    const result = run({
      evidence: [{ ruleId: "global.scope", references: [SECRET] }],
    });
    expect(result.ok).toBe(true);
    expect(JSON.stringify(result)).not.toContain(SECRET);
  });

  it("an empty or partial artefact is valid", () => {
    for (const artifact of [{}, { evidence: [] }, { gates: [] }])
      expect(run(artifact).ok).toBe(true);
  });
});
