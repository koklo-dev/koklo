import type { AnyModule, MessageCatalog } from "@koklo/kit";
import { useEffect, useState } from "react";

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
 * In development (`pnpm dev`), every module of the repository is on the desktop with no registration: a module made
 * with `pnpm koklo new module <id>` shows up on the next reload (KO-015). Production builds and tests never import
 * them: the enabled modules will come from the API there.
 */
export async function loadWorkspaceModules(): Promise<WorkspaceModules> {
  if (!import.meta.env.DEV || import.meta.env.MODE === "test") return NO_WORKSPACE_MODULES;
  const loaders = import.meta.glob<Record<string, unknown>>(
    "../../../../modules/*/koklo.module.ts",
  );
  const entries = await Promise.all(
    Object.entries(loaders).map(async ([path, load]) => [path, await load()] as const),
  );
  return workspaceModulesOf(Object.fromEntries(entries));
}

let loading: Promise<WorkspaceModules> | undefined;

/** The workspace modules, once loaded; none until then, and none outside development. */
export function useWorkspaceModules(): WorkspaceModules {
  const [found, setFound] = useState(NO_WORKSPACE_MODULES);
  useEffect(() => {
    let current = true;
    loading ??= loadWorkspaceModules();
    loading.then(
      (value) => {
        if (current) setFound(value);
      },
      (error: unknown) => console.error("[koklo] the workspace modules could not load", error),
    );
    return () => {
      current = false;
    };
  }, []);
  return found;
}
