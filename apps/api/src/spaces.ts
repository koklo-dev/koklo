import type { Role } from "@koklo/contract";
import {
  coreRoleGrants,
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
  db: Database,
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
        and(eq(coreSpaces.organizationId, organizationId), eq(coreSpaces.template, template.id)),
      )
      .orderBy(asc(coreSpaces.createdAt), asc(coreSpaces.id))
      .limit(1);
    if (existing) return existing;
    return createSpace(tx, { organizationId, template, leadId });
  });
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
export async function grantLegacyRole(db: Database, member: Membership): Promise<void> {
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
export async function revokeLegacyRole(db: Database, member: Membership): Promise<void> {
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

/** A member who leaves loses every grant and team of the organization. */
export async function removeMemberAccess(
  db: Database,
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
}
