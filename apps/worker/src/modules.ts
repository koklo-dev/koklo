import { idea, ideaMessages } from "@koklo/idea";
import {
  type AnyModule,
  CORE_PERMISSIONS,
  type MessageCatalog,
  SHIPPED_SPACE_TEMPLATES,
  validateModules,
} from "@koklo/kit";

/** The modules this worker runs the subscribers of: the same list as the API's (`apps/api/src/modules.ts`). */
export const installedModules: readonly AnyModule[] = [idea];

/** The message catalogs of those modules (`<camelId>Messages`), for the emails they send with `ctx.mail` (KO-108). */
export const installedMessages: readonly MessageCatalog[] = [ideaMessages];

/** An invalid manifest stops the worker with the list of issues, like the API. */
export function loadModules(
  modules: readonly AnyModule[] = installedModules,
): readonly AnyModule[] {
  return validateModules(modules, {
    corePermissions: CORE_PERMISSIONS,
    templates: SHIPPED_SPACE_TEMPLATES,
  }).modules;
}
