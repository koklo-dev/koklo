/**
 * Whether an invitation still speaks for the person who sent it: she is still in the organization, still holds
 * `team.manage` (the Owner and Admin roles, ADR 0006) and, for an invitation to the Owner role, is still an Owner.
 * `team.removeMember` and `team.changeRole` close her invitations, this check covers what they could not (a race, old rows).
 */
export function inviterStands(invitedRole: string | null, inviterRole: string | null | undefined) {
  if (inviterRole !== "owner" && inviterRole !== "admin") return false;
  return invitedRole !== "owner" || inviterRole === "owner";
}
