import { isModuleEnabled, previewModulesOf } from "@koklo/contract";
import { framing, framingMessages } from "@koklo/framing";
import { functional, functionalMessages } from "@koklo/functional";
import { idea, ideaMessages } from "@koklo/idea";
import {
  type AnyModule,
  CORE_PERMISSIONS,
  type MessageCatalog,
  SHIPPED_SPACE_TEMPLATES,
  validateModules,
} from "@koklo/kit";
import { team, teamMessages } from "@koklo/team";

/** The modules this worker runs the subscribers of: the same list as the API's (`apps/api/src/modules.ts`). */
export const installedModules: readonly AnyModule[] = [idea, framing, functional, team];

/** The message catalogs of those modules (`<camelId>Messages`), for the emails they send with `ctx.mail` (KO-108). */
export const installedMessages: readonly MessageCatalog[] = [
  ideaMessages,
  framingMessages,
  functionalMessages,
  teamMessages,
];

/** An invalid manifest stops the worker with the list of issues, like the API. */
export function loadModules(
  modules: readonly AnyModule[] = installedModules,
  preview: readonly string[] = previewModulesOf(process.env.KOKLO_PREVIEW_MODULES),
): readonly AnyModule[] {
  return validateModules(modules, {
    enabled: modules.map((module) => module.id).filter((id) => isModuleEnabled(id, preview)),
    corePermissions: CORE_PERMISSIONS,
    templates: SHIPPED_SPACE_TEMPLATES,
  }).modules;
}
