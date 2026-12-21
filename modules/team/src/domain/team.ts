import { z } from "@koklo/kit";

/**
 * What the Team app knows about the platform's answers, written here because a module imports only the Kit: the shapes
 * of `team.members` and `team.roles` (core/platform), kept to what the screen reads.
 */
export const ROLE_IDS = ["owner", "admin", "dev", "designer", "client", "business"] as const;
export type RoleId = (typeof ROLE_IDS)[number];

/** The roles a person can be given in the Team app; Client and Viewer are given in a project. */
export const ASSIGNABLE_ROLES = ["owner", "admin", "dev", "designer"] as const;
export type AssignableRole = (typeof ASSIGNABLE_ROLES)[number];

export interface Member {
  readonly id: string;
  readonly name: string;
  readonly email: string;
  readonly role: RoleId;
  readonly lastSeenAt: string | null;
  readonly you: boolean;
}

export interface Invitation {
  readonly id: string;
  readonly email: string;
  readonly role: RoleId | null;
  readonly status: "pending" | "accepted" | "expired";
  readonly expiresAt: string;
  /** `null` when the person who sent it has left the organization. */
  readonly invitedBy: string | null;
  /** The day the person arrived, for an accepted invitation. */
  readonly acceptedAt?: string | null;
}

export interface TeamData {
  readonly members: readonly Member[];
  readonly invitations: readonly Invitation[];
  readonly canManage: boolean;
  readonly organizationName: string;
}

export const CAPABILITY_IDS = [
  "manageOrganization",
  "writeSpec",
  "writeIdea",
  "editDesign",
  "validate",
  "comment",
  "manageTickets",
  "takeTicket",
  "mergePullRequest",
  "seeProgress",
] as const;
export type CapabilityId = (typeof CAPABILITY_IDS)[number];

export interface RoleInfo {
  readonly id: RoleId;
  readonly appliesTo: "organization" | "space" | "project";
  readonly can: readonly CapabilityId[];
}

/** The three pages of the app, by window path. */
export const SECTIONS = ["members", "invitations", "roles"] as const;
export type Section = (typeof SECTIONS)[number];

export function sectionOfPath(path: string): Section {
  if (path === "/invitations") return "invitations";
  if (path === "/roles") return "roles";
  return "members";
}

/** The members still to arrive: invitations sent and not accepted, whether expired or not. */
export const waitingInvitations = (invitations: readonly Invitation[]) =>
  invitations.filter((invitation) => invitation.status !== "accepted");

/** Whether the person is alone in the organization: the call to invite replaces the list. */
export const isAlone = (members: readonly Member[]) => members.length <= 1;

/** The roles the person can pass to a member from the menu: not the one they hold, and the Owner's only for an Owner. */
export function rolesToOffer(
  member: Member,
  caller: Member | undefined,
): readonly AssignableRole[] {
  return ASSIGNABLE_ROLES.filter(
    (role) => role !== member.role && (role !== "owner" || caller?.role === "owner"),
  );
}

/** Whether the caller can act on a member: only an Owner touches an Owner. */
export const canActOn = (member: Member, caller: Member | undefined) =>
  member.role !== "owner" || caller?.role === "owner";

/** How long an invitation is valid, in days: the platform's rule (`team.invite`), told on the form. */
export const INVITATION_VALID_DAYS = 7;

/** The most people one call invites (`team.invite`). */
export const MAX_INVITATIONS = 20;

/** One person about to be invited. */
export interface InvitationRow {
  readonly email: string;
  readonly role: AssignableRole;
}

/** The role a new person is given until the manager picks another. */
export const DEFAULT_INVITED_ROLE: AssignableRole = "dev";

const ADDRESS = z.string().trim().toLowerCase().max(254).pipe(z.email());

/** The server's own check (`team.invite` takes a `z.email()`), so the form never accepts what the platform refuses. */
export const isAddress = (value: string) => ADDRESS.safeParse(value).success;

/**
 * What a person typed or pasted, cut into its addresses: separated by commas, semicolons, spaces or lines, and "Léa
 * <lea@example.com>" gives the address between the brackets. Lower case, as the platform keeps them.
 */
export function addressesIn(text: string): string[] {
  return text
    .split(/[\n,;]+/)
    .flatMap((part) => {
      const bracketed = /<([^<>]+)>/.exec(part);
      return bracketed?.[1] ? [bracketed[1]] : part.split(/\s+/);
    })
    .map((word) => word.trim().toLowerCase())
    .filter((word) => word !== "");
}

/** The roles the caller may give when inviting: the Owner role is given by an Owner only. */
export const rolesToInvite = (caller: Member | undefined): readonly AssignableRole[] =>
  ASSIGNABLE_ROLES.filter((role) => role !== "owner" || caller?.role === "owner");

/** What `team.proposeInvitations` answers, kept to what the screen reads. */
export interface InvitationProposal {
  readonly status: "proposal" | "refused";
  readonly message: string | null;
  readonly items: readonly {
    readonly id: string;
    readonly accept: { readonly operation: string; readonly input: unknown };
  }[];
  readonly questions: readonly string[];
  readonly leftOut: readonly { readonly title: string; readonly reason: string }[];
  readonly notices: readonly string[];
}

/** The people a proposal names: the rows of its cards' `team.invite` calls, and nothing else it might hold. */
export function rowsOfProposal(proposal: InvitationProposal): InvitationRow[] {
  return proposal.items.flatMap((card) => {
    if (card.accept.operation !== "team.invite") return [];
    const input = card.accept.input as { invitations?: readonly Partial<InvitationRow>[] };
    return (input.invitations ?? []).flatMap((row) =>
      typeof row.email === "string" &&
      row.role !== undefined &&
      (ASSIGNABLE_ROLES as readonly string[]).includes(row.role)
        ? [{ email: row.email, role: row.role }]
        : [],
    );
  });
}
