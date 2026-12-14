import type { Role } from "@koklo/contract";
import { createAccessControl } from "better-auth/plugins/access";

/**
 * The six legacy roles of an organization, as Better Auth's organization plugin knows them: its table serves the
 * plugin's own checks (invitations). Operations decide with `can` and the scoped grants these roles map to (ADR 0006,
 * KO-019).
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

/** Voient toute l'organisation ; le client sera cloisonné à ses projets. */
export const STAFF_ROLES: readonly Role[] = ["owner", "admin", "dev", "designer", "business"];

export const isRole = (value: unknown): value is Role =>
  typeof value === "string" && value in organizationRoles;

/** Créer une organisation : premier compte, ou au moins un rôle d'équipe ailleurs (un client seul ne le peut pas). */
export function mayCreateOrganization(roles: readonly string[]): boolean {
  return roles.length === 0 || roles.some((role) => STAFF_ROLES.some((staff) => staff === role));
}
