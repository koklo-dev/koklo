import { randomUUID } from "node:crypto";
import { coreOperationSpecs, INVITATION_VALID_DAYS, type ProjectClient } from "@koklo/contract";
import {
  coreRoleGrants,
  coreShares,
  coreSpaces,
  invitations,
  members,
  projectClientInvitations,
  projects,
  users,
} from "@koklo/db";
import { notifyPerson } from "@koklo/events";
import {
  type AnyOperation,
  Conflict,
  clientSpace,
  defineOperation,
  Forbidden,
  NotFound,
  type OperationContext,
} from "@koklo/kit";
import { and, asc, eq, inArray, or, sql } from "drizzle-orm";
import { inviterManagesProject } from "../inviter-standing.ts";
import { kitMessage } from "../messages.ts";
import {
  clientSpaceOf,
  companyNameOf,
  releaseEmptySoloSpaces,
  shareProject,
  soloClientSpaceOf,
} from "../spaces.ts";
import { executorOf } from "./context.ts";
import {
  callerOf,
  emailOf,
  type InvitationOperationsDeps,
  invitationMailing,
  lockTeam,
  roleOfCaller,
  senderOf,
  waitingAmong,
} from "./team-invitations.ts";

const DAY_MS = 86_400_000;

/** The role a client holds in her Client space, from the role of her invitation and back. */
const SPACE_ROLE_OF = { client: "client", business: "viewer" } as const;
const INVITED_ROLE_OF: Readonly<Record<string, "client" | "business">> = {
  client: "client",
  viewer: "business",
};

type Db = ReturnType<typeof executorOf>;

/** The project of the organization the caller manages, under the team's lock; refused for a caller who may not manage it. */
async function lockedProject(ctx: OperationContext, projectId: string) {
  const db = executorOf(ctx);
  const callerId = callerOf(ctx);
  await lockTeam(ctx);
  if (!inviterManagesProject(await roleOfCaller(ctx, callerId))) {
    throw new Forbidden({ message: "project.manage refused" });
  }
  const [project] = await db
    .select({ id: projects.id, spaceId: projects.spaceId, name: projects.name })
    .from(projects)
    .where(and(eq(projects.id, projectId), eq(projects.organizationId, ctx.organizationId)));
  if (!project) throw new NotFound({ key: "kit.error.notFound" });
  return { callerId, project };
}

/**
 * A person already in the organization on the client side (her role is `client` or `business`): her address, her id and
 * the Client spaces she holds a grant in, the company ones and her own, never the unnamed space of the legacy `client` role
 * (it holds people of other companies).
 */
async function clientSideMember(db: Db, organizationId: string, email: string) {
  const [row] = await db
    .select({ id: users.id, name: users.name, role: members.role })
    .from(members)
    .innerJoin(users, eq(users.id, members.userId))
    .where(and(eq(members.organizationId, organizationId), eq(sql`lower(${users.email})`, email)));
  if (!row) return undefined;
  const grants = await db
    .select({
      spaceId: coreRoleGrants.scopeId,
      role: coreRoleGrants.role,
      name: coreSpaces.name,
      createdAt: coreRoleGrants.createdAt,
    })
    .from(coreRoleGrants)
    .innerJoin(coreSpaces, sql`${coreSpaces.id}::text = ${coreRoleGrants.scopeId}`)
    .where(
      and(
        eq(coreRoleGrants.organizationId, organizationId),
        eq(coreRoleGrants.userId, row.id),
        eq(coreRoleGrants.scope, "space"),
        eq(coreSpaces.template, clientSpace.id),
        inArray(coreRoleGrants.role, ["client", "viewer"]),
        or(eq(coreSpaces.solo, true), sql`${coreSpaces.name} is not null`),
      ),
    )
    .orderBy(asc(coreRoleGrants.createdAt), asc(coreRoleGrants.id));
  return { ...row, grants };
}

/**
 * `project-info.inviteClient` (KO-304): invites a person of a client company to one project. Her company's space is
 * resolved now (the one that exists, else a new one, ADR 0006; a person with no company gets an unnamed space of her own)
 * and kept on the invitation, but **nothing is shared and nothing is granted until she accepts**: the acceptance
 * (KO-303) writes her grant and shares the project with that space. A canceled, expired or unanswered invitation, or one
 * written with a mistyped company, shows the project to nobody. The screen never names the space.
 *
 * The role lives on the space, not on the project: a Viewer of company X is a Viewer on every project shared with X, and
 * the people of one company who already hold a role there see each project shared with it from the moment she accepts.
 *
 * A person who is already in the organization on the client side (a second project for the same company) is not
 * invited again: the project is shared with the space she already holds, she is told in her bell, and no email goes. An
 * address of the agency is refused. Her role stays the one she has in her space; the role asked here applies to a person
 * who has none.
 *
 * It takes the team's lock, as every invitation does, so an address cannot be invited twice at once and the inviter
 * cannot be demoted between the check and the write. It sends an email (or shares a project), so it is `irreversible` (an
 * agent asks the person first) and an invitation spends the same two mail budgets as `team.invite`.
 */
export function projectClientOperations(deps: InvitationOperationsDeps): readonly AnyOperation[] {
  const { spendMail, announce } = invitationMailing(deps);

  /** The person is on the client side already: the project is shared with her space and she is told, without an email. */
  async function shareWithMember(
    ctx: OperationContext,
    callerId: string,
    project: { id: string; spaceId: string; name: string },
    person: NonNullable<Awaited<ReturnType<typeof clientSideMember>>>,
    input: {
      name: string;
      email: string;
      company?: string | undefined;
      role: "client" | "business";
    },
  ): Promise<ProjectClient> {
    const db = executorOf(ctx);
    const shared = await db
      .select({ toSpaceId: coreShares.toSpaceId })
      .from(coreShares)
      .where(
        and(
          eq(coreShares.organizationId, ctx.organizationId),
          eq(coreShares.resourceKind, "project"),
          eq(coreShares.resourceId, project.id),
        ),
      );
    const sharedWith = new Set(shared.map((row) => row.toSpaceId));
    if (person.grants.some((grant) => sharedWith.has(grant.spaceId))) {
      throw new Conflict({ key: "kit.error.clientAlreadyMember", params: { email: input.email } });
    }
    let grant = person.grants[0];
    let space: { id: string; name: string | null };
    if (grant) {
      space = { id: grant.spaceId, name: grant.name };
    } else {
      const company = input.company ? companyNameOf(input.company) : "";
      const made = company
        ? await clientSpaceOf(db, ctx.organizationId, company)
        : await soloClientSpaceOf(db, ctx.organizationId);
      space = { id: made.id, name: made.name };
      const role = SPACE_ROLE_OF[input.role];
      const [written] = await db
        .insert(coreRoleGrants)
        .values({
          organizationId: ctx.organizationId,
          userId: person.id,
          scope: "space",
          scopeId: made.id,
          role,
        })
        .onConflictDoNothing()
        .returning({ createdAt: coreRoleGrants.createdAt });
      grant = {
        spaceId: made.id,
        role,
        name: made.name,
        createdAt: written?.createdAt ?? new Date(),
      };
    }
    await shareProject(db, {
      organizationId: ctx.organizationId,
      projectId: project.id,
      fromSpaceId: project.spaceId,
      toSpaceId: space.id,
      by: callerId,
    });
    const sender = await senderOf(ctx, callerId);
    await notifyPerson(db, {
      organizationId: ctx.organizationId,
      userId: person.id,
      projectId: project.id,
      app: "features",
      message: {
        key: "kit.notification.projectShared",
        params: { person: sender.inviter, project: project.name },
      },
      detail: { key: "kit.notification.detail.project" },
    });
    return {
      name: person.name.trim() || input.name,
      email: input.email,
      state: "joined",
      at: grant.createdAt.toISOString(),
      company: space.name,
      role: INVITED_ROLE_OF[grant.role] ?? null,
      invitationId: null,
    };
  }

  const inviteClient = defineOperation({
    ...coreOperationSpecs.projectInfoInviteClient,
    async run({ input, ctx }) {
      const db = executorOf(ctx);
      // A token limited to one space cannot make a space, nor share the project beyond its own.
      const { callerId, project } = await lockedProject(ctx, input.projectId);
      const email = emailOf(input.email);
      const company = input.company ? companyNameOf(input.company) : "";
      const member = await clientSideMember(db, ctx.organizationId, email);
      if (member) {
        if (member.role !== "client" && member.role !== "business") {
          throw new Conflict({ key: "kit.error.clientAlreadyMember", params: { email } });
        }
        return shareWithMember(ctx, callerId, project, member, {
          name: input.name,
          email,
          company,
          role: input.role,
        });
      }
      const waiting = await waitingAmong(ctx, [email]);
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
      await releaseEmptySoloSpaces(db, ctx.organizationId);
      // Her company's space is the one every person of that company joins, whatever the project; a person with no
      // company gets an unnamed space of her own. It is only resolved here: the project is shared when she accepts.
      const space = company
        ? await clientSpaceOf(db, ctx.organizationId, company)
        : await soloClientSpaceOf(db, ctx.organizationId);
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
        company: company || null,
        clientSpaceId: space.id,
      });
      await announce(ctx, await senderOf(ctx, callerId), { ...row, project: project.name });
      return {
        name: input.name,
        email,
        state: "invited" as const,
        at: null,
        company: company || null,
        role: input.role,
        invitationId: row.id,
      };
    },
    // Neither the name nor the address goes in the log: erasing a person must find all she is in (KO-027).
    log: () => kitMessage("kit.log.clientInvited", {}),
  });

  const cancelClientInvitation = defineOperation({
    ...coreOperationSpecs.projectInfoCancelClientInvitation,
    async run({ input, ctx }) {
      const db = executorOf(ctx);
      await lockedProject(ctx, input.projectId);
      const [row] = await db
        .select({ id: invitations.id })
        .from(projectClientInvitations)
        .innerJoin(invitations, eq(invitations.id, projectClientInvitations.invitationId))
        .where(
          and(
            eq(projectClientInvitations.invitationId, input.invitationId),
            eq(projectClientInvitations.projectId, input.projectId),
            eq(invitations.organizationId, ctx.organizationId),
            eq(invitations.status, "pending"),
          ),
        )
        .for("update");
      if (!row) throw new NotFound({ key: "kit.error.notFound" });
      await db.update(invitations).set({ status: "canceled" }).where(eq(invitations.id, row.id));
      await releaseEmptySoloSpaces(db, ctx.organizationId);
      return { invitationId: row.id };
    },
    log: () => kitMessage("kit.log.clientInvitationCanceled", {}),
  });

  const removeClient = defineOperation({
    ...coreOperationSpecs.projectInfoRemoveClient,
    async run({ input, ctx }) {
      const db = executorOf(ctx);
      const { project } = await lockedProject(ctx, input.projectId);
      const email = emailOf(input.email);
      const [person] = await db
        .select({ id: users.id, role: members.role })
        .from(members)
        .innerJoin(users, eq(users.id, members.userId))
        .where(
          and(
            eq(members.organizationId, ctx.organizationId),
            eq(sql`lower(${users.email})`, email),
          ),
        );
      // Only the client side: an agency member is removed from the Team app, never from here.
      if (!person || (person.role !== "client" && person.role !== "business")) {
        throw new NotFound({ key: "kit.error.notFound" });
      }
      const spaces = db
        .select({ id: sql<string>`${coreShares.toSpaceId}::text` })
        .from(coreShares)
        .where(
          and(
            eq(coreShares.organizationId, ctx.organizationId),
            eq(coreShares.resourceKind, "project"),
            eq(coreShares.resourceId, project.id),
          ),
        );
      // The role lives on the space: taking it back ends her access to every project shared with her company's space.
      const revoked = await db
        .delete(coreRoleGrants)
        .where(
          and(
            eq(coreRoleGrants.organizationId, ctx.organizationId),
            eq(coreRoleGrants.userId, person.id),
            eq(coreRoleGrants.scope, "space"),
            inArray(coreRoleGrants.scopeId, spaces),
            inArray(coreRoleGrants.role, ["client", "viewer"]),
          ),
        )
        .returning({ id: coreRoleGrants.id });
      if (revoked.length === 0) throw new NotFound({ key: "kit.error.notFound" });
      await releaseEmptySoloSpaces(db, ctx.organizationId);
      return { email };
    },
    log: () => kitMessage("kit.log.clientRemoved", {}),
  });

  return [inviteClient, cancelClientInvitation, removeClient];
}
