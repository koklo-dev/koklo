import type { Role } from "@koklo/contract";
import { createAccessControl } from "better-auth/plugins/access";

/**
 * Rôles d'une organisation. Gérer l'organisation, ses membres, ses clés d'IA et GitHub : propriétaire et admin. Les
 * routes de l'API décident avec les listes ci-dessous ; la table du plugin sert à ses contrôles internes (invitations).
 */
const statement = {
  organization: ["update", "delete"],
  member: ["create", "update", "delete"],
  invitation: ["create", "cancel"],
} as const;

const ac = createAccessControl(statement);

export const organizationRoles = {
  owner: ac.newRole({
    organization: ["update", "delete"],
    member: ["create", "update", "delete"],
    invitation: ["create", "cancel"],
  }),
  admin: ac.newRole({
    organization: ["update"],
    member: ["create", "update", "delete"],
    invitation: ["create", "cancel"],
  }),
  dev: ac.newRole({}),
  designer: ac.newRole({}),
  client: ac.newRole({}),
  business: ac.newRole({}),
};

export { ac as organizationAccessControl };

export const MANAGER_ROLES: readonly Role[] = ["owner", "admin"];
/** Écrivent la spec : le client et le business lisent seulement (le client aura sa vue, à l'état commité). */
export const SPEC_WRITE_ROLES: readonly Role[] = ["owner", "admin", "dev", "designer"];
/** Voient toute l'organisation ; le client sera cloisonné à ses projets. */
export const STAFF_ROLES: readonly Role[] = ["owner", "admin", "dev", "designer", "business"];

export const isRole = (value: unknown): value is Role =>
  typeof value === "string" && value in organizationRoles;

/** Créer une organisation : premier compte, ou au moins un rôle d'équipe ailleurs (un client seul ne le peut pas). */
export function mayCreateOrganization(roles: readonly string[]): boolean {
  return roles.length === 0 || roles.some((role) => STAFF_ROLES.some((staff) => staff === role));
}
