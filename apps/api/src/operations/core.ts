import { coreOperationSpecs, type SearchGroup } from "@koklo/contract";
import type { Database } from "@koklo/db";
import {
  type AnyModule,
  type AnyOperation,
  defineOperation,
  Forbidden,
  NotFound,
  type OperationContext,
  type SearchOutput,
  searchOperationOf,
} from "@koklo/kit";
import { listNotifications, markRead, type Recipient } from "../notifications.ts";

export interface CoreOperationsDeps {
  readonly db: Database;
  /** The enabled modules: search ⌘K asks those that declare a `search` operation. */
  readonly modules: readonly AnyModule[];
}

/** Whose bell: the person who calls, in her active organization. */
function recipientOf(ctx: OperationContext): Recipient {
  if (ctx.actor.kind === "system") throw new Error("Notifications belong to a person.");
  return { userId: ctx.actor.userId, organizationId: ctx.organizationId };
}

/** A module may refuse (permission, module off in the space) or fail: search ⌘K goes on without it. */
const isRefusal = (error: unknown) => error instanceof Forbidden || error instanceof NotFound;

/**
 * The core's operations (KO-011), served through the operations registry like modules' operations (ADR 0005). They
 * read core tables (`core_notifications`), which modules' scoped `ctx.db` does not reach, so they get the database
 * here; each one only touches the calling person's rows.
 */
export function coreOperations(deps: CoreOperationsDeps): readonly AnyOperation[] {
  const { db } = deps;
  const searchIds = deps.modules.flatMap((module) => searchOperationOf(module)?.id ?? []);

  const list = defineOperation({
    ...coreOperationSpecs.notificationsList,
    run: ({ input, ctx }) => listNotifications(db, recipientOf(ctx), input),
  });

  const markSome = defineOperation({
    ...coreOperationSpecs.notificationsMarkRead,
    run: async ({ input, ctx }) => ({ unread: await markRead(db, recipientOf(ctx), input.ids) }),
    log: () => ({ key: "kit.log.notificationsRead" }),
  });

  const markAll = defineOperation({
    ...coreOperationSpecs.notificationsMarkAllRead,
    run: async ({ ctx }) => ({ unread: await markRead(db, recipientOf(ctx), undefined) }),
    log: () => ({ key: "kit.log.notificationsAllRead" }),
  });

  /**
   * Search ⌘K: each module's `<module>.search`, called through the same pipeline (`ctx.call`), so each one checks its
   * own permission on the project open on the desktop. One group per module that answers with results.
   */
  const search = defineOperation({
    ...coreOperationSpecs.searchQuery,
    async run({ input, ctx }) {
      const groups = await Promise.all(
        searchIds.map(async (id): Promise<SearchGroup | undefined> => {
          try {
            const output = await ctx.call<SearchOutput>(id, {
              query: input.query,
              projectId: input.projectId,
            });
            return {
              module: id.slice(0, id.indexOf(".")),
              items: output.items.map((item) => ({
                id: item.id,
                title: item.title,
                detail: item.detail
                  ? { key: item.detail.key, params: item.detail.params ?? {} }
                  : null,
                app: item.app,
                path: item.path ?? "/",
              })),
            };
          } catch (error) {
            if (!isRefusal(error)) {
              ctx.log.error("search failed", { operation: id, error: String(error) });
            }
            return undefined;
          }
        }),
      );
      return {
        groups: groups.filter(
          (group): group is SearchGroup => group !== undefined && group.items.length > 0,
        ),
      };
    },
  });

  return [list, markSome, markAll, search];
}
