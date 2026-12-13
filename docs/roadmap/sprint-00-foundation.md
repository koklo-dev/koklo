# Sprint 0 · Extensible foundation

**Duration**: two weeks · **Version**: v0.1.0 · **Goal**: lay down the Kit, the three doors, spaces and the desktop,
so that every following app is just a module.

At the end of the sprint, a sample module created with `pnpm koklo new module` shows up on the desktop, its operation
can be called on screen, over MCP and by the agent, and its screen is compared with a board in CI.

| Ticket | Title | Size |
| --- | --- | --- |
| KO-001 | Reorganise the repository into core, modules and connectors | L |
| KO-002 | Write the Kit: modules, operations, widgets, connectors | L |
| KO-003 | Mount operations as oRPC routes, with permissions and organization | L |
| KO-004 | Open the MCP server on the same operations | L |
| KO-005 | Give operations to the Koklo agent and test parity | M |
| KO-006 | Set up organization, spaces, teams and scoped permissions | L |
| KO-007 | Emit events and keep the activity log | M |
| KO-008 | Give modules their tables and migrations | M |
| KO-009 | Build `@koklo/ui`: design tokens and base components | L |
| KO-010 | Build the desktop: pages, dock, floating bars, windows | L |
| KO-011 | Add search, notifications, banner, right-click and quick actions | M |
| KO-012 | Open any app, even before its stage | S |
| KO-013 | Route every UI text through a message catalog | M |
| KO-014 | Compare each screen with its board in CI | L |
| KO-015 | Create a module with one command | M |
| KO-016 | Run Koklo with demo data and a simulated AI | M |
| KO-017 | Measure operations and queues | S |
| KO-018 | Enforce naming conventions with tooling | S |
| KO-019 | Port what exists (minimal Functional app, conflicts, settings) to the Kit | M |
| KO-020 | Translate the remaining French in the code to English | M |
| KO-021 | Keep a linear history with `develop` first | S |

---

### KO-001 · Reorganise the repository into core, modules and connectors

**Module** repository · **Size** L · **Status** To do · **Depends on** —

**Screens**: none.

**Why**: a contributor must find everything in the same place and never touch the core to add an app.

**To build**
- Create `core/`, `modules/`, `connectors/`, `templates/`, `e2e/` and declare them in `pnpm-workspace.yaml`.
- Move without rewriting: `packages/sync` → `core/sync`, `packages/schema` → `core/spec-format`, `packages/db` →
  `core/db`, `packages/contract` → `core/platform` (core contract), `packages/llm` → `core/llm`,
  `packages/config` → `core/config`, `packages/github` → `connectors/github`.
- Keep `packages/domain` and `packages/rules` while they are emptied: each rule moves to the module that uses it, the
  rest is deleted (tracked in the module tickets).
- Rewrite the `boundaries` in `turbo.json`: a module imports only `@koklo/kit`, `@koklo/ui`, `@koklo/shell`; a
  connector only `@koklo/kit`; the core never imports a module.

**Acceptance criteria**
- Given the reorganised repository, when running `pnpm build && pnpm typecheck && pnpm lint && pnpm test`, then
  everything passes as before the move.
- Given a module that imports `@koklo/db`, when CI runs, then `turbo boundaries` fails and names the import.
- Given `git log --follow` on a moved file, then its history is kept.

**Out of scope**: the content of the Kit (KO-002).

---

### KO-002 · Write the Kit: modules, operations, widgets, connectors

**Module** `core/kit` · **Size** L · **Status** To do · **Depends on** KO-001

**Screens**: none.

**Why**: the Kit is the only public API to extend Koklo; if it is enough for our apps, it is enough for others.

**To build**
- `defineModule({ id, name, color, spaces, permissions, apps, widgets, operations, entities, tables, jobs, events, requires })`,
  `spaces` listing the space templates the module is made for (`["product"]`, `["client"]`…).
- `defineOperation({ id, summary, permission, input, output, effect, run })`, `effect` being `read`, `write` or
  `irreversible`.
- `defineApp` (window: routes, left sidebar, optional client view), `defineWidget` (small, medium, large sizes; empty
  state; permissions), `defineConnector` (authentication, operations, webhooks, limits), `defineJob`.
- A single context passed to `run`: `actor`, `organizationId`, `spaceId`, `projectId`, filtered `db`, `call`, `emit`,
  `jobs`, `storage`, `vault`, `mail`, `log`.
- Every manifest is validated at startup (zod), with readable errors: kebab-case id, operations prefixed with the
  module id, known permissions, `requires` present.

**Acceptance criteria**
- Given a manifest whose operation is named `foo.bar` in the `tickets` module, when the API starts, then it refuses
  with "Operation foo.bar must start with tickets.".
- Given a module declaring `requires: ["versions"]` while `versions` is disabled, when the API starts, then it
  refuses and names the missing module.
- Given the `@koklo/kit` package, then its server entry point depends on neither Hono, Drizzle nor React (purity
  test).

**Out of scope**: mounting as routes (KO-003), MCP (KO-004).

---

### KO-003 · Mount operations as oRPC routes, with permissions and organization

**Module** `core/platform`, `apps/api` · **Size** L · **Status** To do · **Depends on** KO-002, KO-006

**Screens**: none.

**Why**: the screen calls typed routes without anyone writing a router by hand.

**To build**
- A registry that reads enabled modules and produces the oRPC contract and router (`/rpc/<module>/<operation>`).
- Before each call: session, active organization, the operation's permission, access to the project and its space.
- Kit errors (`NotFound`, `Forbidden`, `Conflict`, `Invalid`) become oRPC errors whose message key is translated by
  the screen.
- The typed client for the screen is generated from the registry (`@koklo/platform/client`).
- Current routes (`me`, `projects`, `spec`, `sync`, `conflicts`, `settings`, `github`) are still served until they
  are ported (KO-019).

**Acceptance criteria**
- Given the `example.hello` operation of an enabled module, when the screen calls it, then it gets a typed response.
- Given a person without the required permission, when they call the operation, then they get `FORBIDDEN` and
  nothing is written.
- Given two organizations, when a person from the first asks for a project of the second, then they get `NOT_FOUND`.

**Out of scope**: MCP (KO-004), agent tools (KO-005).

---

### KO-004 · Open the MCP server on the same operations

**Module** `core/platform`, `apps/api`, `apps/cli` · **Size** L · **Status** To do · **Depends on** KO-003

**Screens**: none here; the "Connect an agent" screen comes in sprint 9 (`FinAgentsBrancher`).

**Why**: a local agent must be able to do everything the Koklo agent does, without opening Koklo.

**To build**
- A `/mcp` endpoint (streamable HTTP, official `@modelcontextprotocol/sdk`) that exposes each operation as a tool
  (`tickets.move` → `tickets_move`), with its `summary` and the JSON schema of its input.
- Authentication with a personal token bound to a person and an organization (table `core_agent_tokens`, hashed
  token, last use, revocation). The token carries its person's permissions, never more, and can be restricted to one
  space.
- An `irreversible` operation first returns a confirmation request that the person approves in Koklo; the agent
  cannot approve it itself.
- `apps/cli`: a `koklo mcp` command that serves the same tools over stdio for a local agent, relaying to the API.

**Acceptance criteria**
- Given a token of Léa (Designer), when her agent lists tools, then it sees the same tools as others, and
  `versions_sign` answers that this permission belongs to the owner and admins.
- Given `idea_publish` called over MCP, then the log records the action with the person and "through their agent".
- Given a revoked token, when the agent calls a tool, then it gets an authentication error.

**Out of scope**: the Agents app (sprint 9).

---

### KO-005 · Give operations to the Koklo agent and test parity

**Module** `core/agent`, `core/platform` · **Size** M · **Status** To do · **Depends on** KO-004

**Screens**: none.

**Why**: MCP parity must be guaranteed by a test, not by vigilance.

**To build**
- Generate agent tools (AI SDK `tool()`) from the registry, with the permissions of the person talking to Koklo.
- A parity test in CI: the sets of operations, oRPC routes, MCP tools and agent tools must be identical. The test
  names what is missing.
- An architecture test forbids a module from giving the agent a tool that is not an operation.

**Acceptance criteria**
- Given a route added by hand in `apps/api` without an operation, when CI runs, then the parity test fails and names
  the route.
- Given an `irreversible` operation called by the Koklo agent, then the conversation shows a confirmation card and
  nothing happens before approval.

---

### KO-006 · Set up organization, spaces, teams and scoped permissions

**Module** `core/platform` · **Size** L · **Status** To do · **Depends on** KO-002

**Screens**: `FinEquipeRoles` (role reference), `FinAgentsDroits` (same list for agents and apps). The space switcher
and space management have no board yet: nothing is shown in this ticket.

**Why**: partition from the foundation (ADR 0006) so Koklo can host other business areas tomorrow (sales, finance)
without reworking the model; one permission list for people, their agents and catalog apps.

**To build**
- Tables `core_spaces` (organization, template, name, lead), `core_teams` (space, name), `core_team_members`,
  `core_role_grants` (person, scope `organization` | `space` | `project`, scope id, role), `core_space_modules`
  (modules enabled per space), `core_shares` (a resource of one space shared with another, with the allowed view).
- `defineSpaceTemplate({ id, name, roles, defaultModules })` in the Kit; shipped templates: `product` (Product) and
  `client` (Client).
- Permissions named `module.read`, `module.write` or `module.<action>` (`project.read`, `idea.publish`,
  `versions.sign`), declared by each module.
- Roles: Owner and Admin on the organization; Developer and Designer in a Product space; Client (validates) and
  Viewer (reads, "Suivi" in the French UI) in a Client space.
- `can(actor, permission, resource)`: union of the roles on the scopes containing the resource, limited to modules
  enabled in the space; used by the three doors.
- When an organization is created, its Product space is created and its creator becomes its lead.
- Migration of current roles (`owner`, `admin`, `dev`, `designer`, `client`, `business` → Viewer).

**Acceptance criteria**
- Given a module declaring `tickets.write`, when listing the Developer role's permissions, then it is there.
- Given a Viewer of Salon Lumière's Client space, when they call a write operation, then they get `FORBIDDEN`.
- Given a project shared with Salon Lumière's Client space, when Marie lists projects, then she only sees that one,
  and no data of the Product space that is not shared.
- Given a module disabled in a space, then its operations are refused there, even to the Owner.

---

### KO-007 · Emit events and keep the activity log

**Module** `core/platform` · **Size** M · **Status** To do · **Depends on** KO-002

**Screens**: `FinJournal` (shape of entries, built in sprint 11).

**Why**: modules talk without importing each other, and every action leaves a readable trace.

**To build**
- `ctx.emit("idea.published", payload)` writes the event in the same transaction as the action (table
  `core_events`), then `pg_notify`; `ctx.on` subscribes a module, run by the worker (pg-boss) with retries.
- Activity log: every write operation produces an entry (who, through which door, what, when, which version), with a
  readable text provided by the module.
- The existing SSE stream `/events` also relays these events to screens.

**Acceptance criteria**
- Given an operation that fails after `emit`, then no event is published (transaction rolled back).
- Given a subscriber that crashes, then the event is replayed up to 5 times, then marked as failed, without blocking
  other subscribers.

---

### KO-008 · Give modules their tables and migrations

**Module** `core/kit`, `core/db` · **Size** M · **Status** To do · **Depends on** KO-002, KO-006

**Screens**: none.

**Why**: a module brings its data without touching the core schema, and no data leaks from one organization or space
to another.

**To build**
- `defineTable("tickets_sprints", …)`: adds `id`, `organization_id`, `space_id`, `created_at`, `updated_at`
  (`space_id` left out only for organization-wide data, declared as such); refuses a name that does not start with
  the module id.
- Migrations per module (`modules/<id>/src/db/migrations`), applied in dependency order by `pnpm db:migrate`.
- `ctx.db` filters automatically by organization and by the spaces the person can access; a query without that
  filter requires an explicit `ctx.db.unscoped()` call, flagged in review.

**Acceptance criteria**
- Given a module table without `organization_id` or `space_id` (and not declared organization-wide), when tests run,
  then the migration test fails.
- Given two organizations, each with sprints, when one lists its sprints, then it only sees its own.
- Given two spaces of the same organization, when a person of only one space reads a module table, then they only see
  the rows of their space and those shared with it.

---

### KO-009 · Build `@koklo/ui`: design tokens and base components

**Module** `core/ui` · **Size** L · **Status** To do · **Depends on** KO-001

**Screens**: `FinRegles` (rules, glossary, pagination), static board `FinComposants`, `FinPagination`, `FinFiche`.

**Why**: every app, including community apps, must get the same finish without redoing it.

**To build**
- Light and dark tokens (tinted background, raised white surfaces, text, borders, purple reserved for Koklo, one
  colour per app), Instrument Sans typography, radii, shadows, spacing.
- Components: `Button`, `IconButton`, `Table` (headers, clickable row, Version column), `Pagination` (10 per page,
  "11–20 sur 24", at most 7 page numbers, current page in black), `SearchField` ("/" shortcut, no-result state with
  "Demander à Koklo" and "Effacer"), `EmptyState`, `ErrorState`, `Skeleton`, `ProposalCard` (Dismiss / Edit / Accept,
  "Pourquoi Koklo le propose"), `ConfirmDialog`, `Tabs` (Sheet / YAML), `Menu`, `Segmented`, `Badge` (New, Changed,
  Retired).
- Rules built into components: no icon on user-created elements, no infinite scroll.
- A demo page in development (`/dev/ui`) showing each component in light and dark mode.

**Acceptance criteria**
- Given the `/dev/ui` page, when the comparison bench runs, then each component matches `FinComposants` within 4 px.
- Given a table of 24 rows, then pagination shows "1–10 sur 24" and three pages.
- Given dark mode, then no text has a contrast below 4.5:1 (axe test).

---

### KO-010 · Build the desktop: pages, dock, floating bars, windows

**Module** `core/shell` · **Size** L · **Status** To do · **Depends on** KO-009

**Screens**: `FinBarres`, `FinPleinEcran`, `FinPleinEcranDock`, `FinPleinEcranKoklo`, `FinBureauCadrage`,
`FinBureauPage2`, `FinBureauSombre`.

**Why**: the desktop is the backbone of Koklo; every module plugs into it without recoding anything.

**To build**
- Desktop in pages with dots above the dock (page 1: journey apps; page 2: other apps and the catalog); app grid and
  widget slots provided by modules.
- Fixed dock (Koklo, Desktop | journey apps | Settings); floating top and left bars; breadcrumb project →
  organization.
- Windows: open, move, resize, full screen, green / yellow / red buttons, app name in the header in full screen; open
  windows in the URL (already the case), positions remembered per person.
- In full screen, dock and bars hide in the edges and come back when the pointer gets close (not while a panel is
  open).

**Acceptance criteria**
- Given a module declaring an app, when it is enabled, then its tile appears on the right page without touching the
  shell.
- Given a full-screen window, when the pointer gets within 8 px of the bottom edge, then the dock comes back.
- Given a page reload, then open windows and their positions are restored.

---

### KO-011 · Add search, notifications, banner, right-click and quick actions

**Module** `core/shell` · **Size** M · **Status** To do · **Depends on** KO-010

**Screens**: `FinRecherche`, `FinNotifications`, `FinToast`, `FinMenuBureau`, `FinActionsRapides`,
`FinActionsRapidesMarie`.

**To build**
- ⌘K search: each module provides a result source (optional `search` operation), results grouped.
- Bell and notification panel (table `core_notifications`, read / unread), transient banner.
- Right-click on the desktop ("Changer le fond d'écran" opens Settings › Appearance once it exists).
- Avatar panel in 4 blocks: identity; Do not disturb and light / dark Appearance; Organization (team only);
  Settings ⌘, / My agents / Sign out. For a client: My account, Sign out.

**Acceptance criteria**
- Given Do not disturb on, then a moon badge shows on the avatar and no banner appears.
- Given a client, when she opens the avatar, then she sees neither Organization nor My agents.

---

### KO-012 · Open any app, even before its stage

**Module** `core/shell` · **Size** S · **Status** To do · **Depends on** KO-010

**Screens**: `FinIdeeAppAVenir`.

**Why**: no padlocks; people can wander, and the app says what is needed first.

**To build**
- A module can declare `availableWhen`; until the condition is met, its window opens on a shared screen that says
  what the app will be for, what is needed first ("Il faudra d'abord cadrer l'idée") and a button to the app that
  unlocks it.

**Acceptance criteria**
- Given a project without a published idea, when opening Tickets, then the "coming up" screen shows with a button to
  Idea, and no padlock icon exists anywhere.

---

### KO-013 · Route every UI text through a message catalog

**Module** `core/kit`, `core/ui` · **Size** M · **Status** To do · **Depends on** KO-002

**To build**
- One catalog per module (`src/messages/fr.json`, `src/messages/en.json`), compiled and typed (Paraglide JS), keys
  `module.area.meaning`.
- French is the reference language (the mockups' language); English ships from v0.1.0. A test checks both catalogs
  have the same keys.
- A test: no hard-coded text in a `ui/` folder (analysis of JSX literals).
- The language follows the person's setting, then the browser.

**Acceptance criteria**
- Given a `<p>Bonjour</p>` in `modules/idea/src/ui`, when CI runs, then the test fails and names the file and line.
- Given a key present in `fr.json` and missing in `en.json`, when CI runs, then the test fails and names the key.

---

### KO-014 · Compare each screen with its board in CI

**Module** `e2e/` · **Size** L · **Status** To do · **Depends on** KO-010, KO-016

**Screens**: every `Fin*` board used by tickets.

**Why**: "done" means "matches the mockup", not "it works".

**To build**
- Export reference captures of each board (light, dark, desktop 1440 px, phone 390 px) to
  `docs/screens/<Board>.<variant>.png`, with a `docs/screens/index.json` file (board → module, ticket, demo state).
  Captures are versioned in the repository (Jo's decision, 2026-12-13).
- Playwright tests that open each screen in the board's demo state, capture and compare (pixelmatch); drift report
  with both images side by side and overlaid, like the `FinTicketsComparer` screen.
- A local command `pnpm e2e:screens <Board>` for the coding agent.

**Acceptance criteria**
- Given a button 6 px off its board, when CI runs, then the report flags the drift and the check fails.
- Given a ticket naming a board missing from `docs/screens/index.json`, then the consistency test fails.

---

### KO-015 · Create a module with one command

**Module** `templates/`, `apps/cli` · **Size** M · **Status** To do · **Depends on** KO-002, KO-013

**To build**
- `pnpm koklo new module <id>` creates a complete module from `templates/module`: manifest, one operation, a window
  with a left sidebar, a widget, message catalogs, tests (domain, operation, parity), README.
- The new module shows up on the desktop in development with no other step.

**Acceptance criteria**
- Given `pnpm koklo new module notes`, when running `pnpm test`, then the new module's tests pass.
- Given an invalid id (`Notes`), then the command refuses and states the naming rule.

---

### KO-016 · Run Koklo with demo data and a simulated AI

**Module** `core/db`, `core/llm` · **Size** M · **Status** To do · **Depends on** KO-008

**Why**: contribute without a GitHub account or an AI key, and reproduce the boards' states exactly.

**To build**
- `pnpm seed`: organization Atelier Lumière (Awa Diallo owner, Moussa Keita, Karim Haddad, Léa Martin), client Marie
  Lefèvre, a hair salon project; each module provides its seed.
- Named states (`pnpm seed --state idea-published`) that reproduce the boards' states, used by KO-014.
- A simulated AI provider (recorded answers) enabled with `KOKLO_LLM=fake`, taken from `@koklo/domain/testing`.

**Acceptance criteria**
- Given a fresh clone, when following the README (`docker compose up -d`, `pnpm install`, `pnpm seed`, `pnpm dev`),
  then Awa's desktop opens without any external account.

---

### KO-017 · Measure operations and queues

**Module** `core/platform`, `apps/worker` · **Size** S · **Status** To do · **Depends on** KO-003

**To build**
- Structured logs (pino) and OpenTelemetry traces: one trace per operation (door, module, duration, result), per
  pg-boss job and per AI call (tokens, cost).
- Export disabled by default, enabled through an environment variable.

**Acceptance criteria**
- Given `OTEL_EXPORTER_OTLP_ENDPOINT` set, when an operation is called over MCP, then a trace carries
  `koklo.door=mcp` and the operation id.

---

### KO-018 · Enforce naming conventions with tooling

**Module** repository · **Size** S · **Status** To do · **Depends on** KO-001

**To build**
- Rename React files to kebab-case (`Desktop.tsx` → `desktop.tsx`).
- Biome `useFilenamingConvention` (kebab-case), commitlint (Conventional Commits in English, scope = module or core
  folder), branch name check in CI.
- Guide [`docs/guides/naming.md`](../guides/naming.md) linked from `CONTRIBUTING.md`.

**Acceptance criteria**
- Given a `TicketCard.tsx` file, when Biome runs, then it fails.

---

### KO-019 · Port what exists (minimal Functional app, conflicts, settings) to the Kit

**Module** `modules/functional`, `modules/settings`, `core/shell` · **Size** M · **Status** To do ·
**Depends on** KO-003, KO-010

**Why**: keep a single way of doing things; hand-written routes disappear.

**To build**
- Routes `spec.*`, `sync.*`, `conflicts.*`, `settings.llm.*`, `github.*`, `projects.*`, `me` become operations of the
  core or of temporary modules (`functional`, `settings`, `project-info`).
- The sync indicator and conflict resolution move to the shell.
- The old hand-written `router.ts` is deleted once the parity test is green.

**Acceptance criteria**
- Given the current API integration tests, then they pass on the new operations.
- Given the file `apps/api/src/router.ts`, then it no longer exists.

---

### KO-020 · Translate the remaining French in the code to English

**Module** repository · **Size** M · **Status** To do · **Depends on** KO-001, KO-013

**Why**: Koklo targets contributors worldwide; the repository is in English (Jo's rule, 2026-12-13).

**To build**
- Code comments, JSDoc, test names and log messages in English across `apps/`, `core/`, `connectors/`, `packages/`.
- Package READMEs (`connectors/github`, `core/spec-format`, `packages/rules`, `core/config`) and
  `ENGINEERING-EVIDENCE.md` in English.
- `docs/domain-model.md` and ADR 0011 (`docs/adr/0011-llm-port-and-untrusted-data.md`), written before the rule,
  in English.
- User-facing error messages currently written in French in the API move to message catalogs (KO-013), with a
  French and an English text.

**Acceptance criteria**
- Given a search for common French words in comments (`le`, `la`, `des`, `une` as whole words) outside `messages/`
  and quoted mockup texts, then nothing is left.

---

### KO-021 · Keep a linear history with `develop` first

**Module** repository, `.github/` · **Size** S · **Status** To do · **Depends on** —

**Why**: `develop` deploys to staging and `main` to production; Jo wants every pull request to go through `develop`
and a linear history made of rebases only (2026-12-13).

**To build**
- Repository settings: "Rebase and merge" only (squash and merge commits off). Branch protection and rulesets are not
  available on the current private plan; CI makes up for it.
- CI check `pr-base`: a pull request whose base is `main` fails, except a release-please pull request
  (`release-please--branches--main`).
- CI check `linear-history`: a pull request containing a merge commit fails (`git rev-list --merges
  origin/develop..HEAD` must be empty).
- Workflow `promote.yml` (manual run): fast-forwards `main` to a chosen `develop` commit with
  `git merge --ff-only`, and refuses otherwise. GitHub's "Rebase and merge" rewrites commit ids, so a
  `develop → main` pull request would split the two histories: promotion never goes through a pull request.
- After the release pull request is merged on `main`, the same workflow brings `develop` back on top of `main`: a
  fast-forward when `develop` has not moved, otherwise a rebase of the new `develop` commits onto `main`
  (`--force-with-lease`); open pull requests then rebase on `develop`, as they do anyway.
- `CONTRIBUTING.md` (section "Branches and history") and [`naming.md`](../guides/naming.md) describe the flow.

**Acceptance criteria**
- Given a pull request based on `main` that is not the release pull request, then the `pr-base` check fails.
- Given a branch that merged `develop` into itself, then the `linear-history` check fails.
- Given `develop` ahead of `main`, when `promote.yml` runs, then `main` points to the same commit as `develop` and
  `git log --merges main` shows no new merge commit.
- Given the release pull request merged on `main`, then `develop` contains the release commit and the next promotion
  is a fast-forward.
