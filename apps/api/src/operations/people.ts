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
  access: Pick<Access, "can">,
  resource: AccessResource,
): KitPeople {
  const organizationId = scope.organizationId;
  return {
    async names(userIds) {
      if (userIds.length === 0) return new Map();
      const rows = await executor
        .select({ id: users.id, name: users.name })
        .from(users)
        .innerJoin(
          members,
          and(eq(members.userId, users.id), eq(members.organizationId, organizationId)),
        )
        .where(inArray(users.id, [...new Set(userIds)]));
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
      const actorId = scope.actor.kind === "system" ? null : scope.actor.userId;
      let recipients: string[];
      if ("holding" in notice.to) {
        const everyone = await executor
          .select({ userId: members.userId })
          .from(members)
          .where(eq(members.organizationId, organizationId));
        recipients = [];
        for (const { userId } of everyone) {
          if (userId === actorId) continue;
          if (await access.can({ kind: "person", userId }, notice.to.holding, resource)) {
            recipients.push(userId);
          }
        }
      } else {
        const wanted = notice.to.userIds.filter((id) => id !== actorId);
        const found =
          wanted.length === 0
            ? []
            : await executor
                .select({ userId: members.userId })
                .from(members)
                .where(
                  and(eq(members.organizationId, organizationId), inArray(members.userId, wanted)),
                );
        recipients = [...new Set(found.map((row) => row.userId))];
      }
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
