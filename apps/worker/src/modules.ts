import {
  type AnyModule,
  CORE_PERMISSIONS,
  SHIPPED_SPACE_TEMPLATES,
  validateModules,
} from "@koklo/kit";

/** The modules this worker runs the subscribers of: the same list as the API's (`apps/api/src/modules.ts`). */
export const installedModules: readonly AnyModule[] = [];

/** An invalid manifest stops the worker with the list of issues, like the API. */
export function loadModules(
  modules: readonly AnyModule[] = installedModules,
): readonly AnyModule[] {
  return validateModules(modules, {
    corePermissions: CORE_PERMISSIONS,
    templates: SHIPPED_SPACE_TEMPLATES,
  }).modules;
}
