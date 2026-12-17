import type { Role } from "@koklo/contract";
import { type Database, members, organizations } from "@koklo/db";
import { asc, eq } from "drizzle-orm";
import type { Auth } from "./auth.ts";
import type { Actor } from "./deps.ts";
import { isRole } from "./roles.ts";

/**
 * Identity of a request: the Better Auth session (cookie), then the active organization and the role held there. A
 * session without an active organization takes the person's only one; in several, none until she picks (KO-102,
 * `team.setActiveOrganization`), and the screen asks. An organization she is no longer a member of does not count
 * (role read again from the database on each request, never taken from the session).
 */
export function sessionActorOf(auth: Auth, db: Database) {
  return async (request: Request): Promise<Actor | undefined> => {
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session) return undefined;
    const memberships = await db
      .select({ organizationId: members.organizationId, role: members.role })
      .from(members)
      .innerJoin(organizations, eq(organizations.id, members.organizationId))
      .where(eq(members.userId, session.user.id))
      .orderBy(asc(members.createdAt));
    const wanted = session.session.activeOrganizationId;
    const picked = memberships.find((membership) => membership.organizationId === wanted);
    const active = picked ?? (memberships.length === 1 ? memberships[0] : undefined);
    const role: Role | null = active && isRole(active.role) ? active.role : null;
    return {
      id: session.user.id,
      // Sign-in by link: no name entered, show the start of the address.
      name: session.user.name.trim() || (session.user.email.split("@")[0] ?? session.user.email),
      email: session.user.email,
      image: session.user.image ?? null,
      organizationId: role ? (active?.organizationId ?? null) : null,
      role,
      sessionId: session.session.id,
    };
  };
}
