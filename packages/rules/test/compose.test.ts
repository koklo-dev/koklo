import { describe, expect, it } from "vitest";
import { type Resolution, resolveEffectiveRules } from "../src/index.ts";
import {
  AUTHOR,
  FUTURE,
  input,
  layer,
  NOW,
  newRule,
  override,
  PAST,
  resolveOk,
  ruleIds,
  ruleOf,
  smallCatalog,
  WHY,
} from "./compose-fixtures.ts";

describe("layered composition (table-driven)", () => {
  it("without a layer: core profiles + selection, filtered by role, sorted by id", () => {
    const r = resolveOk();
    expect(ruleIds(r)).toEqual(["global.scope", "global.secrets", "node.esm", "node.tests"]);
    expect(r.profiles).toEqual(["core", "node"]);
    expect(r.catalogVersion).toBe("2026.11.0");
    expect(ruleOf(r, "node.esm")?.origin).toBe("catalog");
    expect(ruleOf(r, "node.esm")?.trace).toMatchObject([{ kind: "catalog", level: "catalog" }]);
    expect(ruleOf(r, "global.secrets")?.locked).toBe(true);
    expect(ruleOf(r, "node.esm")?.locked).toBe(false);
  });

  it.each([["organization"], ["group"], ["project"]] as const)(
    "a %s layer adds a rule, recorded with its level",
    (level) => {
      const r = resolveOk({ layers: [layer(level, { add: [newRule("x.added")] })] });
      expect(ruleOf(r, "x.added")).toMatchObject({ origin: level, locked: false });
      expect(ruleOf(r, "x.added")?.trace).toMatchObject([{ kind: "added", level, author: AUTHOR }]);
    },
  );

  it("hardening (advisory -> blocking) is recorded as 'hardened' with author and justification", () => {
    const r = resolveOk({
      layers: [layer("project", { override: [override("node.esm", { severity: "blocking" })] })],
    });
    expect(ruleOf(r, "node.esm")?.severity).toBe("blocking");
    expect(ruleOf(r, "node.esm")?.trace.at(-1)).toMatchObject({
      kind: "hardened",
      level: "project",
      author: AUTHOR,
      justification: WHY,
    });
  });
});

describe("composition: relax and disable", () => {
  it("relaxing an unlocked rule is possible and recorded with the expiry", () => {
    const r = resolveOk({
      layers: [
        layer("project", {
          override: [override("node.tests", { severity: "advisory", expires: FUTURE })],
        }),
      ],
    });
    expect(ruleOf(r, "node.tests")?.severity).toBe("advisory");
    expect(ruleOf(r, "node.tests")?.trace.at(-1)).toMatchObject({
      kind: "overridden",
      level: "project",
      author: AUTHOR,
      justification: WHY,
      expires: FUTURE,
    });
    expect(r.conflicts).toEqual([]);
  });

  it("disabling an unlocked rule removes it and lists it in `disabled`", () => {
    const r = resolveOk({
      layers: [layer("group", { override: [override("node.esm", { disabled: true })] })],
    });
    expect(ruleIds(r)).not.toContain("node.esm");
    expect(r.disabled).toEqual([
      { ruleId: "node.esm", level: "group", author: AUTHOR, justification: WHY },
    ]);
  });

  it("hardening a locked rule is still allowed (the lock only prevents weakening)", () => {
    const r = resolveOk({
      layers: [
        layer("organization", { lock: ["node.esm"] }),
        layer("project", { override: [override("node.esm", { severity: "blocking" })] }),
      ],
    });
    expect(ruleOf(r, "node.esm")).toMatchObject({ severity: "blocking", locked: true });
    expect(r.conflicts).toEqual([]);
  });
});

describe("composition: precedence and collisions", () => {
  it("precedence org -> group -> project: the lowest level wins on the unlocked rule", () => {
    const org = layer("organization", {
      override: [override("node.tests", { severity: "advisory" })],
    });
    const prj = layer("project", { override: [override("node.tests", { severity: "blocking" })] });
    const r = resolveOk({ layers: [prj, org] });
    expect(ruleOf(r, "node.tests")?.severity).toBe("blocking");
    expect(ruleOf(r, "node.tests")?.trace.map((t) => t.level)).toEqual([
      "catalog",
      "organization",
      "project",
    ]);
  });

  it("addition id already taken by an unlocked rule without `replaces` = layer.collision error", () => {
    const r = resolveEffectiveRules(
      input({ layers: [layer("project", { add: [newRule("node.esm")] })] }),
    );
    expect(r).toMatchObject({ ok: false, error: { code: "layer.collision" } });
  });

  it("`replaces` on an unlocked rule replaces it (recorded)", () => {
    const r = resolveOk({
      layers: [layer("project", { add: [newRule("x.better-esm", { replaces: "node.esm" })] })],
    });
    expect(ruleIds(r)).toContain("x.better-esm");
    expect(ruleIds(r)).not.toContain("node.esm");
  });

  it("override of an unknown rule: unknown-rule conflict, nothing else changes", () => {
    const r = resolveOk({
      layers: [layer("project", { override: [override("nope.nothing", { disabled: true })] })],
    });
    expect(r.conflicts).toEqual([
      { ruleId: "nope.nothing", level: "project", attempted: "override", reason: "unknown-rule" },
    ]);
    expect(ruleIds(r)).toEqual(ruleIds(resolveOk()));
  });
});

describe("composition: expired and unknown overrides", () => {
  it("expired override: ignored and reported 'expired', rule unchanged", () => {
    const r = resolveOk({
      layers: [
        layer("project", { override: [override("node.tests", { disabled: true, expires: PAST })] }),
      ],
    });
    expect(ruleOf(r, "node.tests")).toEqual(ruleOf(resolveOk(), "node.tests"));
    expect(r.conflicts).toEqual([
      { ruleId: "node.tests", level: "project", attempted: "disable", reason: "expired" },
    ]);
  });

  it("an override that expires on the day of `now` is still valid (bound included)", () => {
    const r = resolveOk({
      layers: [
        layer("project", { override: [override("node.esm", { disabled: true, expires: NOW })] }),
      ],
    });
    expect(ruleIds(r)).not.toContain("node.esm");
  });

  it("added rule whose profile is unknown to the catalog: unknown-profile conflict, not added", () => {
    const r = resolveOk({
      layers: [layer("project", { add: [newRule("x.odd", { profiles: ["ghost"] })] })],
    });
    expect(ruleIds(r)).not.toContain("x.odd");
    expect(r.conflicts).toEqual([
      { ruleId: "x.odd", level: "project", attempted: "override", reason: "unknown-profile" },
    ]);
  });
});

describe("profils effectifs", () => {
  it("`core` is always present, even without a selection", () => {
    expect(resolveOk({ profiles: [] }).profiles).toEqual(["core"]);
    expect(ruleIds(resolveOk({ profiles: [] }))).toEqual(["global.scope", "global.secrets"]);
  });
  it("a business profile is never inferred: without a declaration, its rules are absent", () => {
    const base = { role: "qa-reviewer", profiles: ["node"] } as const;
    expect(ruleIds(resolveOk(base))).not.toContain("sec.review");
  });
  it("a profile declared by a layer enables its rules", () => {
    const r = resolveOk({
      role: "qa-reviewer",
      layers: [layer("organization", { profiles: ["security"] })],
    });
    expect(ruleIds(r)).toContain("sec.review");
    expect(r.profiles).toEqual(["core", "node", "security"]);
  });
  it("unknown declared profile: unknown-profile conflict, profile ignored", () => {
    const r = resolveOk({ layers: [layer("group", { profiles: ["ghost"] })] });
    expect(r.profiles).toEqual(["core", "node"]);
    expect(r.conflicts).toEqual([
      { ruleId: "ghost", level: "group", attempted: "profile", reason: "unknown-profile" },
    ]);
  });
  it("the package with the longest prefix replaces the root selection", () => {
    const packages = [
      { path: "packages", profiles: ["core"] },
      { path: "packages/api", profiles: ["core", "security"] },
    ];
    const r = resolveOk({ role: "qa-reviewer", packages, path: "packages/api/src/a.ts" });
    expect(r.profiles).toEqual(["core", "security"]);
    expect(resolveOk({ packages, path: "packages/apix/a.ts" }).profiles).toEqual(["core"]);
    expect(resolveOk({ packages, path: "apps/web" }).profiles).toEqual(["core", "node"]);
  });
  it("unknown profile in the root selection or a package: resolve.unknown-profile error", () => {
    for (const extra of [
      { profiles: ["ghost"] },
      { packages: [{ path: "packages/api", profiles: ["ghost"] }] },
    ]) {
      expect(resolveEffectiveRules(input(extra))).toMatchObject({
        ok: false,
        error: { code: "resolve.unknown-profile" },
      });
    }
  });
});

describe("resolution by role and by path", () => {
  it.each([
    ["developer", ["global.scope", "global.secrets", "node.esm", "node.tests"]],
    ["qa-reviewer", ["global.secrets", "node.tests"]],
    ["doc-writer", ["docs.only"]],
    ["tech-lead", []],
  ] as const)("role %s", (role, expected) => {
    expect(ruleIds(resolveOk({ role }))).toEqual(expected);
  });

  const scoped = newRule("x.api-only", { paths: ["packages/api/**"] });
  it.each([
    ["packages/api/src/a.ts", true],
    ["packages/api", true],
    ["packages/web/src/a.ts", false],
    ["packages/apix/a.ts", false],
    [".", false],
  ])("rule added with paths: path %s -> %s", (path, expected) => {
    const r = resolveOk({ path, layers: [layer("project", { add: [scoped] })] });
    expect(ruleIds(r).includes("x.api-only")).toBe(expected);
  });

  it("excludePaths of an added rule drops it on those paths", () => {
    const rule = newRule("x.no-tests", { excludePaths: ["**/*.test.ts"] });
    const l = [layer("project", { add: [rule] })];
    expect(ruleIds(resolveOk({ layers: l, path: "src/a.ts" }))).toContain("x.no-tests");
    expect(ruleIds(resolveOk({ layers: l, path: "src/a.test.ts" }))).not.toContain("x.no-tests");
  });

  it("relaxing an unlocked rule with excludePaths is allowed", () => {
    const l = [
      layer("project", { override: [override("node.esm", { excludePaths: ["legacy/**"] })] }),
    ];
    expect(ruleIds(resolveOk({ layers: l, path: "legacy/a.js" }))).not.toContain("node.esm");
    expect(ruleIds(resolveOk({ layers: l, path: "src/a.js" }))).toContain("node.esm");
  });

  it("removing an agent from an unlocked rule is allowed", () => {
    const l = [
      layer("project", { override: [override("node.tests", { agents: ["qa-reviewer"] })] }),
    ];
    expect(ruleIds(resolveOk({ layers: l }))).not.toContain("node.tests");
    expect(ruleIds(resolveOk({ layers: l, role: "qa-reviewer" }))).toContain("node.tests");
  });

  it("normalizes the path in the resolution", () => {
    expect(resolveOk({ path: "./packages//api/" }).path).toBe("packages/api");
    expect(resolveOk({ path: "" }).path).toBe(".");
  });
});

describe("invalid inputs", () => {
  it.each([
    ["role inconnu", { role: "ceo" }, "resolve.invalid-role"],
    ["chemin avec ..", { path: "a/../../etc" }, "resolve.invalid-path"],
    ["chemin absolu", { path: "/etc/passwd" }, "resolve.invalid-path"],
    ["chemin avec antislash", { path: "a\\b" }, "resolve.invalid-path"],
    ["now non ISO", { now: "demain" }, "resolve.invalid-now"],
    ["now impossible", { now: "2026-13-45" }, "resolve.invalid-now"],
    ["now vide", { now: "" }, "resolve.invalid-now"],
  ])("%s", (_name, extra, code) => {
    expect(resolveEffectiveRules(input(extra as never))).toMatchObject({
      ok: false,
      error: { code },
    });
  });

  it("two layers of the same level: layer.duplicate-level", () => {
    const r = resolveEffectiveRules(input({ layers: [layer("group"), layer("group")] }));
    expect(r).toMatchObject({ ok: false, error: { code: "layer.duplicate-level" } });
  });
  it("an invalid layer (override without an author) is refused at resolution", () => {
    const bad = layer("project", { override: [{ ruleId: "node.esm", disabled: true } as never] });
    expect(resolveEffectiveRules(input({ layers: [bad] }))).toMatchObject({
      ok: false,
      error: { code: "layer.invalid-shape" },
    });
  });
});

describe("determinism and immutability", () => {
  const layers = [
    layer("organization", { profiles: ["security"], lock: ["node.esm"] }),
    layer("group", { add: [newRule("x.group")] }),
    layer("project", { override: [override("node.tests", { severity: "advisory" })] }),
  ];
  const run = (over = {}): Resolution => resolveOk({ role: "qa-reviewer", layers, ...over });

  it("all permutations of the layers give the same result", () => {
    const [a, b, c] = layers;
    const perms = [
      [a, b, c],
      [c, b, a],
      [b, a, c],
      [c, a, b],
    ];
    for (const p of perms) expect(run({ layers: p })).toEqual(run());
  });
  it("the order of the catalog's rules does not influence the output (sorted by id)", () => {
    const catalog = smallCatalog();
    const reversed = { ...catalog, rules: [...catalog.rules].reverse() };
    expect(run({ catalog: reversed })).toEqual(run());
    expect(ruleIds(run())).toEqual([...ruleIds(run())].sort());
  });
  it("two identical calls give equal results and the output survives JSON", () => {
    expect(run()).toEqual(run());
    expect(JSON.parse(JSON.stringify(run()))).toEqual(run());
  });
  it("does not modify its (frozen) inputs", () => {
    const deepFreeze = <T>(o: T): T => {
      if (o && typeof o === "object") {
        for (const v of Object.values(o)) deepFreeze(v);
        Object.freeze(o);
      }
      return o;
    };
    expect(() =>
      run({ catalog: deepFreeze(smallCatalog()), layers: deepFreeze([...layers]) }),
    ).not.toThrow();
  });
});
