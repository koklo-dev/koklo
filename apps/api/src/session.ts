import type { Role } from "@koklo/contract";
import { type Database, members, organizations } from "@koklo/db";
import { asc, eq } from "drizzle-orm";
import type { Auth } from "./auth.ts";
import type { Actor } from "./deps.ts";
import { isRole } from "./roles.ts";

/**
 * Identité d'une requête : la session Better Auth (cookie), puis l'organisation active et le rôle qu'on y tient. Une
 * session sans organisation active prend la première de la personne ; une organisation dont elle n'est plus membre
 * ne compte pas (rôle relu en base à chaque requête, jamais pris dans la session).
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
    const active =
      memberships.find((membership) => membership.organizationId === wanted) ?? memberships[0];
    const role: Role | null = active && isRole(active.role) ? active.role : null;
    return {
      id: session.user.id,
      // Connexion par lien : pas de nom saisi, on montre le début de l'adresse.
      name: session.user.name.trim() || (session.user.email.split("@")[0] ?? session.user.email),
      email: session.user.email,
      image: session.user.image ?? null,
      organizationId: role ? (active?.organizationId ?? null) : null,
      role,
    };
  };
}
