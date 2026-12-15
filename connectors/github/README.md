# @koklo/github

GitHub adapter of the `GitProvider` port (vision §8, defined in `@koklo/domain`) and in-memory
fake shared by the tests of the other packages. Private to the monorepo, no dependency on
`apps/*`.

## Role

- **Adapter** `createOctokitGitProvider(options)`: the 16 operations of the port on the GitHub REST
  API (GitHub App). Octokit is used as a library (`@octokit/core` + plugins
  `rest-endpoint-methods`, `paginate-rest`, `throttling`, `retry`, and `auth-app` for the
  installation token), never the `octokit` metapackage.
- **Fake** `InMemoryGitProvider` (import `@koklo/github/testing`): same contract, no network.
- **One conformance suite**, run against both.

The adapter never reads `process.env` or a file: everything (App ID, PEM key, client secret,
`now` clock, `fetch`) is injected by the caller.

## Layout

```text
src/
  index.ts                  public exports: createOctokitGitProvider, OctokitGitProvider, options
  octokit-git-provider.ts   the class, one method per operation of the port
  client.ts                 composed Octokit client, retry/quota policy, client cache
  gateway.ts                single passage point: client, log, error translation
  errors-map.ts             HTTP -> typed errors of the port (pure function)
  mappers.ts, pagination.ts API responses -> port types, bounded pagination
  options.ts                OctokitGitProviderOptions
  commit-rules.ts           rules shared by adapter and fake: commit cap, sorting, stale head
  ops/                      one family of operations per file (repository, git-data,
                            pull-request, deployment, authentication) + shared.ts
  testing/                  InMemoryGitProvider (export ./testing): fake-authority,
                            repository-state, pull-views
test/
  conformance/suite.ts      the shared suite (single body)
  conformance/fake.test.ts  CI entry point: the suite against the fake
  real/github.real.ts       MANUAL entry point: the suite against real GitHub
  support/mock-github.ts    simulated HTTP transport for the adapter tests
scripts/                    real-env.ts (variables), run-real.ts (guard of test:real)
```

## Using the fake in another package

```ts
import { InMemoryGitProvider } from "@koklo/github/testing";

let ids = 0;
const git = new InMemoryGitProvider({
  now: () => new Date("2026-10-30T12:00:00Z"), // injected clock: token expirations
  nextId: () => String(++ids), // deterministic identifiers (tokens, SHAs, comments)
});
const auth = await git.authenticate({
  installation: { id: "1001", owner: { kind: "organization", login: "acme" } },
});
const { ref } = await git.createRepo({
  auth,
  owner: { kind: "organization", login: "acme" },
  name: "demo",
  visibility: "private",
});
git.seedDeployment(ref, { environment: "staging", sha: "..." }); // test helper
```

The fake is stateful (commit graph with full content, branches, tags, PRs, checks,
three-way merge per file), deterministic, isolated per instance, and refuses expired
tokens (401). Add `@koklo/github` to the `devDependencies` (`workspace:*`) of the consuming
package; the `./testing` export is the only allowed entry point (no deep import).
Do not confuse it with the minimal fake of `packages/domain/test`, which only proves that
the port compiles.

## Webhooks: signature and normalization (TK-45a)

Two pure functions, with no network and no environment reads, exported by the index:

- `verifyWebhookSignature({ secret, rawBody, header })`: HMAC-SHA256 of the raw bytes received,
  compared with `X-Hub-Signature-256` (`sha256=` + 64 hex digits, case-insensitive) by
  `timingSafeEqual` on two 32-byte buffers. SHA-1 is never accepted. A missing, malformed or
  wrong header gives `false`. A missing or empty secret throws `WebhookSecretMissingError`
  before any computation (a "valid signature" from an empty key is never accepted). Neither the secret,
  nor the expected signature, nor the body appear in an error or a log.
- `normalizeWebhook(event, deliveryId, payload)`: GitHub payload to `NormalizedWebhook`
  (`@koklo/domain`). `push`: identifiers (strings), `ref`, `branch`, `before`, `after`,
  `created`, `deleted`, `forced`, never commits, authors, e-mails or sender.
  `installation`: action, identifier and account (`externalId`, `login`, `kind`). The six other
  events: minimal envelope without a body. Unhandled event or invalid shape:
  `InvalidWebhookPayloadError` (`code` `invalid_payload`, `reason` `unsupported_event` or
  `malformed_payload`), whose message repeats no value from the payload.

## Deletion, expected head, lists (TK-44a)

- `writeCommit` accepts `FileChange = FileWrite | FileDeletion`. A deletion is a tree entry
  `{ path, mode: "100644", type: "blob", sha: null }` without `content`; the reference is
  moved without `force`. `expectedHeadSha` (optional) is compared with the head read: a mismatch is a
  `GitConflictError` `stale-sha` before any write; a head that moves between the read and the
  reference update (422 non fast-forward) gives the same `stale-sha`.
- `listFiles({ auth, repo, ref })`: resolves the ref to a commit, then ONE recursive `GET git/trees`.
  Files only, sorted by `path`, `sha` = blob. A `truncated` tree is a `GitProviderError`
  (`listFiles`), never a partial list.
- `listCommits({ auth, repo, ref, limit? })`: ONE `GET commits?sha=&per_page=` request, from the most
  recent to the oldest, full message, capped at 50 (no next page).
- The `InMemoryGitProvider` fake behaves the same. NEEDS-HUMAN: these three behaviours still
  have to be checked against real GitHub (`test/conformance/commit-ops-suite.ts`, same procedure as
  below; not wired into `test/real/github.real.ts`).

## Shared conformance suite (incident 33)

`test/conformance/suite.ts` is a single test body, parameterized by a factory
(provider, owners, installation identifiers, capabilities). Two entry points:
the fake in CI (`fake.test.ts`) and real GitHub by hand (`github.real.ts`). Any divergence
seen on real GitHub becomes a case of the suite and the fake is the one that gets fixed, never the reverse
without evidence. The capabilities (`deployments`, `mergeableComputed`, `templates`) skip, with
their reason, the cases real GitHub cannot produce without setup (deployment workflow,
template repository).

## Error mapping

All outgoing errors are subclasses of `GitProviderError`. An Octokit `RequestError`
is never passed on or kept as `cause` (it carries the request).

| HTTP                                                                       | Port error                                                                       |
| -------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| 401                                                                        | `GitAuthExpiredError` (`refreshable` depending on the token)                     |
| 429, or 403 with `retry-after`, `x-ratelimit-remaining: 0` or "rate limit" | `GitRateLimitedError` (`retryAfterMs`)                                           |
| 403 on `createRepo`                                                        | `RepoCreationForbiddenError` (`resource-not-accessible` or `missing-user-token`) |
| 403 elsewhere                                                              | `GitProviderError`                                                               |
| 404                                                                        | `GitNotFoundError`                                                               |
| 405                                                                        | `GitConflictError` `not-mergeable`                                               |
| 409                                                                        | `GitConflictError` (`stale-sha` by default, or the operation's reason)           |
| 422 "already exists" / "not a fast forward"                                | `GitConflictError` `exists` / `stale-sha`                                        |
| other 422, other 4xx, unknown error                                        | `GitProviderError`                                                               |
| 5xx, network                                                               | `GitProviderUnavailableError`                                                    |

A personal account without a user token is refused locally (`UserTokenRequiredError`),
with no network call (ADR 0009). Retries: only reads (GET) are replayed, on 5xx or
network error; never a write. On quota, a read is replayed once if the wait
is short (`maxAutoRetryMs`), otherwise `GitRateLimitedError` goes up to the worker.

## Security

- **Never a token in logs or errors.** The injectable log only receives the
  operation, the status and the duration (never a URL, header or body). Errors only
  carry `operation` and non-secret identifiers. Octokit's logger is neutralized.
  Clients are cached by the SHA-256 fingerprint of the token, never by the token.
- No key, token or secret in the repository or in the fixtures
  (`test/secrets-scan.test.ts`); `.env.real` is ignored by git, `.env.real.example` (empty
  values) is not.
- The `*.real.ts` files are never collected by CI.

## Decision: no ADR for Octokit

Octokit is an HTTP client **library**, not a framework: it does not structure the
application, can be replaced behind the `GitProvider` port without touching the domain, and stays
confined to this package. The rule "no new framework without an ADR" therefore does not apply.
Only the structuring decision (repository creation on a personal account) has its ADR:
`docs/adr/0009-github-app-creation-repo-compte-personnel.md`.

## Commands

| Command                                                    | Effect                                                             |
| ---------------------------------------------------------- | ------------------------------------------------------------------ |
| `pnpm --filter @koklo/github test`                         | tests + coverage (thresholds 80 % lines, 70 % branches), about 2 s |
| `pnpm --filter @koklo/github typecheck` / `lint` / `build` | usual gates                                                        |
| `pnpm --filter @koklo/github test:real`                    | conformance suite against real GitHub (manual)                     |

The one-second spacing between writes of the throttling plugin is turned off in the tests
by the adapter's `spaceWrites: false` option (`test/support/mock-github.ts`). By default
(production) it stays on.

## Real tests (manual procedure)

Never in CI. To be run by a person who has a test App.

1. **Setup**: a test GitHub App (never the production one), a test organization
   and a test personal account, the App installed on both, "user authorization"
   enabled with expiring tokens.
2. **Permissions of the test App** (repository): _Repository creation_ (write),
   _Contents_ (write), _Pull requests_ (write), _Checks_ (write), _Deployments_
   (read), _Metadata_ (read), and **Administration (write) if the test should
   delete the sandbox repositories** (deleting a repository requires it). No
   "account" permission.
3. **Variables**: `cp connectors/github/.env.real.example connectors/github/.env.real`, fill in
   the 10 `KOKLO_GH_*` variables (the key can come from `KOKLO_GH_PRIVATE_KEY_PATH`), then
   `set -a; . connectors/github/.env.real; set +a`. The user token lasts 8 h.
4. **Run**: `pnpm --filter @koklo/github test:real`. Without all the variables, the
   script stops with exit code 1 and lists them (never "skipped = green").
5. **Sandbox**: each repository created is named `koklo-sandbox-<timestamp>-<case>-<n>` (prefix
   configurable with `KOKLO_GH_SANDBOX_PREFIX`) and lives in the test organization.
6. **Cleanup**: at the end of the run the test tries to delete these repositories with the
   organization's installation token (`DELETE /repos/...`, failures ignored). This succeeds
   only if the App has the Administration (write) permission; otherwise the repositories remain and
   are deleted by hand by their `koklo-sandbox-` prefix.
7. **Evidence**: record in ADR 0009 the HTTP status, the error body and the
   `x-accepted-github-permissions` header of the `createRepo` calls (organization, then personal
   account with and without a user token), to move it from "proposed" to "accepted".
