import { createMockGitHub, installationAuth, ORG, providerOn } from "../support/mock-github.ts";
import { runGetRepoConformance } from "./get-repo-suite.ts";

/**
 * CI entry point of the Octokit adapter: the same suite as the fake, on a simulated transport
 * with minimal state (POST creates the repository and assigns a numeric identifier, GET reads it back;
 * an unknown name answers 404 like GitHub).
 */
runGetRepoConformance("OctokitGitProvider (transport simulé)", async () => {
  let ids = 0;
  let nextRepoId = 5000;
  const mock = createMockGitHub();
  const body = (name: string, id: number) => ({
    id,
    name,
    private: true,
    default_branch: "main",
    html_url: `https://github.com/acme/${name}`,
    owner: { login: "acme", type: "Organization" },
  });
  mock.route("POST /orgs/acme/repos", (request) => {
    const name = (request.body as { name: string }).name;
    const id = ++nextRepoId;
    mock.route(`GET /repos/acme/${name}`, { body: body(name, id) });
    return { status: 201, body: body(name, id) };
  });
  return {
    provider: providerOn(mock),
    owner: ORG,
    auth: async () => installationAuth(),
    uniqueName: (prefix) => `${prefix}-${++ids}`,
  };
});
