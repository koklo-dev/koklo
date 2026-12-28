import type { ModuleHost } from "@koklo/shell";

/** What the Team app's demo shows (`?team=`): alone (FinEquipeSeule), invitations sent (FinEquipeSombre) or all arrived. */
export type TeamDemo = "solo" | "sent" | "full";

export const teamDemoOf = (value: string | null): TeamDemo =>
  value === "solo" || value === "sent" ? value : "full";

const MINUTE = 60_000;

const person = (id: string, name: string, role: string, ago: number | null, you = false) => ({
  id,
  name,
  email: `${name.split(" ")[0]?.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "")}@atelier-lumiere.fr`,
  role,
  lastSeenAt: ago === null ? null : new Date(Date.now() - ago).toISOString(),
  you,
});

const invitation = (
  id: string,
  email: string,
  role: string,
  status: "pending" | "accepted" | "expired",
  expiresAt: string,
) => ({ id, email, role, status, expiresAt, invitedBy: "Awa Diallo" });

/** The board's agency: Awa, Moussa, Karim and Léa, who arrived one after the other. */
function membersOf(state: TeamDemo) {
  const everyone = [
    person("awa", "Awa Diallo", "owner", 0, true),
    person("moussa", "Moussa Keita", "dev", state === "sent" ? 60 * MINUTE : 2 * MINUTE),
    person("karim", "Karim Haddad", "dev", 25 * MINUTE),
    person("lea", "Léa Martin", "designer", 26 * 60 * MINUTE),
  ];
  return everyone.slice(0, state === "solo" ? 1 : state === "sent" ? 2 : 4);
}

function invitationsOf(state: TeamDemo) {
  if (state === "solo") return [];
  const accepted = (id: string, email: string, role: string) =>
    invitation(id, email, role, "accepted", "2026-02-09T08:00:00.000Z");
  if (state === "full") {
    return [
      accepted("i1", "moussa@atelier-lumiere.fr", "dev"),
      accepted("i2", "karim@atelier-lumiere.fr", "dev"),
      accepted("i3", "lea@atelier-lumiere.fr", "designer"),
    ];
  }
  return [
    accepted("i1", "moussa@atelier-lumiere.fr", "dev"),
    invitation("i2", "karim@atelier-lumiere.fr", "dev", "pending", "2026-02-09T08:00:00.000Z"),
    invitation("i3", "lea@atelier-lumiere.fr", "designer", "pending", "2026-02-09T08:00:00.000Z"),
  ];
}

const ALL = [
  "manageOrganization",
  "writeSpec",
  "writeIdea",
  "editDesign",
  "comment",
  "manageTickets",
  "takeTicket",
  "mergePullRequest",
  "seeProgress",
];

/** What `team.roles` answers, as the platform computes it from the roles' permissions (pinned by its own tests). */
const ROLES = [
  { id: "owner", appliesTo: "organization", can: ALL },
  { id: "admin", appliesTo: "organization", can: ALL },
  { id: "dev", appliesTo: "space", can: ALL.filter((id) => id !== "manageOrganization") },
  {
    id: "designer",
    appliesTo: "space",
    can: ALL.filter(
      (id) => !["manageOrganization", "manageTickets", "mergePullRequest"].includes(id),
    ),
  },
  { id: "client", appliesTo: "project", can: ["validate", "comment", "seeProgress"] },
  { id: "business", appliesTo: "project", can: ["seeProgress"] },
];

/** What Koklo prepares from the board's sentence (FinEquipeKoklo): three people of the agency, nothing sent yet. */
const PREPARED = [
  { email: "moussa@atelier-lumiere.fr", role: "dev" },
  { email: "karim@atelier-lumiere.fr", role: "dev" },
  { email: "lea@atelier-lumiere.fr", role: "designer" },
];

const proposalOf = () => ({
  status: "proposal",
  message: null,
  depth: "essential",
  items: PREPARED.map((row, index) => ({
    id: String(index + 1),
    key: row.email,
    title: row.email,
    body: row.role,
    why: "",
    accept: { operation: "team.invite", input: { invitations: [row] } },
  })),
  questions: [],
  leftOut: [],
  notices: [],
});

/** The host of the Team app in `/dev/shell`: the platform's `team.*` answers, kept in the page. */
export function demoTeamHost(
  state: TeamDemo,
  rest: Pick<ModuleHost, "proposalLabels" | "proposalErrorText">,
): ModuleHost {
  return {
    projectId: undefined,
    can: () => true,
    errorOf: () => undefined,
    call: <Output>(operation: string) => {
      const answer =
        operation === "team.members"
          ? {
              members: membersOf(state),
              invitations: invitationsOf(state),
              canManage: true,
              organizationName: "Atelier Lumière",
            }
          : operation === "team.roles"
            ? { roles: ROLES }
            : operation === "team.proposeInvitations"
              ? proposalOf()
              : // The Functional spec's empty state says which version of the idea Koklo will read.
                operation === "idea.get"
                ? { published: { version: 1 } }
                : {};
      return Promise.resolve(answer as Output);
    },
    ...rest,
  };
}
