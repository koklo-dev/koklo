import { idea } from "@koklo/idea";
import {
  type AccessPolicy,
  type AnyModule,
  CORE_PERMISSIONS,
  createAccessPolicy,
  SHIPPED_SPACE_TEMPLATES,
  type ValidatedModules,
  validateModules,
} from "@koklo/kit";
import { team } from "@koklo/team";

/** The modules this API serves. Empty until the first module is written with the Kit. */
export const installedModules: readonly AnyModule[] = [idea, team];

/**
 * Validates every manifest before anything is served (KO-002): an invalid manifest or a missing required module
 * stops the API with the list of issues. `enabled` defaults to every installed module.
 */
export function loadModules(
  modules: readonly AnyModule[] = installedModules,
  enabled?: Iterable<string>,
): ValidatedModules {
  const options = { corePermissions: CORE_PERMISSIONS, templates: SHIPPED_SPACE_TEMPLATES };
  return validateModules(modules, enabled === undefined ? options : { ...options, enabled });
}

/** Roles, templates and permissions of this API (ADR 0006), read by `can`. */
export function accessPolicyOf(modules: readonly AnyModule[] = installedModules): AccessPolicy {
  return createAccessPolicy({ modules });
}
