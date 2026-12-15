import { describe, expect, it } from "vitest";
import {
  type Catalog,
  loadBuiltInCatalog,
  matchesPath,
  resolveEffectiveRules,
  validateEvidence,
  withKokloStrict,
} from "../src/index.ts";
import { input, layer, override, resolveOk } from "./compose-fixtures.ts";
import { strictSnapshot } from "./koklo-strict-fixtures.ts";

describe("withKokloStrict replaces a weaker pre-existing strict.* rule (a)", () => {
  const weakCatalog = (): Catalog => {
    const base = loadBuiltInCatalog();
    const weak = {
      id: "strict.fn-lines",
      title: "faible",
      description: "faible",
      profiles: ["core"],
      agents: ["developer"],
      severity: "advisory",
      protected: false,
      enforcement: { kind: "instruction" },
    } as const;
    return { ...base, rules: [...base.rules, weak] };
  };

  it("the koklo-strict definition wins and stays protected", () => {
    const merged = withKokloStrict(weakCatalog());
    const rules = merged.rules.filter((r) => r.id === "strict.fn-lines");
    expect(rules).toHaveLength(1);
    const expected = strictSnapshot.find((r) => r.id === "strict.fn-lines");
    expect(rules[0]).toMatchObject({
      severity: expected?.severity,
      protected: true,
      enforcement: expected?.enforcement,
    });
    expect(merged.protectedRuleIds.filter((id) => id === "strict.fn-lines")).toHaveLength(1);
  });

  it("idempotent", () => {
    const once = withKokloStrict(weakCatalog());
    expect(withKokloStrict(once)).toEqual(once);
  });

  it("without a pre-existing rule, the result stays idempotent and unchanged in shape", () => {
    const once = withKokloStrict(loadBuiltInCatalog());
    expect(withKokloStrict(once)).toEqual(once);
  });
});

describe("names inherited from Object are not profiles (b)", () => {
  it.each(["constructor", "toString", "__proto__", "hasOwnProperty"])(
    "%s: unknown profile",
    (name) => {
      const result = resolveEffectiveRules(input({ profiles: [name] }));
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error.code).toBe("resolve.unknown-profile");
    },
  );

  it.each(["constructor", "__proto__"])(
    "%s declared by a layer: unknown-profile conflict",
    (name) => {
      const r = resolveOk({ layers: [layer("project", { profiles: [name] })] });
      expect(r.conflicts).toContainEqual(
        expect.objectContaining({ ruleId: name, attempted: "profile", reason: "unknown-profile" }),
      );
      expect(r.profiles).not.toContain(name);
    },
  );

  it("package: inherited profile refused", () => {
    const result = resolveEffectiveRules(
      input({ packages: [{ path: "packages/api", profiles: ["toString"] }] }),
    );
    expect(result.ok).toBe(false);
  });
});

describe("matchesPath never throws on a very deep path (c)", () => {
  const deep = `${"a/".repeat(200_000)}x.ts`;
  it("`**` on 200,000 segments", () => {
    expect(matchesPath("**/x.ts", deep)).toBe(true);
    expect(matchesPath("**/y.ts", deep)).toBe(false);
    expect(matchesPath("a/**/*.ts", deep)).toBe(true);
  });
});

describe("invisible references: not evidence (d)", () => {
  const res = () => resolveOk();
  it.each([
    ["espace insécable", " "],
    ["largeur nulle", "​"],
    ["BOM", "﻿"],
    ["joiner", "⁠‌‍"],
    ["espace cadratin", "  　"],
    ["remplisseur hangul", "ㅤᅟᅠﾠ"],
    ["braille vide", "⠀"],
    ["contrôle", "\u0000\u0007"],
  ])("%s -> UNVERIFIED", (_name, ref) => {
    const out = validateEvidence(res(), {
      evidence: [{ ruleId: "global.scope", references: [ref] }],
    });
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    const v = out.value.verdicts.find((x) => x.ruleId === "global.scope");
    expect(v?.verdict).toBe("UNVERIFIED");
    expect(out.value.canPass).toBe(false);
  });

  it("a real reference surrounded by invisible characters is still evidence", () => {
    const out = validateEvidence(res(), {
      evidence: [{ ruleId: "global.scope", references: ["​docs/x.md"] }],
    });
    expect(out.ok && out.value.verdicts.find((x) => x.ruleId === "global.scope")?.verdict).toBe(
      "PASS",
    );
  });
});

describe("an expired override is reported with the attempted effect (e)", () => {
  const expired = "2026-01-15";
  it.each([
    ["disable", { disabled: true }],
    ["severity", { severity: "advisory" }],
    ["enforcement", { enforcement: { kind: "instruction" } }],
    ["agents", { agents: ["developer"] }],
    ["exclude-paths", { excludePaths: ["x"] }],
    ["unlock", { protected: false }],
  ] as const)("%s", (attempted, extra) => {
    const r = resolveOk({
      layers: [
        layer("project", { override: [override("node.esm", { expires: expired, ...extra })] }),
      ],
    });
    expect(r.conflicts).toContainEqual(
      expect.objectContaining({ ruleId: "node.esm", attempted, reason: "expired" }),
    );
  });
});
