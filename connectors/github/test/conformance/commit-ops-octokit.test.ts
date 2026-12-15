import { createMockGitServer } from "../support/mock-git-server.ts";
import { installationAuth, ORG, providerOn } from "../support/mock-github.ts";
import { runCommitOpsConformance } from "./commit-ops-suite.ts";

/**
 * CI entry point of the Octokit adapter: the same suite as the fake, on a stateful simulated
 * Git server (trees, commits, references, refusal of non fast-forward). The reproduced API
 * subset is described at the top of `support/mock-git-server.ts`.
 */
runCommitOpsConformance("OctokitGitProvider (transport simulé)", async () => {
  let ids = 0;
  const server = createMockGitServer();
  return {
    provider: providerOn(server),
    owner: ORG,
    auth: async () => installationAuth(),
    uniqueName: (prefix) => `${prefix}-${++ids}`,
  };
});
