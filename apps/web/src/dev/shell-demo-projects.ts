import type { Project, ProjectCreationStatus, ProjectPeople } from "@koklo/contract";
import { NEW_REPOSITORY_BRANCH, repositoryNameOf } from "../projects/repository-name.ts";
import type { ProjectServices } from "../projects/services.ts";

/**
 * What the new project window and Project info read on /dev/shell, from the boards' data, with no API
 * (`?np=form|making|failed|ready`, `?people=none|sent|joined`). Development only.
 */
export const DEMO_PROJECT_ID = "6b1c1d1e-0000-4000-8000-000000000001";

type Phase = "making" | "failed" | "ready";

/**
 * The demo project is named as on the boards, and everything about its repository comes from the functions the real app
 * uses: the name the form shows (`repositoryNameOf`), the branch a new repository follows. The boards say
 * `portail-reservation` and `develop`; the screens differ there and declare it in `docs/screens/index.json`.
 */
const DEMO_NAME = "Portail de réservation";
const DEMO_OWNER = "atelier-lumiere";
const DEMO_REPOSITORY = repositoryNameOf(DEMO_NAME);

/** What the agency is told of a project besides its repository: its colour, its version and its stage. */
const DEMO_TOLD = { color: "#5b3fd9", version: "0.1.0", stage: "framing" } as const;

const statusOf = (phase: Phase, client: boolean): ProjectCreationStatus => ({
  projectId: DEMO_PROJECT_ID,
  name: DEMO_NAME,
  state: phase === "ready" ? "done" : phase === "failed" ? "failed" : "running",
  steps: [
    { id: "project", state: "done" },
    {
      id: "repository",
      state: phase === "ready" ? "done" : phase === "failed" ? "failed" : "running",
    },
    { id: "spec", state: phase === "ready" ? "done" : "waiting" },
    { id: "client", state: phase === "ready" ? "done" : "waiting" },
  ],
  failure: phase === "failed" ? { step: "repository", code: "unavailable" } : null,
  repo: { owner: DEMO_OWNER, name: DEMO_REPOSITORY, branch: NEW_REPOSITORY_BRANCH },
  mode: "create",
  idea: true,
  stalled: false,
  client: client ? { name: "Marie Lefèvre", email: "marie@salon-lumiere.fr", invited: true } : null,
});

const AGENCY: ProjectPeople["agency"] = [
  { id: "awa", name: "Awa Diallo", role: "owner" },
  { id: "moussa", name: "Moussa Keita", role: "dev" },
  { id: "karim", name: "Karim Haddad", role: "dev" },
  { id: "lea", name: "Léa Martin", role: "designer" },
];

export function demoProjectServices(options: {
  phase: Phase;
  /** The client side of Project info: none, her code sent (FinProjetPersonnes) or her arrival (FinProjetSombre). */
  client: "none" | "invited" | "joined";
  failing: boolean;
}): ProjectServices {
  let phase = options.phase;
  let current: Project = {
    id: DEMO_PROJECT_ID,
    name: DEMO_NAME,
    repoOwner: DEMO_OWNER,
    repoName: DEMO_REPOSITORY,
    branch: NEW_REPOSITORY_BRANCH,
    description: null,
    contentLocale: "fr",
    ...DEMO_TOLD,
  };
  return {
    github: async () => ({
      mode: "github",
      configured: true,
      installations: [{ installationId: 1, accountLogin: DEMO_OWNER }],
    }),
    repos: async () => [],
    create: async (input) => ({
      id: DEMO_PROJECT_ID,
      name: input.name,
      repoOwner: DEMO_OWNER,
      repoName: repositoryNameOf(input.name),
      branch: NEW_REPOSITORY_BRANCH,
      description: input.description,
      contentLocale: "fr",
      ...DEMO_TOLD,
    }),
    status: async () => statusOf(phase, true),
    retry: async () => {
      if (!options.failing) phase = "ready";
    },
    people: async () => ({
      agency: AGENCY,
      clients:
        options.client === "none"
          ? []
          : [
              {
                name: "Marie Lefèvre",
                email: "marie@salon-lumiere.fr",
                state: options.client,
                at: options.client === "joined" ? "2026-02-02T11:20:00.000Z" : null,
                company: "Salon Lumière",
                role: "client",
                invitationId: options.client === "invited" ? "demo-invitation" : null,
              },
            ],
    }),
    inviteClient: async (input) => ({
      name: input.name,
      email: input.email,
      state: "invited",
      at: null,
      company: input.company,
      role: input.role,
      invitationId: "demo-invitation",
    }),
    cancelClientInvitation: async () => undefined,
    removeClient: async () => undefined,
    resendInvitation: async () => undefined,
    project: async () => current,
    update: async (input) => {
      current = {
        ...current,
        ...(input.name === undefined ? {} : { name: input.name }),
        ...(input.description === undefined ? {} : { description: input.description }),
      };
      return current;
    },
  };
}
