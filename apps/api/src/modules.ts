import { acceptance, acceptanceMessages } from "@koklo/acceptance";
import { agents, agentsMessages } from "@koklo/agents";
import { architecture, architectureMessages } from "@koklo/architecture";
import { isModuleEnabled, previewModulesOf } from "@koklo/contract";
import { data, dataMessages } from "@koklo/data";
import { delivery, deliveryMessages } from "@koklo/delivery";
import { design, designMessages } from "@koklo/design";
import { framing, framingMessages } from "@koklo/framing";
import { functional, functionalMessages } from "@koklo/functional";
import { idea, ideaMessages } from "@koklo/idea";
import {
  type AccessPolicy,
  type AnyModule,
  CORE_PERMISSIONS,
  createAccessPolicy,
  type MessageCatalog,
  SHIPPED_SPACE_TEMPLATES,
  type ValidatedModules,
  validateModules,
} from "@koklo/kit";
import { mockups, mockupsMessages } from "@koklo/mockups";
import { review, reviewMessages } from "@koklo/review";
import { team, teamMessages } from "@koklo/team";
import { technical, technicalMessages } from "@koklo/technical";
import { tickets, ticketsMessages } from "@koklo/tickets";
import { versions, versionsMessages } from "@koklo/versions";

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
  acceptance,
  delivery,
  agents,
  team,
];

/**
 * The message catalogs of those modules (`<camelId>Messages`): what the API writes in a reader's language (a log line, an
 * error over MCP, a module's text read on the server) is found in them, a preview module's included.
 */
export const installedMessages: readonly MessageCatalog[] = [
  ideaMessages,
  framingMessages,
  functionalMessages,
  reviewMessages,
  versionsMessages,
  designMessages,
  mockupsMessages,
  dataMessages,
  technicalMessages,
  architectureMessages,
  ticketsMessages,
  acceptanceMessages,
  deliveryMessages,
  agentsMessages,
  teamMessages,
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
