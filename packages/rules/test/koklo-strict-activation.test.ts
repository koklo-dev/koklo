import { describe, expect, it } from "vitest";
import {
  KOKLO_STRICT_PROFILE_ID,
  kokloStrictProfile,
  loadBuiltInCatalog,
  parseCatalog,
  renderExplanation,
  resolveEffectiveRules,
  withKokloStrict,
} from "../src/index.ts";
import { layer, ruleIds } from "./compose-fixtures.ts";
import {
  activated,
  LOCKED_STRICT_IDS,
  resolveStrict,
  STRICT_IDS,
  strictCatalog,
  strictInput,
  toCatalogJson,
} from "./koklo-strict-fixtures.ts";

const strictIn = (ids: readonly string[]) => ids.filter((id) => id.startsWith("strict."));

describe("withKokloStrict : catalogue koklo = catalogue Shipyard + profil", () => {
  it("adds the `koklo-strict` profile (kind standard) and the 17 rules", () => {
    const c = strictCatalog();
    expect(c.profiles[KOKLO_STRICT_PROFILE_ID]).toEqual(kokloStrictProfile.profile);
    expect(c.profiles[KOKLO_STRICT_PROFILE_ID]?.kind).toBe("standard");
    expect(strictIn(c.rules.map((r) => r.id))).toEqual(STRICT_IDS);
    expect(c.rules).toHaveLength(loadBuiltInCatalog().rules.length + 17);
  });

  it("locks the 8 D3 rules in addition to Shipyard's 4 protected ones", () => {
    const c = strictCatalog();
    expect([...c.protectedRuleIds].sort()).toEqual(
      [...loadBuiltInCatalog().protectedRuleIds, ...LOCKED_STRICT_IDS].sort(),
    );
  });

  it("the result passes parseCatalog again (consistent protected rules, known profiles, accepted params)", () => {
    const parsed = parseCatalog(toCatalogJson(strictCatalog()));
    expect(parsed.ok, JSON.stringify(parsed)).toBe(true);
  });

  it("does not modify its input and is idempotent", () => {
    const base = loadBuiltInCatalog();
    const snapshot = JSON.stringify(base);
    const once = withKokloStrict(base);
    expect(JSON.stringify(base)).toBe(snapshot);
    expect(withKokloStrict(once)).toEqual(once);
    expect(base.profiles).not.toHaveProperty("koklo-strict");
  });

  it("keeps the catalog version and the Shipyard rules intact", () => {
    const base = loadBuiltInCatalog();
    const c = withKokloStrict(base);
    expect(c.catalogVersion).toBe(base.catalogVersion);
    expect(c.rules.filter((r) => !r.id.startsWith("strict."))).toEqual(base.rules);
  });
});

describe("`standard` profile: explicitly enabled, never inferred (D2)", () => {
  it("a project without the profile has no strict rule, for every role", () => {
    for (const role of ["developer", "qa-reviewer", "tech-lead"] as const) {
      const r = resolveStrict({ role });
      expect(strictIn(ruleIds(r)), role).toEqual([]);
      expect(r.profiles).not.toContain("koklo-strict");
    }
  });

  it("the 13 Shipyard profiles together do not infer koklo-strict", () => {
    const all = Object.keys(loadBuiltInCatalog().profiles);
    const r = resolveStrict({ profiles: all });
    expect(strictIn(ruleIds(r))).toEqual([]);
    expect(r.profiles).not.toContain("koklo-strict");
  });

  it("a project layer that declares the profile enables it", () => {
    const r = resolveStrict({ layers: [activated] });
    expect(r.profiles).toContain("koklo-strict");
    expect(strictIn(ruleIds(r))).toEqual(STRICT_IDS);
  });

  it.each(["organization", "group", "project"] as const)(
    "declared by the %s level, the profile is active",
    (level) => {
      const r = resolveStrict({ layers: [layer(level, { profiles: ["koklo-strict"] })] });
      expect(strictIn(ruleIds(r))).toEqual(STRICT_IDS);
    },
  );
});

describe("`standard` profile: root selection, package and catalog", () => {
  it("the root or package selection can also choose it explicitly", () => {
    const root = resolveStrict({ profiles: ["node", "koklo-strict"] });
    expect(strictIn(ruleIds(root))).toEqual(STRICT_IDS);
    const pkg = resolveStrict({
      profiles: ["node"],
      packages: [{ path: "packages/api", profiles: ["koklo-strict"] }],
      path: "packages/api/src/a.ts",
    });
    expect(strictIn(ruleIds(pkg))).toEqual(STRICT_IDS);
    const other = resolveStrict({
      profiles: ["node"],
      packages: [{ path: "packages/web", profiles: ["koklo-strict"] }],
      path: "packages/api/src/a.ts",
    });
    expect(strictIn(ruleIds(other))).toEqual([]);
  });

  it("on the Shipyard catalog alone (without withKokloStrict), the profile is unknown", () => {
    const base = resolveEffectiveRules(
      strictInput({ catalog: loadBuiltInCatalog(), profiles: ["koklo-strict"] }),
    );
    expect(base.ok).toBe(false);
    if (!base.ok) expect(base.error.code).toBe("resolve.unknown-profile");
    const declared = resolveEffectiveRules(
      strictInput({ catalog: loadBuiltInCatalog(), layers: [activated] }),
    );
    expect(declared.ok).toBe(true);
    if (declared.ok) {
      expect(declared.value.conflicts).toEqual([
        {
          ruleId: "koklo-strict",
          level: "project",
          attempted: "profile",
          reason: "unknown-profile",
        },
      ]);
    }
  });

  it.each(["developer", "qa-reviewer", "tech-lead"] as const)(
    "profile enabled: the 17 rules are effective for %s",
    (role) => {
      const r = resolveStrict({ layers: [activated], role });
      expect(strictIn(ruleIds(r))).toEqual(STRICT_IDS);
    },
  );
});

describe("`standard` profile: roles and determinism", () => {
  it("roles outside the list (designer, doc-writer) do not receive the strict rules", () => {
    for (const role of ["designer", "doc-writer", "product-owner"] as const) {
      expect(strictIn(ruleIds(resolveStrict({ layers: [activated], role })))).toEqual([]);
    }
  });

  it("the Shipyard rules already active stay present next to the strict ones", () => {
    const without = ruleIds(resolveStrict());
    const withStrict = ruleIds(resolveStrict({ layers: [activated] }));
    for (const id of without) expect(withStrict).toContain(id);
  });

  it("deterministic resolution, sorted by id, serializable, traced to the catalog", () => {
    const a = resolveStrict({ layers: [activated] });
    const b = resolveStrict({ layers: [activated] });
    expect(a).toEqual(b);
    expect(ruleIds(a)).toEqual([...ruleIds(a)].sort());
    expect(JSON.parse(JSON.stringify(a))).toEqual(a);
    const fn = a.rules.find((x) => x.id === "strict.fn-lines");
    expect(fn).toMatchObject({ origin: "catalog", locked: true });
    expect(fn?.enforcement).toMatchObject({ params: { max: 50 } });
    expect(a.rules.find((x) => x.id === "strict.thin-controllers")?.locked).toBe(false);
  });

  it("the explanation shows the strict rules with the framework source", () => {
    const text = renderExplanation(resolveStrict({ layers: [activated] }));
    expect(text).toContain("[BLOCKING] strict.fn-lines");
    expect(text).toContain("gate/biome");
  });
});
