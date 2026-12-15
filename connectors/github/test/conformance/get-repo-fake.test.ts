import { InMemoryGitProvider } from "../../src/testing/index.ts";
import { runGetRepoConformance } from "./get-repo-suite.ts";

const NOW = Date.parse("2026-10-30T12:00:00.000Z");

/** CI entry point: `Repo.id` and `getRepo` against the in-memory fake (never any network). */
runGetRepoConformance("InMemoryGitProvider", async () => {
  let ids = 0;
  const provider = new InMemoryGitProvider({
    now: () => new Date(NOW),
    nextId: () => String(++ids),
  });
  const owner = { kind: "organization", login: "acme" } as const;
  return {
    provider,
    owner,
    auth: () => provider.authenticate({ installation: { id: "1001", owner } }),
    uniqueName: (prefix) => `${prefix}-${++ids}`,
  };
});
