import type { SearchGroup } from "@koklo/contract";
import { createKitDatabase, type Executor, projects } from "@koklo/db";
import { eventCatalogOf, performOperation } from "@koklo/events";
import {
  type AnyModule,
  createTranslator,
  FALLBACK_LOCALE,
  type Actor as KitActor,
  kitMessages,
  type OperationContext,
  type SearchResult,
  searchOperationOf,
} from "@koklo/kit";
import { and, eq } from "drizzle-orm";
import { type Access, type AccessResource, createAccess } from "./access.ts";
import type { ApiDeps } from "./deps.ts";
import { accessPolicyOf } from "./modules.ts";

const translator = createTranslator([kitMessages]);

const unavailable = (port: string) => () =>
  Promise.reject(new Error(`ctx.${port} is not available to a search.`));

/** The context of a module's search: a read for the person, `ctx.db` limited to the spaces she can access. */
function searchContext(
  db: Executor,
  actor: KitActor,
  scope: { organizationId: string; projectId: string | null; spaces: ReadonlySet<string> },
): OperationContext {
  return {
    actor,
    organizationId: scope.organizationId,
    spaceId: null,
    projectId: scope.projectId,
    // The person's language arrives with KO-022; results carry message keys the screen renders anyway.
    locale: FALLBACK_LOCALE,
    t: translator.forLocale(FALLBACK_LOCALE),
    db: createKitDatabase(db, {
      organizationId: scope.organizationId,
      spaceId: null,
      spaces: scope.spaces,
    }),
    call: unavailable("call"),
    emit: unavailable("emit"),
    jobs: { enqueue: unavailable("jobs.enqueue") },
    storage: {
      put: unavailable("storage"),
      get: unavailable("storage"),
      delete: unavailable("storage"),
      signedUrl: unavailable("storage"),
    },
    vault: {
      read: unavailable("vault"),
      write: unavailable("vault"),
      delete: unavailable("vault"),
    },
    mail: { send: unavailable("mail") },
    log: {
      debug: () => undefined,
      info: () => undefined,
      warn: (msg, data) => console.warn(JSON.stringify({ level: "warn", msg, ...data })),
      error: (msg, data) => console.error(JSON.stringify({ level: "error", msg, ...data })),
    },
  };
}

const itemOf = (item: SearchResult) => ({
  id: item.id,
  title: item.title,
  detail: item.detail ? { key: item.detail.key, params: item.detail.params ?? {} } : null,
  app: item.app,
  path: item.path,
});

export interface SearchRequest {
  readonly userId: string;
  readonly organizationId: string;
  readonly query: string;
  readonly projectId: string | null;
}

/**
 * Search ⌘K (KO-011): every module that declares a `search` operation and that the person may use answers, one group
 * per module. A module that fails is left out; the others still answer. KO-003 moves this behind the operations
 * registry (`/rpc/<module>/search`), with the same checks.
 */
export async function searchModules(
  deps: ApiDeps,
  request: SearchRequest,
  modules: readonly AnyModule[],
  access: Access = createAccess(deps.db, accessPolicyOf(modules)),
): Promise<SearchGroup[]> {
  const sources = modules.flatMap((module) => {
    const operation = searchOperationOf(module);
    return operation ? [{ module, operation }] : [];
  });
  if (sources.length === 0) return [];
  const { organizationId, projectId } = request;
  if (projectId) {
    const [project] = await deps.db
      .select({ id: projects.id })
      .from(projects)
      .where(and(eq(projects.id, projectId), eq(projects.organizationId, organizationId)));
    if (!project) return [];
  }
  const actor: KitActor = { kind: "person", userId: request.userId };
  const resource: AccessResource = projectId
    ? { type: "project", id: projectId }
    : { type: "organization", id: organizationId };
  const spaces = await access.accessibleSpaceIds(actor, organizationId);
  const runtime = { db: deps.db, catalog: eventCatalogOf(modules) };
  const groups = await Promise.all(
    sources.map(async ({ module, operation }): Promise<SearchGroup | undefined> => {
      if (!(await access.can(actor, operation.permission, resource))) return undefined;
      try {
        const output = (await performOperation(runtime, {
          operation,
          input: { query: request.query, projectId },
          door: "screen",
          contextFor: (db) => searchContext(db, actor, { organizationId, projectId, spaces }),
        })) as { items: SearchResult[] };
        return { module: module.id, items: output.items.map(itemOf) };
      } catch (error) {
        console.error(
          JSON.stringify({
            level: "error",
            msg: "search failed",
            module: module.id,
            error: String(error),
          }),
        );
        return undefined;
      }
    }),
  );
  return groups.filter((group) => group !== undefined && group.items.length > 0) as SearchGroup[];
}
