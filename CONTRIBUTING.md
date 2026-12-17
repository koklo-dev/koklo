# Contributing to Koklo

Thanks for your interest. A few rules keep the project easy to read and fast.

## Language

Everything in the repository is in English: code, comments, documentation, commits, pull requests, issues and
reviews. The product UI is multilingual: every text lives in a message catalog, in French (the mockups' language)
and English.

## License and contributor agreement

Koklo is *fair source* under the Business Source License 1.1 (see [`LICENSING.md`](LICENSING.md)). Before your first
pull request is merged, sign the contributor agreement ([`CLA.md`](CLA.md)) once: a bot asks for it in a comment, you
just reply with the given sentence. You keep ownership of your code; the CLA allows it to be distributed in the hosted
offer, and every version becomes open source (Apache 2.0) three years after it is published.

## Where to start

- **The plan**: [`docs/roadmap/`](docs/roadmap/README.md) lists versions, sprints and tickets. Every ticket is linked
  to its reference screens ([`docs/screens/`](docs/screens/README.md)).
- **The architecture**: a core, modules and connectors ([ADR 0004](docs/adr/0004-modules-and-kit.md)); one
  operation, three doors ([ADR 0005](docs/adr/0005-one-operation-three-doors.md)); organization, spaces and teams
  ([ADR 0006](docs/adr/0006-spaces-and-teams.md)).
- **The guides**: [create a module](docs/guides/create-a-module.md), [create an app](docs/guides/create-an-app.md),
  [send an email](docs/guides/send-an-email.md), [naming](docs/guides/naming.md), [UI rules](docs/guides/ux-rules.md).

## Branches and history

- **`develop` is the main branch.** Every pull request starts from `develop` and targets `develop`, which deploys to
  staging on each merge.
- **`main` is production.** Nobody opens feature pull requests against it: the `pr-base` check fails, except for the
  release-please pull request. A maintainer promotes `develop` to `main` with the **Promote** workflow (Actions → Run
  workflow), which fast-forwards `main` to a `develop` commit and refuses anything else; promotion never goes
  through a pull request. release-please then opens the release pull request on `main`; merging it creates the
  `vX.Y.Z` tag that deploys to production, and the same workflow puts `develop` back on top of `main` (a
  fast-forward, or a rebase of the new `develop` commits). After such a rebase, rebase your open branch on
  `develop` as usual.
- **Linear history, rebase only.** Pull requests are merged with "Rebase and merge"; squash and merge commits are
  off. Keep your branch up to date with `git pull --rebase origin develop` (or `git rebase origin/develop`), never by
  merging `develop` into it: the `linear-history` check fails on any merge commit. Force-push only your own branch,
  with `--force-with-lease`.
- One branch per ticket, named `type/topic` (`feat/idea-publish`). Each commit is a meaningful step in Conventional
  Commits; clean up "fix typo" commits with an interactive rebase before review.

## Pull requests


1. **One pull request = one ticket** from the roadmap, opened against `develop` (`KO-nnn`), or an accepted issue for a community app. Title in
   Conventional Commits, scope = module: `feat(idea): publish the idea (KO-203)`.
2. **UX matters as much as code**: a screen is done when it matches its board (comparison bench, light and dark). A
   pull request that changes a screen shows its captures.
3. **The Kit checks pass before review**: valid manifest, boundaries respected, MCP parity, no hard-coded text,
   tables with `organization_id` and `space_id`, empty, loading and error states.
4. **Green CI, one human review.** No agent merges.

## Code rules

1. **A spec change always goes through `writeEntity`** (`core/sync`). Never write directly to `spec_entities` or
   to the git repository: otherwise the log, real time and sync get out of step.
2. **A new kind of element = a codec** (`core/sync/src/codecs.ts`, declared by its module in `entities`):
   validation, path, writing and reading the file. The rest (log, commit, import, conflicts, real time) works with no
   extra code.
3. **No GitHub call inside an API request.** Anything touching GitHub goes to the worker.
4. **Tests**: every sync rule has an integration test against Postgres and `MemoryGit` (`@koklo/sync/testing`).
5. **TypeScript run as is by Node** in apps: no syntax that needs a transform (`erasableSyntaxOnly`), such as
   parameter properties or `enum`.
6. UI texts are short, plain sentences, in the module's message catalog (French and English).
7. **Every action is a Kit operation** (from sprint 0): no more hand-written routes in `apps/api`.

Before opening a pull request: `pnpm build && pnpm typecheck && pnpm lint && pnpm test`.

## Security and quality checks

The **Security** workflow (`.github/workflows/security.yml`) runs on every pull request and every Monday. To run a
check locally (each tool is a single binary from its GitHub releases; Semgrep comes from `pip install semgrep`):

| Check | Command | Exceptions |
| --- | --- | --- |
| Secrets | `gitleaks git --redact .` | `.gitleaks.toml` |
| Dependencies | `osv-scanner scan source --lockfile pnpm-lock.yaml` | `osv-scanner.toml` |
| Code | `semgrep scan --metrics=off --config p/typescript --config p/react --config p/nodejs --config p/secrets --config p/github-actions --config p/dockerfile` (CI also excludes the mutable action tag rule) | `.semgrepignore`, `nosemgrep: <rule-id>` |
| Images | `docker build --target api -t koklo-api .` then `trivy image --severity HIGH,CRITICAL --ignore-unfixed koklo-api` | `.trivyignore`, `trivy.yaml` |

Every exception says why it does not apply, and expires when the tool allows it. A leaked secret is revoked first:
removing the commit is not enough.

**Coverage**: each package's `vitest.config.ts` sets coverage thresholds, and `pnpm test` fails below them. When your
tests raise a package's coverage, raise its thresholds to just below the new values printed by
`pnpm --filter <package> test`; never lower them to make a pull request pass.

Dependabot opens grouped dependency pull requests against `develop` every Monday; review them like any other.
