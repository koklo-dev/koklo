import { coreOperationSpecs, type SearchGroup } from "@koklo/contract";
import { type Database, members, organizations, sessions, users } from "@koklo/db";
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
import { and, eq, gt } from "drizzle-orm";
import { listActivity } from "../activity.ts";
import type { Limits } from "../limits/config.ts";
import type { RateLimitStore } from "../limits/rate-limit-store.ts";
import { kitMessage } from "../messages.ts";
import { listNotifications, markRead, type Recipient } from "../notifications.ts";
import { executorOf, sessionIdOf } from "./context.ts";
import { organizationOperations } from "./organizations.ts";
import { projectClientOperations } from "./project-clients.ts";
import { teamOperations } from "./team.ts";
import { acceptanceOperations } from "./team-acceptance.ts";
import { invitationOperations } from "./team-invitations.ts";

export interface CoreOperationsDeps {
  readonly db: Database;
  /** The enabled modules: search ⌘K asks those that declare a `search` operation. */
  readonly modules: readonly AnyModule[];
  /** The address people reach Koklo at: invitation links are built on it. */
  readonly publicUrl: string;
  /** Counters and limits of the invitation emails (KO-026). */
  readonly rateLimits: RateLimitStore;
  readonly limits: Limits;
}

/** Whose bell: the person who calls, in her active organization. */
function recipientOf(ctx: OperationContext): Recipient {
  if (ctx.actor.kind === "system") throw new Error("Notifications belong to a person.");
  return { userId: ctx.actor.userId, organizationId: ctx.organizationId };
}

/** The person the caller is, or acts for: an agent over MCP or the Koklo agent sets its person's preferences. */
function personIdOf(ctx: OperationContext): string {
  if (ctx.actor.kind === "system") throw new Error("Preferences belong to a person.");
  return ctx.actor.userId;
}

/**
 * The person's language, format region and time zone (ADR 0007, KO-022): what onboarding confirms (KO-110) and
 * Settings changes. From then on they win over the organization's defaults and the browser's, on every door.
 */
const setPreferences = defineOperation({
  ...coreOperationSpecs.accountSetPreferences,
  async run({ input, ctx }) {
    const changes = {
      locale: input.locale,
      timeZone: input.timeZone,
      timeZoneAutomatic: input.timeZoneAutomatic ?? true,
      ...(input.formatRegion === undefined ? {} : { formatRegion: input.formatRegion }),
      updatedAt: new Date(),
    };
    const [saved] = await executorOf(ctx)
      .update(users)
      .set(changes)
      .where(eq(users.id, personIdOf(ctx)))
      .returning({
        locale: users.locale,
        formatRegion: users.formatRegion,
        timeZone: users.timeZone,
        timeZoneAutomatic: users.timeZoneAutomatic,
      });
    if (!saved) throw new NotFound({ message: "The person does not exist any more" });
    return {
      locale: input.locale,
      timeZone: input.timeZone,
      timeZoneAutomatic: saved.timeZoneAutomatic,
      formatRegion: saved.formatRegion,
    };
  },
  log: ({ output }) =>
    kitMessage("kit.log.preferencesSet", { locale: output.locale, timeZone: output.timeZone }),
});

/**
 * The organization the person works in, among those she belongs to (KO-102): remembered on the session the call comes
 * from, and only on that one (another browser she is signed in on keeps its own), so the next call on the screen picks it
 * up. A call that comes from no browser session (a local agent over MCP) changes none: its token already has its
 * organization. The membership is marked as opened now, for the pick's "opened yesterday". Membership, role and token
 * are checked before `run` (`pickedOrganization`). Not in the activity log: picking an organization after each sign-in
 * is not something its people need to read.
 */
const setActiveOrganization = defineOperation({
  ...coreOperationSpecs.teamSetActiveOrganization,
  async run({ ctx }) {
    const sessionId = sessionIdOf(ctx);
    if (sessionId) {
      const executor = executorOf(ctx);
      const now = new Date();
      await executor
        .update(sessions)
        .set({ activeOrganizationId: ctx.organizationId })
        .where(
          and(
            eq(sessions.id, sessionId),
            eq(sessions.userId, personIdOf(ctx)),
            gt(sessions.expiresAt, now),
          ),
        );
      await executor
        .update(members)
        .set({ lastOpenedAt: now })
        .where(
          and(eq(members.organizationId, ctx.organizationId), eq(members.userId, personIdOf(ctx))),
        );
    }
    return { activeOrganizationId: ctx.organizationId };
  },
});

/** The organization's defaults, for its people who have not chosen yet (Owner and Admin, `organization.manage`). */
const setDefaults = defineOperation({
  ...coreOperationSpecs.organizationSetDefaults,
  async run({ input, ctx }) {
    const { defaultLocale, defaultTimeZone } = input;
    await executorOf(ctx)
      .update(organizations)
      .set({ defaultLocale, defaultTimeZone })
      .where(eq(organizations.id, ctx.organizationId));
    return { defaultLocale, defaultTimeZone };
  },
  log: ({ output }) =>
    kitMessage("kit.log.organizationDefaultsSet", {
      locale: output.defaultLocale,
      timeZone: output.defaultTimeZone,
    }),
});

/** A project's log, rendered for the reader (KO-024); `team.members` on `projectId` is checked before `run`: the log is the agency's. */
const activityList = (db: Database) =>
  defineOperation({
    ...coreOperationSpecs.activityList,
    run: ({ input, ctx }) =>
      listActivity(
        db,
        { organizationId: ctx.organizationId, projectId: input.projectId },
        input,
        ctx,
      ),
  });

/** A module may refuse (permission, module off in the space) or fail: search ⌘K goes on without it. */
const isRefusal = (error: unknown) => error instanceof Forbidden || error instanceof NotFound;

/**
 * The core's operations (KO-011, KO-022, KO-024), served through the operations registry like modules' operations
 * (ADR 0005). They read core tables (`core_notifications`, `core_activity`), which modules' scoped `ctx.db` does not
 * reach, so they get the database here; each one only touches the calling person's rows, or a project's log once
 * `project.read` was checked on it.
 */
export function coreOperations(deps: CoreOperationsDeps): readonly AnyOperation[] {
  const { db } = deps;
  const searchIds = deps.modules.flatMap((module) => searchOperationOf(module)?.id ?? []);

  const list = defineOperation({
    ...coreOperationSpecs.notificationsList,
    run: ({ input, ctx }) => listNotifications(db, recipientOf(ctx), input, ctx.t),
  });

  const markSome = defineOperation({
    ...coreOperationSpecs.notificationsMarkRead,
    run: async ({ input, ctx }) => ({ unread: await markRead(db, recipientOf(ctx), input.ids) }),
    log: () => kitMessage("kit.log.notificationsRead"),
  });

  const markAll = defineOperation({
    ...coreOperationSpecs.notificationsMarkAllRead,
    run: async ({ ctx }) => ({ unread: await markRead(db, recipientOf(ctx), undefined) }),
    log: () => kitMessage("kit.log.notificationsAllRead"),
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

  const invitationDeps = {
    publicUrl: deps.publicUrl,
    rateLimits: deps.rateLimits,
    limits: deps.limits,
  };

  return [
    list,
    markSome,
    markAll,
    activityList(db),
    search,
    setPreferences,
    setDefaults,
    setActiveOrganization,
    ...organizationOperations,
    ...teamOperations,
    ...acceptanceOperations,
    ...invitationOperations(invitationDeps),
    ...projectClientOperations(invitationDeps),
  ];
}
