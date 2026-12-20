# Naming conventions

Everything in the repository is in English: code, file names, identifiers, documentation, commits, pull requests and
code comments. Interface texts live in message catalogs (`fr.json`, `en.json`); French is the reference language of
the mockups. Each convention is checked by a tool, not by review.

| What | Convention | Example | Checked by |
| --- | --- | --- | --- |
| Folders and files | kebab-case, components included | `ticket-card.tsx` exports `TicketCard` | Biome `useFilenamingConvention` |
| Module, connector, app id | kebab-case, business name | `acceptance`, `google-analytics` | manifest schema |
| Operation | `module.verbNoun` | `tickets.move`, `idea.publish` | manifest schema |
| MCP tool | derived from the operation | `tickets_move` | generated |
| Operation file | verb-noun | `move-ticket.ts` | module test |
| Event | `module.pastTense` | `functional.frozen`, `versions.signed` | manifest schema |
| Permission | `module.read`, `module.write` or `module.<action>` | `project.read`, `versions.sign` | manifest schema |
| Table | `module_name`, snake_case, plural | `tickets_sprints` | migration test |
| Scoping columns | `organization_id` and `space_id` on every module table (except organization-wide data) | — | migration test |
| Space template | kebab-case, English | `product`, `client` | manifest schema |
| Background job | `module.name` | `tickets.compare-screen` | manifest schema |
| Screen route | `/p/$projectId/<module>/…` | `/p/$projectId/tickets/sprints/2` | router |
| Message key | `module.area.meaning` | `tickets.board.empty` | test: no hard-coded text in `ui/` |
| Git branch | `type/topic`, created from `develop` | `feat/idea-publish` | CI (`conventions.yml`) |
| Pull request base | `develop` (never `main`), merged by rebase | — | CI |
| Commit and PR title | Conventional Commits, scope = module or core folder, in English | `feat(tickets): move a ticket (KO-912)` | commitlint (`conventions.yml`), release-please |
| Roadmap ticket | `KO-nnn` (hundreds digit = sprint) | `KO-203` | template |
| Reference screen | name of the mockup board | `FinTicketsSprint` | test: the capture exists in `docs/screens/` |

## Git history

- `develop` is the integration branch (staging); `main` only moves by fast-forward from `develop` (Promote
  workflow) or by merging the release pull request, and carries the release tags (`vX.Y.Z`). After a release,
  `develop` is put back on top of `main`.
- History is linear: rebase, never merge commits or squash.

## Branches and commits

- Branch `type` is a Conventional Commits type (`feat`, `fix`, `docs`, `refactor`, `test`, `chore`, `ci`, `build`,
  `perf`, `style`, `revert`) and `topic` is kebab-case. Branches created by tools are also accepted: `claude/*`,
  `dependabot/*` and `release-please--*`.
- The commit scope is the name of a folder under `apps/`, `core/`, `modules/`, `connectors/`, `packages/` or
  `templates/`, or one of the repository-wide areas listed in `commitlint.config.mjs` (`repo`, `ci`, `deploy`, `agent`, `deps`,
  `release`, `docs`, `adr`, `roadmap`, `guides`, `brand`, `e2e`, …). The scope is optional.
- Check your commits locally with `pnpm exec commitlint --from origin/develop --to HEAD`.

## Code rules we keep

- A function is 50 lines at most.
- TypeScript runs as is under Node in the apps: no syntax that needs a transform (`erasableSyntaxOnly`), no `enum`,
  no parameter properties.
- Names say the business, not the technique: `signVersion`, not `updateVersionStatus`.
- Comments are in English and explain why, not what.
