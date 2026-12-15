import type { AgentRole, Enforcement, Rule, Severity } from "./catalog-types.ts";

/** Levels by increasing precedence: the catalog first, the project last. */
export const LEVELS = ["catalog", "organization", "group", "project"] as const;
export type Level = (typeof LEVELS)[number];
/** Levels that can provide a layer (the catalog is never a layer), from weakest to strongest. */
export const LAYER_LEVELS = ["organization", "group", "project"] as const;
export type LayerLevel = (typeof LAYER_LEVELS)[number];

/** Rule added by a layer: `paths` = scope (empty = everywhere), `replaces` = superseded id. */
export interface LayerRule extends Rule {
  readonly paths?: readonly string[];
  readonly excludePaths?: readonly string[];
  readonly replaces?: string;
}

/** Recorded override of an existing rule; at least one effect (a field other than ruleId/author/justification). */
export interface Override {
  readonly ruleId: string;
  readonly author: string;
  readonly justification: string;
  /** ISO date `YYYY-MM-DD`; past (< now) = override ignored + `expired` conflict. */
  readonly expires?: string;
  readonly severity?: Severity;
  readonly enforcement?: Enforcement;
  readonly disabled?: boolean;
  /** New list of concerned agents (removing one = relaxing). */
  readonly agents?: readonly AgentRole[];
  /** Paths excluded from the rule (widening = relaxing). */
  readonly excludePaths?: readonly string[];
  /** `false` = attempt to unlock. */
  readonly protected?: boolean;
}

/** §17.2 waiver for a file; `expires` mandatory. */
export interface Waiver {
  readonly ruleId: string;
  readonly file: string;
  readonly author: string;
  readonly justification: string;
  readonly expires: string;
}

export interface RuleLayer {
  readonly level: LayerLevel;
  readonly author?: string;
  /** Declared profiles (business / koklo-strict): never inferred. */
  readonly profiles?: readonly string[];
  readonly add?: readonly LayerRule[];
  readonly override?: readonly Override[];
  readonly waivers?: readonly Waiver[];
  /** Ids locked for the lower levels (monotonic lock). */
  readonly lock?: readonly string[];
}

export type TraceKind = "catalog" | "added" | "hardened" | "overridden" | "locked";
export interface Trace {
  readonly kind: TraceKind;
  readonly level: Level;
  readonly author?: string;
  readonly justification?: string;
  readonly expires?: string;
}

export interface EffectiveRule extends Rule {
  readonly origin: Level;
  readonly locked: boolean;
  readonly paths: readonly string[];
  readonly excludePaths: readonly string[];
  readonly trace: readonly Trace[];
}

export const CONFLICT_REASONS = ["locked", "unknown-rule", "unknown-profile", "expired"] as const;
export type ConflictReason = (typeof CONFLICT_REASONS)[number];
export type Attempt =
  | "disable"
  | "severity"
  | "enforcement"
  | "agents"
  | "exclude-paths"
  | "unlock"
  | "waiver"
  | "re-add"
  | "replace"
  | "override"
  | "lock"
  | "profile";

export interface Conflict {
  readonly ruleId: string;
  readonly level: LayerLevel;
  readonly attempted: Attempt;
  readonly reason: ConflictReason;
}

export interface DisabledRule {
  readonly ruleId: string;
  readonly level: LayerLevel;
  readonly author: string;
  readonly justification: string;
  readonly expires?: string;
}

export interface AppliedWaiver extends Waiver {
  readonly level: LayerLevel;
}

export interface PackageProfiles {
  readonly path: string;
  readonly profiles: readonly string[];
}
