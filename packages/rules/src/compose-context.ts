import type { Catalog, Rule } from "./catalog-types.ts";
import type {
  AppliedWaiver,
  Attempt,
  Conflict,
  ConflictReason,
  DisabledRule,
  EffectiveRule,
  LayerLevel,
  LayerRule,
} from "./layer-types.ts";

/** A rule being composed: disabled or waived, it stays known to the following layers. */
export interface Entry {
  readonly rule: EffectiveRule;
  readonly disabled?: DisabledRule;
  readonly waivers: readonly AppliedWaiver[];
}

/** Internal working state of a resolution (never exposed, never shared between calls). */
export interface Context {
  readonly entries: Map<string, Entry>;
  readonly conflicts: Conflict[];
  readonly knownProfiles: ReadonlySet<string>;
  readonly path: string;
  /** Day of `now` (`YYYY-MM-DD`). */
  readonly today: string;
}

export const isExpired = (ctx: Context, expires: string | undefined): boolean =>
  expires !== undefined && expires < ctx.today;

export const addConflict = (
  ctx: Context,
  level: LayerLevel,
  ruleId: string,
  attempted: Attempt,
  reason: ConflictReason,
): void => {
  ctx.conflicts.push({ ruleId, level, attempted, reason });
};

export const updateRule = (ctx: Context, id: string, patch: Partial<EffectiveRule>): void => {
  const entry = ctx.entries.get(id);
  if (entry !== undefined) ctx.entries.set(id, { ...entry, rule: { ...entry.rule, ...patch } });
};

/** Catalog rule, locked from the start if protected (flag or catalog list). */
export const catalogEntry = (rule: Rule, catalog: Catalog): Entry => ({
  rule: {
    ...rule,
    origin: "catalog",
    locked: rule.protected || catalog.protectedRuleIds.includes(rule.id),
    paths: [],
    excludePaths: [],
    trace: [{ kind: "catalog", level: "catalog" }],
  },
  waivers: [],
});

/** Rule added by a layer (without `replaces`); its possible lock is set at the end of the layer. */
export const addedEntry = (rule: LayerRule, level: LayerLevel, author?: string): Entry => {
  const { paths, excludePaths, replaces: _replaces, ...base } = rule;
  return {
    rule: {
      ...base,
      origin: level,
      locked: false,
      paths: paths ?? [],
      excludePaths: excludePaths ?? [],
      trace: [author === undefined ? { kind: "added", level } : { kind: "added", level, author }],
    },
    waivers: [],
  };
};
