import { architecture } from "@koklo/architecture";
import { isModuleEnabled, previewModulesOf } from "@koklo/contract";
import { data } from "@koklo/data";
import { design } from "@koklo/design";
import { framing } from "@koklo/framing";
import { functional } from "@koklo/functional";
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
import { mockups } from "@koklo/mockups";
import { review } from "@koklo/review";
import { team } from "@koklo/team";
import { technical } from "@koklo/technical";
import { tickets } from "@koklo/tickets";
import { versions } from "@koklo/versions";

/** The modules this API serves. Empty until the first module is written with the Kit. */
export const installedModules: readonly AnyModule[] = [
  idea,
  framing,
  functional,
  review,
  versions,
  design,
  mockups,
  data,
  technical,
  architecture,
  tickets,
  team,
];

/**
 * The modules this instance enables: all of them, except the preview modules `KOKLO_PREVIEW_MODULES` does not list
 * (KO-401). A disabled module serves no operation on any door and shows no app; its migrations run all the same.
 */
export function enabledModuleIds(
  modules: readonly AnyModule[] = installedModules,
  preview: readonly string[] = previewModulesOf(process.env.KOKLO_PREVIEW_MODULES),
): string[] {
  return modules.map((module) => module.id).filter((id) => isModuleEnabled(id, preview));
}

/**
 * Validates every manifest before anything is served (KO-002): an invalid manifest or a missing required module
 * stops the API with the list of issues. `enabled` defaults to every given module; the API passes the ones this
 * instance enables (`enabledModuleIds`).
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
