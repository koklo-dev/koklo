import { randomUUID } from "node:crypto";
import { coreOperationSpecs, INVITATION_VALID_DAYS } from "@koklo/contract";
import { invitations, projectClientInvitations, projects } from "@koklo/db";
import { type AnyOperation, Conflict, defineOperation, Forbidden, NotFound } from "@koklo/kit";
import { and, eq, inArray, sql } from "drizzle-orm";
import { inviterManagesProject } from "../inviter-standing.ts";
import { kitMessage } from "../messages.ts";
import { clientSpaceOf, shareProject } from "../spaces.ts";
import { executorOf } from "./context.ts";
import {
  callerOf,
  emailOf,
  type InvitationOperationsDeps,
  invitationMailing,
  lockTeam,
  membersAmong,
  roleOfCaller,
  senderOf,
  waitingAmong,
} from "./team-invitations.ts";

const DAY_MS = 86_400_000;

/**
 * `project-info.inviteClient` (KO-304): invites a person of a client company to one project. The company becomes a Client
 * space (the one that exists, else a new one, ADR 0006), the project is shared with that space and the invitation carries
 * the role she will hold there: nothing is granted until she accepts it (KO-303's acceptance writes the grant), so a
 * canceled or unanswered invitation gives her nothing. The screen never names the space.
 *
 * It takes the team's lock, as every invitation does, so an address cannot be invited twice at once and the inviter
 * cannot be demoted between the check and the write. It sends an email, so it is `irreversible` (an agent asks the person
 * first) and spends the same two mail budgets as `team.invite`.
 */
export function projectClientOperations(deps: InvitationOperationsDeps): readonly AnyOperation[] {
  const { spendMail, announce } = invitationMailing(deps);

  const inviteClient = defineOperation({
    ...coreOperationSpecs.projectInfoInviteClient,
    async run({ input, ctx }) {
      const db = executorOf(ctx);
      // A token limited to one space cannot make a space, nor share the project beyond its own.
      const callerId = callerOf(ctx);
      await lockTeam(ctx);
      if (!inviterManagesProject(await roleOfCaller(ctx, callerId))) {
        throw new Forbidden({ message: "project.manage refused" });
      }
      const [project] = await db
        .select({ id: projects.id, spaceId: projects.spaceId })
        .from(projects)
        .where(
          and(eq(projects.id, input.projectId), eq(projects.organizationId, ctx.organizationId)),
        );
      if (!project) throw new NotFound({ key: "kit.error.notFound" });
      const email = emailOf(input.email);
      const [inside, waiting] = await Promise.all([
        membersAmong(ctx, [email]),
        waitingAmong(ctx, [email]),
      ]);
      if (inside.has(email)) {
        throw new Conflict({ key: "kit.error.clientAlreadyMember", params: { email } });
      }
      if (waiting.has(email)) {
        throw new Conflict({ key: "kit.error.clientAlreadyInvited", params: { email } });
      }
      await spendMail(ctx, [email]);
      // An old invitation to the same address that nobody accepted in time gives way to the new one.
      await db
        .update(invitations)
        .set({ status: "canceled" })
        .where(
          and(
            eq(invitations.organizationId, ctx.organizationId),
            eq(invitations.status, "pending"),
            inArray(sql`lower(${invitations.email})`, [email]),
          ),
        );
      // Her company's space is the one every person of that company joins, whatever the project; a person with no
      // company gets a space of her own, named by her address, so nobody else lands in it.
      const space = await clientSpaceOf(db, ctx.organizationId, input.company ?? email);
      await shareProject(db, {
        organizationId: ctx.organizationId,
        projectId: project.id,
        fromSpaceId: project.spaceId,
        toSpaceId: space.id,
        by: callerId,
      });
      const expiresAt = new Date(Date.now() + INVITATION_VALID_DAYS * DAY_MS);
      const row = {
        id: randomUUID(),
        organizationId: ctx.organizationId,
        email,
        role: input.role,
        status: "pending",
        expiresAt,
        inviterId: callerId,
      };
      await db.insert(invitations).values(row);
      await db.insert(projectClientInvitations).values({
        invitationId: row.id,
        organizationId: ctx.organizationId,
        projectId: project.id,
        name: input.name,
        company: input.company ?? null,
      });
      await announce(ctx, await senderOf(ctx, callerId), row);
      return {
        name: input.name,
        email,
        state: "invited" as const,
        at: null,
        company: input.company ?? null,
        role: input.role,
        invitationId: row.id,
      };
    },
    // Neither the name nor the address goes in the log: erasing a person must find all she is in (KO-027).
    log: () => kitMessage("kit.log.clientInvited", {}),
  });

  return [inviteClient];
}
