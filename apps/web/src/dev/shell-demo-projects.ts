import type { ProjectCreationStatus, ProjectPeople } from "@koklo/contract";
import type { ProjectServices } from "../projects/services.ts";

/**
 * What the new project window and Project info read on /dev/shell, from the boards' data, with no API
 * (`?np=form|making|failed|ready`, `?people=none|joined`). Development only.
 */
export const DEMO_PROJECT_ID = "6b1c1d1e-0000-4000-8000-000000000001";

type Phase = "making" | "failed" | "ready";

const statusOf = (phase: Phase, client: boolean): ProjectCreationStatus => ({
  projectId: DEMO_PROJECT_ID,
  name: "Portail de réservation",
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
  repo: { owner: "atelier-lumiere", name: "portail-reservation", branch: "develop" },
  mode: "create",
  idea: true,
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
      installations: [{ installationId: 1, accountLogin: "atelier-lumiere" }],
    }),
    repos: async () => [],
    create: async (input) => ({
      id: DEMO_PROJECT_ID,
      name: input.name,
      repoOwner: "atelier-lumiere",
      repoName: "portail-reservation",
      branch: "develop",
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
      name: "Portail de réservation",
      repoOwner: "atelier-lumiere",
      repoName: "portail-reservation",
      branch: "develop",
      description: null,
      contentLocale: "fr",
    }),
  };
}
