import type { Catalog } from "./catalog-types.ts";
import { sortedUnique } from "./compare.ts";
import type { Conflict, RuleLayer } from "./layer-types.ts";
import type { ResolveInput } from "./resolve-types.ts";
import { type RulesError, rulesError } from "./rules-error.ts";

export const CORE_PROFILE = "core";

export interface ProfileSelection {
  readonly profiles: readonly string[];
  readonly conflicts: readonly Conflict[];
}

const isUnder = (packagePath: string, path: string): boolean =>
  packagePath === "." || path === packagePath || path.startsWith(`${packagePath}/`);

/** Selection of the package with the longest prefix of `path`, otherwise the root selection. */
const selectionFor = (input: ResolveInput, path: string): readonly string[] => {
  const best = (input.packages ?? [])
    .filter((pkg) => isUnder(pkg.path, path))
    .sort((a, b) => b.path.length - a.path.length)[0];
  return best?.profiles ?? input.profiles ?? [];
};

const unknownProfile = (catalog: Catalog, profiles: readonly string[], where: string) => {
  const index = profiles.findIndex((profile) => !Object.hasOwn(catalog.profiles, profile));
  return index < 0
    ? undefined
    : rulesError(
        "resolve.unknown-profile",
        `unknown profile "${profiles[index]}"`,
        `${where}.${index}`,
      );
};

/** Refuses an unknown profile in the root selection or in a package. */
export const checkSelections = (input: ResolveInput): RulesError | undefined => {
  const root = unknownProfile(input.catalog, input.profiles ?? [], "profiles");
  if (root !== undefined) return root;
  for (const [index, pkg] of (input.packages ?? []).entries()) {
    const found = unknownProfile(input.catalog, pkg.profiles, `packages.${index}.profiles`);
    if (found !== undefined) return found;
  }
  return undefined;
};

const declaredBy = (catalog: Catalog, layer: RuleLayer): Conflict[] =>
  (layer.profiles ?? [])
    .filter((profile) => !Object.hasOwn(catalog.profiles, profile))
    .map((profile) => ({
      ruleId: profile,
      level: layer.level,
      attempted: "profile",
      reason: "unknown-profile",
    }));

/** `core` + selection + profiles declared by the layers; an unknown declared profile is a conflict. */
export const effectiveProfiles = (
  input: ResolveInput,
  layers: readonly RuleLayer[],
  path: string,
): ProfileSelection => {
  const declared = layers.flatMap((layer) =>
    (layer.profiles ?? []).filter((profile) => Object.hasOwn(input.catalog.profiles, profile)),
  );
  return {
    profiles: sortedUnique([CORE_PROFILE, ...selectionFor(input, path), ...declared]),
    conflicts: layers.flatMap((layer) => declaredBy(input.catalog, layer)),
  };
};
