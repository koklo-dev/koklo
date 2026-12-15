import { compareText } from "./compare.ts";
import { kokloStrictProfile } from "./koklo-strict.ts";

export interface BiomeDrift {
  /** The `strict.*` rule concerned. */
  readonly ruleId: string;
  /** Réglage Biome comparé (`maxLines`, `maxAllowedComplexity`, `noExplicitAny`). */
  readonly setting: "maxLines" | "maxAllowedComplexity" | "noExplicitAny";
  readonly expected: number | string;
  /** Absent if the setting is missing from the configuration. */
  readonly actual?: number | string;
}

type Setting = BiomeDrift["setting"];

interface Limit {
  readonly ruleId: string;
  readonly setting: Setting;
  /** Group then name of the Biome rule, then path of the option in its configuration. */
  readonly group: string;
  readonly rule: string;
  readonly option: string | undefined;
  readonly param: "max" | "level";
}

const LIMITS: readonly Limit[] = [
  {
    ruleId: "strict.fn-lines",
    setting: "maxLines",
    group: "complexity",
    rule: "noExcessiveLinesPerFunction",
    option: "maxLines",
    param: "max",
  },
  {
    ruleId: "strict.cognitive-complexity",
    setting: "maxAllowedComplexity",
    group: "complexity",
    rule: "noExcessiveCognitiveComplexity",
    option: "maxAllowedComplexity",
    param: "max",
  },
  {
    ruleId: "strict.no-explicit-any",
    setting: "noExplicitAny",
    group: "suspicious",
    rule: "noExplicitAny",
    option: undefined,
    param: "level",
  },
];

const child = (value: unknown, key: string): unknown =>
  typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)[key]
    : undefined;

const scalar = (value: unknown): number | string | undefined =>
  typeof value === "number" || typeof value === "string" ? value : undefined;

/** Value read: `options.<option>` for a limit, otherwise the level (text or `{ level }`). */
const actualOf = (config: unknown, limit: Limit): number | string | undefined => {
  const entry = child(child(child(child(config, "linter"), "rules"), limit.group), limit.rule);
  return limit.option === undefined
    ? scalar(child(entry, "level") ?? entry)
    : scalar(child(child(entry, "options"), limit.option));
};

const expectedOf = (limit: Limit): number | string => {
  const rule = kokloStrictProfile.rules.find((candidate) => candidate.id === limit.ruleId);
  return scalar(rule?.enforcement.params?.[limit.param]) ?? "";
};

const driftOf = (config: unknown, limit: Limit): BiomeDrift | undefined => {
  const expected = expectedOf(limit);
  const actual = actualOf(config, limit);
  if (actual === expected) return undefined;
  const base = { ruleId: limit.ruleId, setting: limit.setting, expected };
  return actual === undefined ? base : { ...base, actual };
};

/** Compares the profile's limits (50, 15, "error") with an already read Biome configuration (`unknown`,
 *  never a file here). Empty array = no drift; never throws, does not alter the input. */
export const checkBiomeLimits = (biomeConfig: unknown): readonly BiomeDrift[] =>
  LIMITS.map((limit) => driftOf(biomeConfig, limit))
    .filter((drift): drift is BiomeDrift => drift !== undefined)
    .sort((a, b) => compareText(a.ruleId, b.ruleId));
