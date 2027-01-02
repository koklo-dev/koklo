import {
  type AssignableRole,
  coreOperationSpecs,
  ROLE_CAPABILITIES,
  ROLES,
  type Role,
  type TeamInvitation,
  type TeamMember,
} from "@koklo/contract";
import {
  coreRoleGrants,
  invitations,
  members,
  organizations,
  projectClientInvitations,
  sessions,
  users,
} from "@koklo/db";
import {
  type AnyOperation,
  Conflict,
  clientSpace,
  defineOperation,
  Forbidden,
  NotFound,
  type OperationContext,
  ORGANIZATION_ROLES,
  permissionMatches,
  productSpace,
  type RoleDefinition,
} from "@koklo/kit";
import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { kitMessage } from "../messages.ts";
import { changeLegacyRole, LEGACY_ROLES, removeMemberAccess } from "../spaces.ts";
import { executorOf, onlySpaceIdOf, spacesOf } from "./context.ts";

/** The roles of the client side: given in a project, never listed in the agency's team (ADR 0006). */
const CLIENT_SIDE: ReadonlySet<string> = new Set(["client", "business"]);

const isRole = (value: string | null): value is Role =>
  value !== null && (ROLES as readonly string[]).includes(value);

const actorIdOf = (ctx: OperationContext): string => {
  if (ctx.actor.kind === "system") throw new Forbidden({ key: "kit.error.noPerson" });
  return ctx.actor.userId;
};

/**
 * The people who work where the call reaches: those with a grant on the organization, or in a space of the call (a
 * token limited to one space reaches that one), as `team.summary` does.
 */
async function peopleReached(ctx: OperationContext): Promise<ReadonlySet<string>> {
  const reached = await spacesOf(ctx);
  const grants = await executorOf(ctx)
    .select({
      userId: coreRoleGrants.userId,
      scope: coreRoleGrants.scope,
      scopeId: coreRoleGrants.scopeId,
    })
    .from(coreRoleGrants)
    .where(eq(coreRoleGrants.organizationId, ctx.organizationId));
  return new Set(
    grants
      .filter((grant) => grant.scope === "organization" || reached.has(grant.scopeId))
      .map((grant) => grant.userId),
  );
}

/** Every member of the agency (not the client side) of the organization, the Owner first, then by arrival. */
export async function agencyMembers(
  ctx: OperationContext,
  /** Only the people who work where the call reaches (the organization, or the spaces of the call). */
  reachedOnly = false,
): Promise<TeamMember[]> {
  const db = executorOf(ctx);
  const here = reachedOnly ? await peopleReached(ctx) : null;
  const you = ctx.actor.kind === "system" ? null : ctx.actor.userId;
  const rows = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      role: members.role,
      lastOpenedAt: members.lastOpenedAt,
      joined: members.createdAt,
    })
    .from(members)
    .innerJoin(users, eq(users.id, members.userId))
    .where(eq(members.organizationId, ctx.organizationId))
    .orderBy(asc(members.createdAt), asc(users.name));
  const people = rows.flatMap((row) =>
    isRole(row.role) && !CLIENT_SIDE.has(row.role) && (here === null || here.has(row.id))
      ? [
          {
            id: row.id,
            name: row.name,
            email: row.email,
            role: row.role,
            lastSeenAt: row.lastOpenedAt ? row.lastOpenedAt.toISOString() : null,
            you: row.id === you,
          },
        ]
      : [],
  );
  return [...people.filter((p) => p.role === "owner"), ...people.filter((p) => p.role !== "owner")];
}

async function invitationsOf(ctx: OperationContext): Promise<TeamInvitation[]> {
  const db = executorOf(ctx);
  const now = Date.now();
  const rows = await db
    .select({
      id: invitations.id,
      email: invitations.email,
      role: invitations.role,
      status: invitations.status,
      expiresAt: invitations.expiresAt,
      invitedBy: users.name,
    })
    .from(invitations)
    // The person who invited may have left since: the invitation stays, without a name.
    .leftJoin(users, eq(users.id, invitations.inviterId))
    // The invitations of clients to a project (KO-304) belong to that project's People page, not to the team's list.
    .leftJoin(projectClientInvitations, eq(projectClientInvitations.invitationId, invitations.id))
    .where(
      and(
        eq(invitations.organizationId, ctx.organizationId),
        isNull(projectClientInvitations.invitationId),
      ),
    )
    .orderBy(asc(invitations.createdAt));
  // An invitation does not keep the day it was accepted: it is the day the person joined, under the same address.
  const arrivals = await db
    .select({ email: users.email, joined: members.createdAt })
    .from(members)
    .innerJoin(users, eq(users.id, members.userId))
    .where(eq(members.organizationId, ctx.organizationId));
  const joinedOn = new Map(arrivals.map((row) => [row.email.toLowerCase(), row.joined]));
  return rows.flatMap((row) => {
    // A canceled or rejected invitation is gone from the list.
    if (row.status !== "pending" && row.status !== "accepted") return [];
    const status =
      row.status === "accepted"
        ? ("accepted" as const)
        : row.expiresAt.getTime() < now
          ? ("expired" as const)
          : ("pending" as const);
    return [
      {
        id: row.id,
        email: row.email,
        role: isRole(row.role) ? row.role : null,
        status,
        expiresAt: row.expiresAt.toISOString(),
        invitedBy: row.invitedBy,
        acceptedAt:
          status === "accepted"
            ? (joinedOn.get(row.email.toLowerCase())?.toISOString() ?? null)
            : null,
      },
    ];
  });
}

const teamMembers = defineOperation({
  ...coreOperationSpecs.teamMembers,
  async run({ ctx }) {
    // `team.members` was checked before the call: the agency's roles hold it, the client side does not. The people
    // shown are those who work where the call reaches; the invitations and the controls are for the managers, on the
    // organization (a token limited to one space manages nothing).
    const canManage = !onlySpaceIdOf(ctx) && (await ctx.can("team.manage"));
    const [people, pending, [organization]] = await Promise.all([
      agencyMembers(ctx, true),
      canManage ? invitationsOf(ctx) : Promise.resolve([]),
      executorOf(ctx)
        .select({ name: organizations.name })
        .from(organizations)
        .where(eq(organizations.id, ctx.organizationId)),
    ]);
    return {
      members: people,
      invitations: pending,
      canManage,
      organizationName: organization?.name ?? "",
    };
  },
});

/** The definition of one of the six roles, as ADR 0006 and the shipped templates give it. */
function definitionOf(role: Role): RoleDefinition | undefined {
  const legacy = LEGACY_ROLES[role];
  return legacy.template
    ? legacy.template.roles.find((candidate) => candidate.id === legacy.role)
    : ORGANIZATION_ROLES.find((candidate) => candidate.id === legacy.role);
}

const appliesTo = (role: Role) =>
  role === "owner" || role === "admin"
    ? ("organization" as const)
    : LEGACY_ROLES[role].template === productSpace
      ? ("space" as const)
      : LEGACY_ROLES[role].template === clientSpace
        ? ("project" as const)
        : ("space" as const);

/** Whether a role gives a permission; `named` leaves out the roles that hold everything through `*`. */
function gives(definition: RoleDefinition, permission: string, named: boolean): boolean {
  const covers = (patterns: readonly string[]) =>
    patterns.some((pattern) => permissionMatches(pattern, permission));
  const granted = named
    ? definition.permissions.filter((pattern) => pattern !== "*")
    : definition.permissions;
  return covers(granted) && !covers(definition.except ?? []);
}

/** Whether one of the six roles gives a permission (`tickets.manage`), as its definition says (KO-909). */
export function roleGives(role: Role, permission: string): boolean {
  const definition = definitionOf(role);
  return definition ? gives(definition, permission, false) : false;
}

const teamRoles = defineOperation({
  ...coreOperationSpecs.teamRoles,
  async run() {
    return {
      roles: ROLES.flatMap((role) => {
        const definition = definitionOf(role);
        if (!definition) return [];
        return [
          {
            id: role,
            appliesTo: appliesTo(role),
            can: ROLE_CAPABILITIES.filter((capability) =>
              gives(definition, capability.permission, "named" in capability),
            ).map((capability) => capability.id),
          },
        ];
      }),
    };
  },
});

/** The member the call is about, among the agency's people; anything else is not found. */
async function targetOf(ctx: OperationContext, userId: string) {
  const people = await agencyMembers(ctx);
  const target = people.find((person) => person.id === userId);
  if (!target) throw new NotFound({ key: "kit.error.notAgencyMember" });
  return { target, people };
}

/**
 * The Owner role is given, taken back and removed by an Owner only, and the organization keeps one: an Admin cannot
 * make themselves an Owner, and the last Owner cannot leave.
 */
function checkOwnerRules(
  caller: TeamMember | undefined,
  people: readonly TeamMember[],
  target: TeamMember,
  newRole: AssignableRole | null,
) {
  const touchesOwner = target.role === "owner" || newRole === "owner";
  if (touchesOwner && caller?.role !== "owner") throw new Forbidden({ key: "kit.error.ownerOnly" });
  const leavesOwner = target.role === "owner" && newRole !== "owner";
  const owners = people.filter((person) => person.role === "owner").length;
  if (leavesOwner && owners <= 1) throw new Conflict({ key: "kit.error.lastOwner" });
}

/**
 * Her pending invitations stop speaking for her when she leaves, or loses the right to invite (`all`), or stops being an
 * Owner (the invitations to the Owner role). Called under the team's lock, as the acceptance reads them.
 */
async function closeInvitationsOf(
  db: ReturnType<typeof executorOf>,
  organizationId: string,
  inviterId: string,
  scope: "all" | "owner",
) {
  await db
    .update(invitations)
    .set({ status: "canceled" })
    .where(
      and(
        eq(invitations.organizationId, organizationId),
        eq(invitations.inviterId, inviterId),
        eq(invitations.status, "pending"),
        scope === "owner" ? eq(invitations.role, "owner") : undefined,
      ),
    );
}

const changeRole = defineOperation({
  ...coreOperationSpecs.teamChangeRole,
  async run({ input, ctx }) {
    const db = executorOf(ctx);
    const callerId = actorIdOf(ctx);
    // The Owner rules count the owners: one lock per organization lines up the changes made together, so two Owners
    // cannot each leave on the strength of the other (held until the end of the transaction).
    await db.execute(sql`select pg_advisory_xact_lock(hashtext(${`team:${ctx.organizationId}`}))`);
    const { target, people } = await targetOf(ctx, input.userId);
    checkOwnerRules(
      people.find((person) => person.id === callerId),
      people,
      target,
      input.role,
    );
    if (target.role !== input.role) {
      await db
        .update(members)
        .set({ role: input.role })
        .where(and(eq(members.organizationId, ctx.organizationId), eq(members.userId, target.id)));
      await changeLegacyRole(db, {
        organizationId: ctx.organizationId,
        userId: target.id,
        from: target.role,
        to: input.role,
      });
      if (input.role !== "owner" && input.role !== "admin") {
        await closeInvitationsOf(db, ctx.organizationId, target.id, "all");
      } else if (input.role !== "owner") {
        await closeInvitationsOf(db, ctx.organizationId, target.id, "owner");
      }
    }
    return { ...target, role: input.role };
  },
  // Names stay out of the log: erasing a person must be able to find all she is in (KO-027).
  log: ({ output }) => kitMessage("kit.log.memberRoleChanged", { role: output.role }),
});

const removeMember = defineOperation({
  ...coreOperationSpecs.teamRemoveMember,
  async run({ input, ctx }) {
    const db = executorOf(ctx);
    const callerId = actorIdOf(ctx);
    // Anyone of the agency may leave; removing someone else is for the managers.
    if (onlySpaceIdOf(ctx) || (input.userId !== callerId && !(await ctx.can("team.manage")))) {
      throw new Forbidden({ message: "team.manage refused" });
    }
    // The Owner rules count the owners: one lock per organization lines up the changes made together, so two Owners
    // cannot each leave on the strength of the other (held until the end of the transaction).
    await db.execute(sql`select pg_advisory_xact_lock(hashtext(${`team:${ctx.organizationId}`}))`);
    const { target, people } = await targetOf(ctx, input.userId);
    checkOwnerRules(
      people.find((person) => person.id === callerId),
      people,
      target,
      null,
    );
    await db
      .delete(members)
      .where(and(eq(members.organizationId, ctx.organizationId), eq(members.userId, target.id)));
    await removeMemberAccess(db, { organizationId: ctx.organizationId, userId: target.id });
    await closeInvitationsOf(db, ctx.organizationId, target.id, "all");
    // Her open sessions stop pointing at an organization she is no longer in.
    await db
      .update(sessions)
      .set({ activeOrganizationId: null })
      .where(
        and(eq(sessions.userId, target.id), eq(sessions.activeOrganizationId, ctx.organizationId)),
      );
    return { userId: target.id, name: target.name };
  },
  log: () => kitMessage("kit.log.memberRemoved", {}),
});

/** The Team app's operations (KO-301): who is in the team and what the roles allow, and the Owner's and Admin's changes. */
export const teamOperations: readonly AnyOperation[] = [
  teamMembers,
  teamRoles,
  changeRole,
  removeMember,
];
