import { type Executor, members, organizations, users } from "@koklo/db";
import { notifyPerson } from "@koklo/events";
import type { KitPeople } from "@koklo/kit";
import { and, eq, inArray } from "drizzle-orm";
import type { Access, AccessResource } from "../access.ts";
import type { CallScope } from "./context.ts";

/**
 * `ctx.people` (KO-307): what a module may know of the people around a call, and the bell. Every query is scoped to the
 * organization of the call, so a module cannot look up a person of another one. The notifications are written on the
 * operation's own executor: a failed operation tells nobody.
 */
export function peopleOf(
  executor: Executor,
  scope: CallScope,
  access: Pick<Access, "holding">,
  resource: AccessResource,
): KitPeople {
  const organizationId = scope.organizationId;
  const actorId = scope.actor.kind === "system" ? null : scope.actor.userId;
  return {
    async names(userIds) {
      const wanted = [...new Set(userIds)];
      if (wanted.length === 0) return new Map();
      // Only people who can read the call's project (and the actor): a name is shown to those who share the project.
      const allowed = new Set(await access.holding("project.read", resource, wanted));
      if (actorId !== null && wanted.includes(actorId)) allowed.add(actorId);
      if (allowed.size === 0) return new Map();
      const rows = await executor
        .select({ id: users.id, name: users.name })
        .from(users)
        .innerJoin(
          members,
          and(eq(members.userId, users.id), eq(members.organizationId, organizationId)),
        )
        .where(inArray(users.id, [...allowed]));
      return new Map(
        rows.flatMap((row) => (row.name.trim() === "" ? [] : [[row.id, row.name.trim()] as const])),
      );
    },
    async organizationName() {
      const [row] = await executor
        .select({ name: organizations.name })
        .from(organizations)
        .where(eq(organizations.id, organizationId));
      return row?.name ?? "";
    },
    async notify(notice) {
      // Everyone told holds the permission on the call's project: a person named by id is checked like the rest.
      const among = "userIds" in notice.to ? notice.to.userIds : undefined;
      if (among !== undefined && among.length === 0) return 0;
      const holders = await access.holding(notice.to.holding, resource, among);
      const recipients = holders.filter((userId) => userId !== actorId);
      for (const userId of recipients) {
        await notifyPerson(executor, {
          organizationId,
          userId,
          spaceId: scope.spaceId,
          projectId: scope.projectId,
          app: notice.app,
          path: notice.path ?? null,
          message: notice.message,
          ...(notice.detail ? { detail: notice.detail } : {}),
        });
      }
      return recipients.length;
    },
  };
}
