import { API_SURFACE, type AsvsFile, type DataEntry, type Threat } from "../entities/index.ts";
import { compare } from "../issue.ts";
import { effectiveAsvsLevel } from "./asvs.ts";
import { threatStateOf } from "./blockers.ts";

/**
 * What the Security agent has to handle (TK-117, B806): exposed surfaces to complete and ASVS requirements without
 * an answer. Shared by the API (counts and refusal of a run) and the worker (steps). Pure functions.
 */

/** Features served by the operations (otherwise all features), plus the "API" surface. */
export function exposedSurfaces(
  operations: readonly { readonly sert?: readonly string[] }[],
  features: readonly string[],
): string[] {
  const served = [...new Set(operations.flatMap((operation) => operation.sert ?? []))];
  const exposed = served.length > 0 ? served : features;
  return [...[...exposed].sort(compare), API_SURFACE];
}

/** Surfaces without a threat, or carrying a threat without a mitigation. */
export function surfacesToComplete(
  exposed: readonly string[],
  threats: readonly Pick<Threat, "surfaces" | "parades">[],
): string[] {
  return exposed.filter((surface) => {
    const on = threats.filter((threat) => (threat.surfaces as string[]).includes(surface));
    return on.length === 0 || on.some((threat) => threatStateOf(threat) === "todo");
  });
}

/** Requirements of the effective level without an answer. */
export function unansweredRequirements(
  file: Partial<Pick<AsvsFile, "niveau" | "exigences">> | undefined,
  entries: readonly Pick<DataEntry, "categorie">[],
): AsvsFile["exigences"] {
  const level = effectiveAsvsLevel(file, entries);
  return (file?.exigences ?? []).filter(
    (entry) => entry.niveau <= level && entry.reponse === undefined,
  );
}
