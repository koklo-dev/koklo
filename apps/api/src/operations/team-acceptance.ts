import { randomUUID } from "node:crypto";
import { coreOperationSpecs, ROLES, type Role } from "@koklo/contract";
import {
  coreRoleGrants,
  invitations,
  members,
  organizations,
  projectClientInvitations,
  projects,
  sessions,
  users,
} from "@koklo/db";
import {
  type AnyOperation,
  Conflict,
  defineOperation,
  Forbidden,
  Invalid,
  NotFound,
  type OperationContext,
} from "@koklo/kit";
import { and, eq, gt, sql } from "drizzle-orm";
import { inviterManagesProject, inviterStands } from "../inviter-standing.ts";
import { kitMessage } from "../messages.ts";
import { clientSpaceOf, grantLegacyRole, shareProject, soloClientSpaceOf } from "../spaces.ts";
import { executorOf, sessionIdOf } from "./context.ts";

const isRole = (value: string | null): value is Role =>
  value !== null && (ROLES as readonly string[]).includes(value);

/** The person at the screen: an agent, a token or the system never accepts nor refuses an invitation for someone. */
function personOf(ctx: OperationContext): string {
  if (ctx.actor.kind !== "person") throw new Forbidden({ key: "kit.error.invitationScreenOnly" });
  return ctx.actor.userId;
}

/**
 * The invitation and the person it is for, read under the team's lock and the row's own, so that what is checked is
 * what is written: `team.invite`, `team.resendInvitation`, `team.cancelInvitation` and `team.removeMember` take the
 * same `team:<organization>` lock, and the row cannot change between the check and the update.
 */
async function lockedInvitation(ctx: OperationContext, invitationId: string) {
  const db = executorOf(ctx);
  const personId = personOf(ctx);
  await db.execute(sql`select pg_advisory_xact_lock(hashtext(${`team:${ctx.organizationId}`}))`);
  const [row] = await db
    .select({
      id: invitations.id,
      email: invitations.email,
      role: invitations.role,
      status: invitations.status,
      expiresAt: invitations.expiresAt,
      inviterId: invitations.inviterId,
    })
    .from(invitations)
    .where(
      and(eq(invitations.id, invitationId), eq(invitations.organizationId, ctx.organizationId)),
    )
    .for("update");
  if (!row) throw new NotFound({ key: "kit.error.notFound" });
  const [person] = await db
    .select({ email: users.email, verified: users.emailVerified })
    .from(users)
    .where(eq(users.id, personId));
  // Only the address the invitation is written for, once the person proved it: signing in by link or with a verified
  // GitHub address does. Any other account, signed in as it may be, is refused whatever the id.
  if (!person || person.email.toLowerCase() !== row.email.toLowerCase()) {
    throw new Forbidden({ key: "kit.error.invitationOtherAddress" });
  }
  if (!person.verified) throw new Forbidden({ key: "kit.error.invitationUnverified" });
  return { row, personId };
}

/** The refusals that say why a link no longer opens a door, from what the row holds now. */
function refuseIfClosed(row: { status: string; expiresAt: Date }): void {
  if (row.status === "accepted") throw new Conflict({ key: "kit.error.invitationAccepted" });
  if (row.status !== "pending") throw new Conflict({ key: "kit.error.invitationClosed" });
  if (row.expiresAt.getTime() <= Date.now()) {
    throw new Conflict({ key: "kit.error.invitationExpired" });
  }
}

/**
 * An invitation speaks for the person who sent it: once she left the organization, or no longer holds `team.manage`
 * (the Owner and Admin roles, ADR 0006), or is no longer an Owner for an invitation to the Owner role, it opens nothing.
 * Read under the team's lock, as the member changes that close her invitations are.
 */
async function refuseIfInviterGone(
  db: ReturnType<typeof executorOf>,
  organizationId: string,
  row: { role: string | null; inviterId: string },
  /** An invitation to a project speaks with `project.manage`, not with `team.manage` (KO-304). */
  toProject: boolean,
): Promise<void> {
  const [inviter] = await db
    .select({ role: members.role })
    .from(members)
    .where(and(eq(members.organizationId, organizationId), eq(members.userId, row.inviterId)));
  const stands = toProject
    ? inviterManagesProject(inviter?.role)
    : inviterStands(row.role, inviter?.role);
  if (!stands) throw new Conflict({ key: "kit.error.invitationInviterGone" });
}

/** The project an invitation is for, with the company she joins (null for an invitation to the team). */
async function projectTargetOf(db: ReturnType<typeof executorOf>, invitationId: string) {
  const [target] = await db
    .select({
      projectId: projectClientInvitations.projectId,
      company: projectClientInvitations.company,
      /** The name the agency gave her; an account made by her first code has none. */
      name: projectClientInvitations.name,
      clientSpaceId: projectClientInvitations.clientSpaceId,
      spaceId: projects.spaceId,
    })
    .from(projectClientInvitations)
    .innerJoin(projects, eq(projects.id, projectClientInvitations.projectId))
    .where(eq(projectClientInvitations.invitationId, invitationId));
  return target;
}

/** The role she holds in her company's Client space: the Client validates, the Viewer (`business`) reads. */
const CLIENT_SPACE_ROLES: Readonly<Record<string, string>> = {
  client: "client",
  business: "viewer",
};

/**
 * An invitation to a project gives her one grant, in the Client space resolved when she was invited (her company's, or one
 * of her own), and only now shares the project with that space: until she accepts, nobody of that company sees it. It never
 * goes through `grantLegacyRole`: that one lands in the organization's first Client space, which holds other companies.
 */
async function joinProject(
  db: ReturnType<typeof executorOf>,
  organizationId: string,
  person: { id: string; email: string; inviterId: string },
  invited: { role: string },
  target: NonNullable<Awaited<ReturnType<typeof projectTargetOf>>>,
): Promise<void> {
  const role = CLIENT_SPACE_ROLES[invited.role];
  if (!role) throw new Invalid({ key: "kit.error.invalidInput" });
  // The space stored with the invitation; a line written before it was stored resolves her company again.
  const spaceId =
    target.clientSpaceId ??
    (target.company
      ? await clientSpaceOf(db, organizationId, target.company)
      : await soloClientSpaceOf(db, organizationId)
    ).id;
  await shareProject(db, {
    organizationId,
    projectId: target.projectId,
    fromSpaceId: target.spaceId,
    toSpaceId: spaceId,
    by: person.inviterId,
  });
  await db
    .insert(coreRoleGrants)
    .values({ organizationId, userId: person.id, scope: "space", scopeId: spaceId, role })
    .onConflictDoNothing();
}

/**
 * Accepting an invitation (KO-303), as one transaction under the team's lock: the plugin's own route flips `pending`
 * to `accepted` and then creates the member in two steps outside any lock, so it could lose a race against `team.invite`
 * or a cancel for the same address, and leave an accepted invitation without a member. Here the invitation, her
 * address, her membership and the grant are checked and written together; the plugin's route is closed.
 */
const accept = defineOperation({
  ...coreOperationSpecs.teamAcceptInvitation,
  async run({ input, ctx }) {
    const db = executorOf(ctx);
    const { row, personId } = await lockedInvitation(ctx, input.invitationId);
    refuseIfClosed(row);
    if (!isRole(row.role)) throw new Invalid({ key: "kit.error.invalidInput" });
    const target = await projectTargetOf(db, row.id);
    // An invitation for the client side whose project is gone is closed, whatever its row says (the database cancels it too): it must never fall
    // through to the team's client role (the oldest Client space, another company's).
    if (target === undefined && (row.role === "client" || row.role === "business")) {
      throw new Conflict({ key: "kit.error.invitationClosed" });
    }
    await refuseIfInviterGone(db, ctx.organizationId, row, target !== undefined);
    const [already] = await db
      .select({ id: members.id })
      .from(members)
      .where(and(eq(members.organizationId, ctx.organizationId), eq(members.userId, personId)));
    if (already) throw new Conflict({ key: "kit.error.alreadyMember" });
    const now = new Date();
    await db.insert(members).values({
      id: randomUUID(),
      organizationId: ctx.organizationId,
      userId: personId,
      role: row.role,
      lastOpenedAt: now,
    });
    await db.update(invitations).set({ status: "accepted" }).where(eq(invitations.id, row.id));
    if (target) {
      // She signed in with a code and was never asked for a name: the agency's one greets her, but never replaces hers.
      await db
        .update(users)
        .set({ name: target.name })
        .where(and(eq(users.id, personId), sql`btrim(${users.name}) = ''`));
      await joinProject(
        db,
        ctx.organizationId,
        { id: personId, email: row.email, inviterId: row.inviterId },
        { role: row.role },
        target,
      );
    } else {
      await grantLegacyRole(db, {
        organizationId: ctx.organizationId,
        userId: personId,
        role: row.role,
      });
    }
    // The organization she joined is the one her browser session opens on.
    const sessionId = sessionIdOf(ctx);
    if (sessionId) {
      await db
        .update(sessions)
        .set({ activeOrganizationId: ctx.organizationId })
        .where(
          and(
            eq(sessions.id, sessionId),
            eq(sessions.userId, personId),
            gt(sessions.expiresAt, now),
          ),
        );
    }
    const [[organization], [inviter]] = await Promise.all([
      db
        .select({ name: organizations.name })
        .from(organizations)
        .where(eq(organizations.id, ctx.organizationId)),
      db.select({ name: users.name }).from(users).where(eq(users.id, row.inviterId)),
    ]);
    return {
      organizationId: ctx.organizationId,
      organizationName: organization?.name ?? "",
      role: row.role,
      inviter: inviter?.name ?? null,
    };
  },
  log: () => kitMessage("kit.log.invitationAccepted", {}),
});

/** "Refuser l'invitation": the person it is for closes it; the team is not told who refused. */
const decline = defineOperation({
  ...coreOperationSpecs.teamDeclineInvitation,
  async run({ input, ctx }) {
    const { row } = await lockedInvitation(ctx, input.invitationId);
    if (row.status === "accepted") throw new Conflict({ key: "kit.error.invitationAccepted" });
    if (row.status !== "pending") throw new Conflict({ key: "kit.error.invitationClosed" });
    await executorOf(ctx)
      .update(invitations)
      .set({ status: "rejected" })
      .where(eq(invitations.id, row.id));
    return { invitationId: row.id };
  },
  log: () => kitMessage("kit.log.invitationDeclined", {}),
});

/** The operations of the page of an invitation's link (KO-303). */
export const acceptanceOperations: readonly AnyOperation[] = [accept, decline];
