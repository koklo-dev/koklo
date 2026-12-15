import { describe, expect, it } from "vitest";
import {
  type Enforcement,
  type LayerLevel,
  type RuleLayer,
  resolveEffectiveRules,
} from "../src/index.ts";
import { FUTURE, layer, override, ruleOf, SRC_FILE, waiver } from "./compose-fixtures.ts";
import {
  LOCKED_STRICT_IDS,
  resolveStrict,
  strictInput,
  strictSnapshot,
} from "./koklo-strict-fixtures.ts";

const LEVELS: readonly LayerLevel[] = ["organization", "group", "project"];
const FREE_IDS = strictSnapshot.map((r) => r.id).filter((id) => !LOCKED_STRICT_IDS.includes(id));
const profileOn = (level: LayerLevel, extra: Partial<RuleLayer> = {}): RuleLayer[] => [
  layer(level, { profiles: ["koklo-strict"], ...extra }),
];
const weaken: Enforcement = { kind: "instruction" };

const attempts: readonly {
  readonly name: string;
  readonly attempted: string;
  readonly build: (id: string) => Partial<RuleLayer>;
}[] = [
  {
    name: "désactiver",
    attempted: "disable",
    build: (id) => ({ override: [override(id, { disabled: true })] }),
  },
  {
    name: "passer en advisory",
    attempted: "severity",
    build: (id) => ({ override: [override(id, { severity: "advisory" })] }),
  },
  {
    name: "retirer l'agent",
    attempted: "agents",
    build: (id) => ({ override: [override(id, { agents: ["developer"] })] }),
  },
  {
    name: "déverrouiller",
    attempted: "unlock",
    build: (id) => ({ override: [override(id, { protected: false })] }),
  },
  { name: "dérogation fichier", attempted: "waiver", build: (id) => ({ waivers: [waiver(id)] }) },
];

describe("a lower level cannot weaken a locked strict rule (D3)", () => {
  const matrix = LOCKED_STRICT_IDS.flatMap((id) =>
    LEVELS.flatMap((level) => attempts.map((a) => ({ id, level, a }))),
  );

  it.each(matrix.map((m) => [`${m.id} | ${m.level} | ${m.a.name}`, m] as const))(
    "%s: `locked` conflict, rule unchanged",
    (_label, { id, level, a }) => {
      const before = ruleOf(resolveStrict({ layers: profileOn(level) }), id);
      const result = resolveEffectiveRules(strictInput({ layers: profileOn(level, a.build(id)) }));
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.value.conflicts).toContainEqual(
        expect.objectContaining({ ruleId: id, attempted: a.attempted, reason: "locked" }),
      );
      expect(ruleOf(result.value, id)).toEqual(before);
      expect(ruleOf(result.value, id)?.locked).toBe(true);
    },
  );
});

const limitCases: readonly [string, Enforcement, string][] = [
  [
    "strict.fn-lines",
    {
      kind: "gate",
      adapter: "biome",
      params: { rule: "complexity/noExcessiveLinesPerFunction", max: 80 },
    },
    "enforcement",
  ],
  [
    "strict.cognitive-complexity",
    {
      kind: "gate",
      adapter: "biome",
      params: { rule: "complexity/noExcessiveCognitiveComplexity", max: 30 },
    },
    "enforcement",
  ],
  [
    "strict.file-size-source",
    { kind: "gate", adapter: "check-size", params: { max: 1000, scope: "source" } },
    "enforcement",
  ],
  [
    "strict.file-size-test",
    { kind: "gate", adapter: "check-size", params: { scope: "test" } },
    "enforcement",
  ],
  ["strict.max-params", { kind: "instruction", params: { max: 8 } }, "enforcement"],
  ["strict.fn-lines", weaken, "enforcement"],
  ["strict.domain-purity", weaken, "enforcement"],
  ["strict.conventional-commits", { kind: "evidence", evidence: "x" }, "enforcement"],
];

describe("numeric limits are not loosened by a lower level", () => {
  it.each(limitCases.map((c) => [`${c[0]} -> ${JSON.stringify(c[1])}`, c] as const))(
    "%s",
    (_label, [id, enforcement, attempted]) => {
      const before = ruleOf(resolveStrict({ layers: profileOn("project") }), id);
      const result = resolveEffectiveRules(
        strictInput({
          layers: profileOn("project", { override: [override(id, { enforcement })] }),
        }),
      );
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.value.conflicts).toContainEqual(
        expect.objectContaining({ ruleId: id, attempted, reason: "locked" }),
      );
      expect(ruleOf(result.value, id)).toEqual(before);
    },
  );
});

describe("hardening a numeric limit", () => {
  it("is still allowed and recorded (50 -> 40)", () => {
    const tighter: Enforcement = {
      kind: "gate",
      adapter: "biome",
      params: { rule: "complexity/noExcessiveLinesPerFunction", max: 40 },
    };
    const result = resolveEffectiveRules(
      strictInput({
        layers: profileOn("project", {
          override: [override("strict.fn-lines", { enforcement: tighter })],
        }),
      }),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.conflicts).toEqual([]);
    const rule = ruleOf(result.value, "strict.fn-lines");
    expect(rule?.enforcement).toEqual(tighter);
    expect(rule?.trace.map((t) => t.kind)).toContain("hardened");
  });
});

describe("unlocked strict rules: recorded waivers and overrides", () => {
  it.each(FREE_IDS.map((id) => [id] as const))("%s: traced advisory override", (id) => {
    const result = resolveEffectiveRules(
      strictInput({
        layers: profileOn("project", { override: [override(id, { severity: "advisory" })] }),
      }),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.conflicts).toEqual([]);
    const rule = ruleOf(result.value, id);
    if (rule === undefined || rule.severity === "advisory") return; // already advisory: nothing weaker
    expect(rule.trace.at(-1)).toMatchObject({
      kind: "overridden",
      level: "project",
      author: "jane.doe",
    });
  });

  it("a valid waiver on strict.no-dead-code-or-orphan-todo removes the rule for that file", () => {
    const id = "strict.no-dead-code-or-orphan-todo";
    const r = resolveStrict({
      layers: profileOn("project", { waivers: [waiver(id)] }),
    });
    expect(ruleOf(r, id)).toBeUndefined();
    expect(r.waivers).toEqual([
      expect.objectContaining({ ruleId: id, file: SRC_FILE, expires: FUTURE, level: "project" }),
    ]);
    expect(r.conflicts).toEqual([]);
  });

  it("the same waiver on another file leaves the rule in place", () => {
    const id = "strict.typed-errors";
    const r = resolveStrict({
      layers: profileOn("project", { waivers: [waiver(id, { file: "packages/other/x.ts" })] }),
    });
    expect(ruleOf(r, id)).toBeDefined();
    expect(r.waivers).toEqual([]);
  });

  it("an expired waiver is ignored and reported", () => {
    const id = "strict.structured-logs";
    const r = resolveStrict({
      layers: profileOn("project", { waivers: [waiver(id, { expires: "2026-01-15" })] }),
    });
    expect(ruleOf(r, id)).toBeDefined();
    expect(r.conflicts).toContainEqual(
      expect.objectContaining({ ruleId: id, attempted: "waiver", reason: "expired" }),
    );
  });

  it("disabling a free rule is recorded in `disabled` (author, justification)", () => {
    const id = "strict.english-code-french-ui";
    const r = resolveStrict({
      layers: profileOn("project", { override: [override(id, { disabled: true })] }),
    });
    expect(ruleOf(r, id)).toBeUndefined();
    expect(r.disabled).toEqual([
      expect.objectContaining({ ruleId: id, level: "project", author: "jane.doe" }),
    ]);
  });
});

describe("the lock of a higher level on a free rule is not lifted", () => {
  it("the organization locks strict.thin-controllers: the project cannot disable it", () => {
    const id = "strict.thin-controllers";
    const r = resolveStrict({
      layers: [
        layer("organization", { profiles: ["koklo-strict"], lock: [id] }),
        layer("project", { override: [override(id, { disabled: true })] }),
      ],
    });
    expect(ruleOf(r, id)).toBeDefined();
    expect(r.conflicts).toContainEqual(
      expect.objectContaining({ ruleId: id, attempted: "disable", reason: "locked" }),
    );
  });
});
