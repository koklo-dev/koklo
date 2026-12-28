import { isModuleEnabled } from "@koklo/contract";
import type { AnyModule, MessageCatalog } from "@koklo/kit";
import { useEffect, useState } from "react";
import { fetchServerConfig } from "../lib/auth.ts";

/** The modules of the repository the desktop found by itself, and their message catalogs. */
export interface WorkspaceModules {
  readonly modules: readonly AnyModule[];
  readonly catalogs: readonly MessageCatalog[];
}

export const NO_WORKSPACE_MODULES: WorkspaceModules = Object.freeze({ modules: [], catalogs: [] });

const isModule = (value: unknown): value is AnyModule =>
  typeof value === "object" && value !== null && (value as { kind?: unknown }).kind === "module";

/**
 * What `modules/<id>/koklo.module.ts` files export: their modules (`defineModule`) and their catalogs, exported as
 * `<camelId>Messages` (the module template's convention), in the order of the files' paths.
 */
export function workspaceModulesOf(
  files: Readonly<Record<string, Readonly<Record<string, unknown>>>>,
): WorkspaceModules {
  const modules: AnyModule[] = [];
  const catalogs: MessageCatalog[] = [];
  for (const path of Object.keys(files).sort()) {
    for (const [name, value] of Object.entries(files[path] ?? {})) {
      if (isModule(value)) modules.push(value);
      else if (name.endsWith("Messages") && typeof value === "object" && value !== null) {
        catalogs.push(value);
      }
    }
  }
  return { modules, catalogs };
}

/**
 * Every module of the repository is on the desktop with no registration, in development and in the built app: a module
 * made with `pnpm koklo new module <id>` shows up on the next reload (KO-015), and the build bundles each one as its own
 * chunk. The `example` module is the reference the platform tests run against, never a product module. Tests never
 * import them. Which modules a space shows is still the API's call (permissions and `spaces`).
 */
export async function loadWorkspaceModules(): Promise<WorkspaceModules> {
  if (import.meta.env.MODE === "test") return NO_WORKSPACE_MODULES;
  const loaders = import.meta.glob<Record<string, unknown>>([
    "../../../../modules/*/koklo.module.ts",
    "!../../../../modules/example/koklo.module.ts",
  ]);
  const entries = await Promise.all(
    Object.entries(loaders).map(async ([path, load]) => [path, await load()] as const),
  );
  return workspaceModulesOf(Object.fromEntries(entries));
}

/**
 * The modules this instance enables: a preview module shows only when the server lists it (`KOKLO_PREVIEW_MODULES`).
 * The server is asked only when the repository holds one; if it cannot answer, preview modules stay hidden.
 */
export async function enabledWorkspaceModules(
  found: WorkspaceModules,
  previewOf: () => Promise<readonly string[]> = async () =>
    (await fetchServerConfig()).previewModules ?? [],
): Promise<WorkspaceModules> {
  if (found.modules.every((module) => isModuleEnabled(module.id, []))) return found;
  const preview = await previewOf().catch(() => []);
  return {
    modules: found.modules.filter((module) => isModuleEnabled(module.id, preview)),
    catalogs: found.catalogs,
  };
}

/**
 * Publishes the modules found: first those that need no answer from the server, so they are not held back by it, then,
 * once it has answered, the ones this instance enables.
 */
export async function publishWorkspaceModules(
  loading: Promise<WorkspaceModules>,
  publish: (modules: WorkspaceModules) => void,
  previewOf?: () => Promise<readonly string[]>,
): Promise<void> {
  const found = await loading;
  publish(await enabledWorkspaceModules(found, async () => []));
  publish(await enabledWorkspaceModules(found, previewOf));
}

let loading: Promise<WorkspaceModules> | undefined;

/**
 * The workspace modules, once loaded; none until then. `settled` once the server has said which preview modules are on.
 */
export function useWorkspaceModules(): WorkspaceModules & { readonly settled: boolean } {
  const [found, setFound] = useState(NO_WORKSPACE_MODULES);
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    let current = true;
    loading ??= loadWorkspaceModules();
    publishWorkspaceModules(loading, (value) => {
      if (current) setFound(value);
    })
      .then(() => {
        if (current) setSettled(true);
      })
      .catch((error: unknown) =>
        console.error("[koklo] the workspace modules could not load", error),
      );
    return () => {
      current = false;
    };
  }, []);
  return { ...found, settled };
}

/** Whether a module puts an app on the organization's desktop (Team): it is shown there, not inside a project. */
export const isOrganizationModule = (module: AnyModule): boolean =>
  module.apps?.some((app) => app.desktop?.page === "organization") ?? false;
