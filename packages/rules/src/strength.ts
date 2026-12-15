import type { Enforcement, EnforcementParams, Rule } from "./catalog-types.ts";

export type Strength = Pick<Rule, "severity" | "enforcement">;

const SEVERITY_RANK = { advisory: 0, blocking: 1 } as const;
const ENFORCEMENT_RANK = { instruction: 0, evidence: 1, gate: 2 } as const;

/** Numeric limit `params.max` if it is a number (the other params do not affect the strength). */
const maxOf = (enforcement: Strength["enforcement"]): number | undefined => {
  const max = enforcement.params?.max;
  return typeof max === "number" ? max : undefined;
};

/** Raising or removing a `max` limit weakens; lowering or adding it hardens. */
const limitRaised = (from: Strength["enforcement"], to: Strength["enforcement"]): boolean => {
  const before = maxOf(from);
  if (before === undefined) return false;
  const after = maxOf(to);
  return after === undefined || after > before;
};

/** `true` if `to` is strictly weaker than `from` (D7: gate > evidence > instruction;
 *  blocking > advisory; with an identical adapter, a `max` limit raised or removed). Weaker
 *  on a single axis is enough; two gates stay of the same strength. */
export const isWeaker = (from: Strength, to: Strength): boolean =>
  SEVERITY_RANK[to.severity] < SEVERITY_RANK[from.severity] ||
  ENFORCEMENT_RANK[to.enforcement.kind] < ENFORCEMENT_RANK[from.enforcement.kind] ||
  (to.enforcement.kind === from.enforcement.kind && limitRaised(from.enforcement, to.enforcement));

const sameParamsExceptMax = (from: EnforcementParams, to: EnforcementParams): boolean => {
  const keys = (params: EnforcementParams) => Object.keys(params).filter((k) => k !== "max");
  const fromKeys = keys(from);
  return (
    fromKeys.length === keys(to).length &&
    fromKeys.every((key) => Object.hasOwn(to, key) && Object.is(from[key], to[key]))
  );
};

/** Valid new limit: integer ≥ 0, at most equal to the current one; without a current limit, none. */
const limitKept = (from: EnforcementParams, to: EnforcementParams): boolean => {
  const before = from.max;
  const after = to.max;
  if (typeof before !== "number") return after === undefined;
  return typeof after === "number" && Number.isInteger(after) && after >= 0 && after <= before;
};

const sameTarget = (from: Enforcement, to: Enforcement): boolean => {
  if (from.kind === "gate" && to.kind === "gate") {
    return from.adapter === to.adapter && from.command === to.command;
  }
  if (from.kind === "evidence" && to.kind === "evidence") return from.evidence === to.evidence;
  return from.kind === to.kind;
};

/** On a locked rule, `to` is only acceptable if it keeps the same kind, adapter,
 *  command and evidence, the same params apart from `max`, and an identical or lowered `max` limit. */
export const isLockedSafe = (from: Enforcement, to: Enforcement): boolean =>
  sameTarget(from, to) &&
  sameParamsExceptMax(from.params ?? {}, to.params ?? {}) &&
  limitKept(from.params ?? {}, to.params ?? {});
