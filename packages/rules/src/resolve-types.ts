import type { AgentRole, Catalog } from "./catalog-types.ts";
import type {
  AppliedWaiver,
  Conflict,
  DisabledRule,
  EffectiveRule,
  PackageProfiles,
  RuleLayer,
} from "./layer-types.ts";

export interface ResolveInput {
  readonly catalog: Catalog;
  /** Layers sorted by level strength (org, group, project); at most one per level. */
  readonly layers: readonly RuleLayer[];
  readonly role: AgentRole;
  /** Path relative to the root; `.` = root. Rejected: `..`, absolute, `\`, null byte. */
  readonly path: string;
  /** Injected ISO date `YYYY-MM-DD` (or ISO date-time): no clock in the package. */
  readonly now: string;
  /** Profiles selected at the root (apart from `core`, always present). */
  readonly profiles?: readonly string[];
  /** Profiles per package; the longest prefix of `path` replaces the root selection. */
  readonly packages?: readonly PackageProfiles[];
}

export interface Resolution {
  readonly catalogVersion: string;
  readonly role: AgentRole;
  /** Normalized path. */
  readonly path: string;
  /** Profils effectifs, uniques, triés. */
  readonly profiles: readonly string[];
  /** Effective rules sorted by id. */
  readonly rules: readonly EffectiveRule[];
  /** Sorted by level (org, group, project), then ruleId, then attempted. */
  readonly conflicts: readonly Conflict[];
  /** Rules disabled by a recorded override (not locked), sorted by ruleId. */
  readonly disabled: readonly DisabledRule[];
  /** Valid waivers that target `path`, sorted by ruleId. */
  readonly waivers: readonly AppliedWaiver[];
}
