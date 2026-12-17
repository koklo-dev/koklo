import type { ProjectCreationStatus, ProjectPeople } from "@koklo/contract";
import { NEW_REPOSITORY_BRANCH, repositoryNameOf } from "../projects/repository-name.ts";
import type { ProjectServices } from "../projects/services.ts";

/**
 * What the new project window and Project info read on /dev/shell, from the boards' data, with no API
 * (`?np=form|making|failed|ready`, `?people=none|joined`). Development only.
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
  client: client ? { name: "Marie Lefèvre", email: "marie@salon-lumiere.fr" } : null,
});

const AGENCY: ProjectPeople["agency"] = [
  { id: "awa", name: "Awa Diallo", role: "owner" },
  { id: "moussa", name: "Moussa Keita", role: "dev" },
  { id: "karim", name: "Karim Haddad", role: "dev" },
  { id: "lea", name: "Léa Martin", role: "designer" },
];

export function demoProjectServices(options: {
  phase: Phase;
  joined: boolean;
  failing: boolean;
}): ProjectServices {
  let phase = options.phase;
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
    }),
    status: async () => statusOf(phase, true),
    retry: async () => {
      if (!options.failing) phase = "ready";
    },
    people: async () => ({
      agency: AGENCY,
      clients: options.joined
        ? [
            {
              name: "Marie Lefèvre",
              email: "marie@salon-lumiere.fr",
              state: "joined",
              at: "2026-02-02T11:20:00.000Z",
            },
          ]
        : [],
    }),
    project: async () => ({
      id: DEMO_PROJECT_ID,
      name: DEMO_NAME,
      repoOwner: DEMO_OWNER,
      repoName: DEMO_REPOSITORY,
      branch: NEW_REPOSITORY_BRANCH,
      description: null,
      contentLocale: "fr",
    }),
  };
}
