# Agents over MCP

How a developer's coding agent (Claude Code, Codex, Cursor or another) connects to Koklo, takes a ticket, reports what
it does, has its built screen checked and hands its pull request to a person, as sprint 9 built it (KO-901 to KO-913).
The Tickets and Agents apps are preview modules (`KOKLO_PREVIEW_MODULES=…,tickets,agents`, see
[Preview modules](preview-modules.md)).

An agent is its person's personal agent token: it acts with the rights of its person's role, on the same operations as
the screen and Koklo's own agent (ADR 0005, "one operation, three doors"), and it never does what only a person does.

## Connecting, without copying a token

`Agents` › `Brancher un agent` (or the Tickets app's `Agents` view) gives the command for the person's agent, with the
instance's MCP address:

| Agent       | Command                                                                            |
| ----------- | ---------------------------------------------------------------------------------- |
| Claude Code | `claude mcp add --transport http koklo https://<instance>/mcp`                     |
| Codex       | `codex mcp add koklo --url https://<instance>/mcp`                                 |
| Cursor      | `cursor --add-mcp '{"name":"koklo","type":"http","url":"https://<instance>/mcp"}'` |
| Another     | `koklo mcp --url https://<instance>` (Koklo's command line, a stdio relay)         |

On its first call the agent gets a 401 naming the protected-resource metadata
(`/.well-known/oauth-protected-resource/mcp`) and runs the MCP authorization flow: OAuth 2.1 with PKCE in the person's
browser, or the device grant for an agent without one (`koklo mcp` prints an address and a code). Either way the
person answers in Koklo's Agents window, `Autoriser` or `Refuser`, after reading what her role lets the agent do and
what it never does. On `Autoriser` Koklo mints the token and hands it to the agent, which keeps it (`koklo mcp` in
`~/.config/koklo/tokens/<host>`, readable by the person only). Nobody sees the token. A request nobody answers lapses
after 10 minutes. Client and Suivi roles connect no agent.

The Agents window lists the team's agents (person, product, machine, what it does now, last action), never a token. A
person pauses, resumes or unplugs her own agent; the Owner and the Admin any agent of the team. A paused agent's calls
are refused (`agents.error.paused`, naming who paused it) until it is resumed; unplugging revokes its token for good.

## The brief, and taking a ticket

| Tool (MCP)                | What the agent does with it                                                                          |
| ------------------------- | ---------------------------------------------------------------------------------------------------- |
| `tickets_mine`            | Its person's tickets of the sprint being built, the ones it holds, and `fix` when asked.             |
| `tickets_take`            | Takes a free ticket: it is given to its person, moves to `En cours`, a session opens.                |
| `tickets_brief`           | What to build: the criteria and their `@TS-nnn` tags, the screen's sheet, branch and title.          |
| `tickets_report`          | A step of its session: `branch`, `tests_written` with `count`, `tests_passing`, its words.           |
| `tickets_linkPullRequest` | The pull request it opened, when GitHub's webhook cannot find it by branch or title.                 |
| `tickets_reportTests`     | The CI's tests (name, outcome, tags): `Tests` and `Scénarios du ticket` are recomputed.              |
| `tickets_pushScreen`      | The built screen's boxes and capture per validated support (what `koklo tickets screen push` sends). |
| `tickets_endSession`      | Ends its session; the ticket stays where it is.                                                      |

The brief names the branch (`tk-110-<title>`) and the pull request's title, which ends with `(TK-110)`: that is how
Koklo finds the pull request from GitHub's webhooks (`pull_request`, `pull_request_review`, `check_run`, `check_suite`,
`push`). Its rules are in the reader's language: never merge; keep the mockup's `data-k` keys on the built elements.

## The pull request's checks

The ticket's `Pull request` tab shows five checks: `Tests`, `Scénarios du ticket` (every scenario tag of the ticket's
features has a passing test), `Écran conforme à l’écran validé`, `Version signée` (the ticket belongs to the signed
version's tag) and `Relecture humaine` (an approval by a person of the team on GitHub; a bot's or an app's does not
count). The pull request opened moves the ticket to `À relire`; merged, to `Terminé`.

### `koklo tickets screen push` in CI

```bash
KOKLO_TOKEN=… KOKLO_URL=https://<instance> KOKLO_PROJECT=<project> \
  koklo tickets screen push TK-110 --url http://localhost:5173/paiement --head "$GITHUB_SHA"
```

It reads the ticket's validated supports and mockups, lays the mockup and the built page out in the same headless
Chromium at each support's width, reads the box of every `data-k` element, captures the built page and sends both.
Koklo computes the drift itself: the check fails when an element moves or resizes more than the Design's limit (4 px)
or is missing, and waits while a validated support was not pushed. It exits 2 when the screen drifts. It needs
Playwright in the repository it runs in (`pnpm add -D playwright`, then `pnpm exec playwright install chromium`).

A person reads the drift on `Comparer avec l’écran validé` and asks `Demander la correction à l’agent`: the agent reads
what to fix in `tickets_mine` and `tickets_brief` until a push passes. A drift that is wanted goes through Mockups and
the client's validation, never through a larger limit.

The check is as trustworthy as whoever runs the push: run it in the pull request's CI, with a token kept in the CI's
secrets, rather than from the agent's own machine.

### `koklo tickets report` in CI

```bash
KOKLO_TOKEN=… KOKLO_URL=https://<instance> KOKLO_PROJECT=<project> \
  koklo tickets report TK-110 --junit test-results/junit.xml --head "$GITHUB_SHA"
```

It reads the JUnit XML report your test runner writes (Vitest `--reporter=junit`, Playwright's `junit` reporter, Jest,
pytest…): each test case's name, its outcome (a `failure` or an `error` fails it, `skipped` skips it) and the scenario
tags of its name and its properties (`<property name="tag" value="@TS-016-1"/>`), and sends them with
`tickets_reportTests`. It exits 2 when a test fails.

## The acceptance campaign's results (sprint 10)

| Tool (MCP)                | What the agent does with it                                                                        |
| ------------------------- | -------------------------------------------------------------------------------------------------- |
| `acceptance_reportRun`    | The tests the CI ran on the test environment, for the commit it deployed (what the CLI sends).     |
| `acceptance_recordResult` | A scenario no test carries, played by hand: passed, or failed with a note (a return opens for it). |

A scenario is one acceptance criterion of the signed version (`TS-016-1`); the test that proves it carries the
criterion's tag `@TS-016-1`, or its feature's `@TS-016`, which proves every criterion of the feature at once. The job
that deploys the test environment runs the tests against it and reports them for the commit it deployed:

```bash
KOKLO_TOKEN=… KOKLO_URL=https://<instance> KOKLO_PROJECT=<project> \
  koklo acceptance report --junit test-results/junit.xml --sha "$GITHUB_SHA" --repository "$GITHUB_REPOSITORY"
```

While the campaign runs, its commit follows the latest run, a scenario passes when every test carrying its tag passes,
fails when one does not (a return waits to be classified), and is left to the team when no test carries it. Once the
acceptance report is sent, the campaign stays on its commit: a newer run is kept and shown, not taken. A run of another
repository than the campaign's is refused. It exits 2 when a scenario fails.

### The release pull request's `koklo/version` check

Koklo publishes a check run named `koklo/version` (titled `Koklo · recette signée`) through the GitHub App, on the
repository the campaign tries:

- **running** on the campaign's commit while it runs (the campaign opens, or a run moves it to a new commit);
- **green** on the commit the client accepted once she signed the acceptance report, with or without reserves
  ("Procès-verbal signé par Marie Lefèvre le 3 mars pour v0.1.0");
- **red** on the head commit of any other open pull request towards the repository's default branch ("Ce commit n’a
  pas de procès-verbal signé (recette signée sur a3f9c21)"), each time it is opened, pushed to or reopened. A refused
  report never turns it green.

Its words follow the project's content language; its name never changes. Require `koklo/version` in the production
branch's protection (Settings › Branches › the default branch › Require status checks to pass › `koklo/version`), so
that the release pull request cannot merge a commit the client did not accept. Report the run with the full commit
(`--sha "$GITHUB_SHA"`): GitHub takes a check run on a full commit only, so a short one waits for the pull request's
next event. Without the GitHub App on the repository, the acceptance report page says the check cannot be published.

Koklo never tags, merges nor deploys for the acceptance: its only tags are the signed versions' `spec-vX.Y.Z`;
release-please tags `vX.Y.Z` when the release pull request merges on `main`, and Delivery (sprint 11) follows the
deployment read-only.

### Branch protection

Koklo never merges and has no operation for it; it cannot stop an agent that holds its own GitHub credentials from
merging. The repository's branch protection can: on the default branch, require a pull request with at least one
approving review, require the status checks your CI runs (the screen push among them), and do not allow bypassing
them. Require Koklo's `koklo/version` on the production branch (above) and, once Koklo publishes it, its
`Koklo · écran conforme` (`koklo/screen`, KO-1287) too.

## What an agent never does

Some operations are flagged `humanOnly` in the Kit: an agent token is refused them on every door, whatever its person's
role (`kit.error.humanOnly`), and the MCP door does not list them.

- Merge a pull request: there is no operation; a person merges on GitHub.
- Sign a version (`versions.approve`) or the acceptance report (`acceptance.sign`), or answer the client's trials in
  her place (`acceptance.markWorks`, `acceptance.sendReturn`).
- Freeze or reopen a deliverable (`framing.freeze`, `framing.reopen`).
- Mint a token, or answer a request to connect or a confirmation (`agents.createToken`, `agents.authorize`,
  `agents.refuse`, `agents.approveConfirmation`, `agents.denyConfirmation`).
- Read a secret's value (no operation returns one today).

Everything an agent does is in the project's activity log, under its person and its product (`Agents` ›
`Ce qu’ils ont fait`).

## Tested end to end

The tickets journey (`e2e/journey/tickets.spec.ts`, `e2e/playwright.tickets.config.ts`) runs this path on the real
stack: a signed v0.1.0 broken down, `koklo mcp` connected with the device grant and the person's consent, a ticket
taken and reported, its pull request's webhooks, a screen pushed 6 px off then fixed, the merge by a person, the agent
refused `framing_freeze`, paused, and the client's `Avancement`. The acceptance journey
(`e2e/journey/acceptance.spec.ts`, `e2e/playwright.acceptance.config.ts`) runs the acceptance's: the campaign opened,
`koklo acceptance report --junit` on two commits, a scenario played by hand, the client's trials and returns, an agent
refused `acceptance_sign`, her signature, and `koklo/version` green on the accepted commit and red on a later one. The
whole acceptance, from the CI step to the check to require, is in [acceptance.md](acceptance.md).
