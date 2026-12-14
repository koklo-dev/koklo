import { type AnyModule, type ValidatedModules, validateModules } from "@koklo/kit";

/** The modules this API serves. Empty until the first module is written with the Kit. */
export const installedModules: readonly AnyModule[] = [];

/**
 * Validates every manifest before anything is served (KO-002): an invalid manifest or a missing required module
 * stops the API with the list of issues. `enabled` defaults to every installed module.
 */
export function loadModules(
  modules: readonly AnyModule[] = installedModules,
  enabled?: Iterable<string>,
): ValidatedModules {
  return validateModules(modules, enabled === undefined ? {} : { enabled });
}
