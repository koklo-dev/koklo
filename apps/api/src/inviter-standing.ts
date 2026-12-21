/**
 * Whether an invitation still speaks for the person who sent it: she is still in the organization, still holds
 * `team.manage` (the Owner and Admin roles, ADR 0006) and, for an invitation to the Owner role, is still an Owner.
 * `team.removeMember` and `team.changeRole` close her invitations, this check covers what they could not (a race, old rows).
 */
export function inviterStands(invitedRole: string | null, inviterRole: string | null | undefined) {
  if (inviterRole !== "owner" && inviterRole !== "admin") return false;
  return invitedRole !== "owner" || inviterRole === "owner";
}

/**
 * The same question for an invitation to a project (KO-304), whose permission is `project.manage`: only the roles held on
 * the organization have it (ADR 0006), so the inviter must still be one of them. A test keeps this list in step with the
 * policy: a role gaining or losing `project.manage` must change it here.
 */
export const PROJECT_MANAGER_ROLES: readonly string[] = ["owner", "admin"];

export function inviterManagesProject(inviterRole: string | null | undefined) {
  return (
    inviterRole !== undefined && inviterRole !== null && PROJECT_MANAGER_ROLES.includes(inviterRole)
  );
}
