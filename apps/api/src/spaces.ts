import type { Role } from "@koklo/contract";
import {
  coreAgentConfirmations,
  coreAgentTokens,
  coreRoleGrants,
  coreShares,
  coreSpaceModules,
  coreSpaces,
  coreTeamMembers,
  coreTeams,
  type Database,
  type Executor,
} from "@koklo/db";
import { clientSpace, productSpace, type SpaceTemplate } from "@koklo/kit";
import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";

/**
 * Spaces and grants seen from the organization's life (ADR 0006): the Product space created with the organization,
 * and the grants kept in step with the six roles of `members.role`, which the current routes still read.
 */
export type Space = typeof coreSpaces.$inferSelect;

export async function createSpace(
  db: Executor,
  space: {
    organizationId: string;
    template: SpaceTemplate;
    leadId?: string | null;
    name?: string;
    /** A space made for one person with no company (KO-304): see `core_spaces.solo`. */
    solo?: boolean;
    /** A fixed id, for the demo data (KO-016); random otherwise. */
    id?: string;
  },
): Promise<Space> {
  const [row] = await db
    .insert(coreSpaces)
    .values({
      ...(space.id === undefined ? {} : { id: space.id }),
      organizationId: space.organizationId,
      template: space.template.id,
      leadId: space.leadId ?? null,
      name: space.name ?? null,
      solo: space.solo ?? false,
    })
    .returning();
  if (!row) throw new Error("Space not created");
  if (space.template.defaultModules.length > 0) {
    await db.insert(coreSpaceModules).values(
      space.template.defaultModules.map((moduleId) => ({
        spaceId: row.id,
        moduleId,
        organizationId: space.organizationId,
      })),
    );
  }
  return row;
}

/** The organization's first space made from `template`, created (without a lead) if there is none yet. */
export async function defaultSpaceOf(
  db: Executor,
  organizationId: string,
  template: SpaceTemplate,
  leadId: string | null = null,
): Promise<Space> {
  return db.transaction(async (tx) => {
    // Two requests creating the organization's first space at once must not make two of them.
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtext(${`space:${organizationId}:${template.id}`}))`,
    );
    const [existing] = await tx
      .select()
      .from(coreSpaces)
      .where(
        and(
          eq(coreSpaces.organizationId, organizationId),
          eq(coreSpaces.template, template.id),
          // A Client space named for a company, or made for one person, is never the one the legacy `client` role lands in.
          ...(template.id === clientSpace.id
            ? [isNull(coreSpaces.name), eq(coreSpaces.solo, false)]
            : []),
        ),
      )
      .orderBy(asc(coreSpaces.createdAt), asc(coreSpaces.id))
      .limit(1);
    if (existing) return existing;
    return createSpace(tx, { organizationId, template, leadId });
  });
}

/**
 * A company's name as it is shown: Unicode-normalized (NFKC, so "É" typed as one character or as two is the same), without
 * the invisible format characters (zero-width spaces, joiners, direction marks) and on one line.
 */
export const companyNameOf = (company: string) =>
  company
    .normalize("NFKC")
    .replace(/\p{Cf}/gu, "")
    .trim()
    .replace(/\s+/g, " ");

/** A company's name as two people write it: spaces, case, accents' encoding and invisible characters do not make another. */
export const companyKeyOf = (company: string) => companyNameOf(company).toLowerCase();

/**
 * The Client space of a company (KO-304), created when there is none: every person of the same company joins the same
 * one, whichever project they are invited to. A space made for the legacy `client` role has no name, and one made for a
 * person with no company is `solo`: neither is ever taken for a company. Called inside the caller's transaction; the lock
 * keeps two invitations of one company from making two spaces.
 */
export async function clientSpaceOf(
  db: Executor,
  organizationId: string,
  company: string,
): Promise<Space> {
  const name = companyNameOf(company);
  await db.execute(
    sql`select pg_advisory_xact_lock(hashtext(${`client-space:${organizationId}:${companyKeyOf(name)}`}))`,
  );
  // Compared here, not in SQL: the database's lower() depends on its locale and would not fold "É".
  const spaces = await db
    .select()
    .from(coreSpaces)
    .where(
      and(
        eq(coreSpaces.organizationId, organizationId),
        eq(coreSpaces.template, clientSpace.id),
        eq(coreSpaces.solo, false),
      ),
    )
    .orderBy(asc(coreSpaces.createdAt), asc(coreSpaces.id));
  const existing = spaces.find(
    (space) => space.name && companyKeyOf(space.name) === companyKeyOf(name),
  );
  return existing ?? createSpace(db, { organizationId, template: clientSpace, name });
}

/** A Client space for one person with no company: unnamed (never after her address), found again by its id only. */
export const soloClientSpaceOf = (db: Executor, organizationId: string): Promise<Space> =>
  createSpace(db, { organizationId, template: clientSpace, solo: true });

/**
 * Takes away the unnamed spaces made for one person (`solo`) that nobody holds a grant in and no invitation waiting for
 * a person points at: a canceled or expired invitation, or a client taken off a project, leaves nothing behind.
 */
export async function releaseEmptySoloSpaces(db: Executor, organizationId: string): Promise<void> {
  await db.execute(sql`
    delete from core_spaces s
    where s.organization_id = ${organizationId}
      and s.solo
      and not exists (
        select 1 from core_role_grants g
        where g.scope = 'space' and g.scope_id = s.id::text)
      and not exists (
        select 1 from project_client_invitations p
        join invitations i on i.id = p.invitation_id
        where p.client_space_id = s.id and i.status = 'pending')`);
}

/** The project is shared with the space (the Client view), once: sharing it again changes nothing. */
export async function shareProject(
  db: Executor,
  share: {
    organizationId: string;
    projectId: string;
    fromSpaceId: string;
    toSpaceId: string;
    by: string;
  },
): Promise<void> {
  await db
    .insert(coreShares)
    .values({
      organizationId: share.organizationId,
      resourceKind: "project",
      resourceId: share.projectId,
      fromSpaceId: share.fromSpaceId,
      toSpaceId: share.toSpaceId,
      view: "client",
      createdBy: share.by,
    })
    .onConflictDoNothing();
}

/** When an organization is created, its Product space is created and its creator becomes its lead. */
export async function setUpOrganization(
  db: Database,
  organization: { id: string; creatorId: string },
): Promise<Space> {
  const space = await defaultSpaceOf(db, organization.id, productSpace, organization.creatorId);
  if (space.leadId !== null) return space;
  const [led] = await db
    .update(coreSpaces)
    .set({ leadId: organization.creatorId, updatedAt: new Date() })
    .where(and(eq(coreSpaces.id, space.id), isNull(coreSpaces.leadId)))
    .returning();
  return led ?? space;
}

/** Where each of the six legacy roles lands (same mapping as migration `0002_legacy_roles_to_spaces`). */
export const LEGACY_ROLES: Readonly<
  Record<Role, { readonly template: SpaceTemplate | null; readonly role: string }>
> = {
  owner: { template: null, role: "owner" },
  admin: { template: null, role: "admin" },
  dev: { template: productSpace, role: "developer" },
  designer: { template: productSpace, role: "designer" },
  client: { template: clientSpace, role: "client" },
  business: { template: clientSpace, role: "viewer" },
};

function legacyOf(role: string) {
  return Object.hasOwn(LEGACY_ROLES, role) ? LEGACY_ROLES[role as Role] : undefined;
}

type Membership = { organizationId: string; userId: string; role: string };

/** Gives the grant matching a member's legacy role (a member added, an invitation accepted). */
export async function grantLegacyRole(db: Executor, member: Membership): Promise<void> {
  const legacy = legacyOf(member.role);
  if (!legacy) return;
  const scopeId = legacy.template
    ? (await defaultSpaceOf(db, member.organizationId, legacy.template)).id
    : member.organizationId;
  await db
    .insert(coreRoleGrants)
    .values({
      organizationId: member.organizationId,
      userId: member.userId,
      scope: legacy.template ? "space" : "organization",
      scopeId,
      role: legacy.role,
    })
    .onConflictDoNothing();
}

/** Takes back the grant matching a legacy role the member no longer holds; other grants are kept. */
export async function revokeLegacyRole(db: Executor, member: Membership): Promise<void> {
  const legacy = legacyOf(member.role);
  if (!legacy) return;
  const scopes = legacy.template
    ? (
        await db
          .select({ id: coreSpaces.id })
          .from(coreSpaces)
          .where(
            and(
              eq(coreSpaces.organizationId, member.organizationId),
              eq(coreSpaces.template, legacy.template.id),
            ),
          )
      ).map((space) => space.id)
    : [member.organizationId];
  if (scopes.length === 0) return;
  await db
    .delete(coreRoleGrants)
    .where(
      and(
        eq(coreRoleGrants.organizationId, member.organizationId),
        eq(coreRoleGrants.userId, member.userId),
        eq(coreRoleGrants.scope, legacy.template ? "space" : "organization"),
        inArray(coreRoleGrants.scopeId, scopes),
        eq(coreRoleGrants.role, legacy.role),
      ),
    );
}

/**
 * Moves a member from one legacy role to another. A space role that stays a space role of the same template is
 * changed in place in every space where the member holds it, so the access she has in other spaces survives; the
 * default space gets the grant only when she had none. Any other change takes the old grant back and gives the new one.
 */
export async function changeLegacyRole(
  db: Executor,
  member: { organizationId: string; userId: string; from: string; to: string },
): Promise<void> {
  const from = legacyOf(member.from);
  const to = legacyOf(member.to);
  const base = { organizationId: member.organizationId, userId: member.userId };
  if (!from?.template || !to?.template || from.template !== to.template) {
    await revokeLegacyRole(db, { ...base, role: member.from });
    await grantLegacyRole(db, { ...base, role: member.to });
    return;
  }
  const scopes = (
    await db
      .select({ id: coreSpaces.id })
      .from(coreSpaces)
      .where(
        and(
          eq(coreSpaces.organizationId, member.organizationId),
          eq(coreSpaces.template, from.template.id),
        ),
      )
  ).map((space) => space.id);
  if (scopes.length === 0) {
    await grantLegacyRole(db, { ...base, role: member.to });
    return;
  }
  const held = and(
    eq(coreRoleGrants.organizationId, member.organizationId),
    eq(coreRoleGrants.userId, member.userId),
    eq(coreRoleGrants.scope, "space"),
    inArray(coreRoleGrants.scopeId, scopes),
  );
  // A space where she already holds the new role keeps it; the old grant there is simply dropped.
  const already = db
    .select({ scopeId: coreRoleGrants.scopeId })
    .from(coreRoleGrants)
    .where(and(held, eq(coreRoleGrants.role, to.role)));
  await db
    .delete(coreRoleGrants)
    .where(and(held, eq(coreRoleGrants.role, from.role), inArray(coreRoleGrants.scopeId, already)));
  const changed = await db
    .update(coreRoleGrants)
    .set({ role: to.role })
    .where(and(held, eq(coreRoleGrants.role, from.role)))
    .returning({ id: coreRoleGrants.id });
  if (changed.length > 0) return;
  const [holds] = await db
    .select({ id: coreRoleGrants.id })
    .from(coreRoleGrants)
    .where(held)
    .limit(1);
  if (!holds) await grantLegacyRole(db, { ...base, role: member.to });
}

/**
 * A member who leaves loses every grant and team of the organization, the lead of any space, the confirmations her
 * agent was waiting on and the agent tokens she made there.
 */
export async function removeMemberAccess(
  db: Executor,
  member: { organizationId: string; userId: string },
): Promise<void> {
  await db
    .delete(coreRoleGrants)
    .where(
      and(
        eq(coreRoleGrants.organizationId, member.organizationId),
        eq(coreRoleGrants.userId, member.userId),
      ),
    );
  const teams = db
    .select({ id: coreTeams.id })
    .from(coreTeams)
    .where(eq(coreTeams.organizationId, member.organizationId));
  await db
    .delete(coreTeamMembers)
    .where(and(eq(coreTeamMembers.userId, member.userId), inArray(coreTeamMembers.teamId, teams)));
  await db
    .update(coreSpaces)
    .set({ leadId: null })
    .where(
      and(
        eq(coreSpaces.organizationId, member.organizationId),
        eq(coreSpaces.leadId, member.userId),
      ),
    );
  await db
    .delete(coreAgentConfirmations)
    .where(
      and(
        eq(coreAgentConfirmations.organizationId, member.organizationId),
        eq(coreAgentConfirmations.userId, member.userId),
        eq(coreAgentConfirmations.status, "pending"),
      ),
    );
  await db
    .update(coreAgentTokens)
    .set({ revokedAt: new Date() })
    .where(
      and(
        eq(coreAgentTokens.organizationId, member.organizationId),
        eq(coreAgentTokens.userId, member.userId),
        isNull(coreAgentTokens.revokedAt),
      ),
    );
}
