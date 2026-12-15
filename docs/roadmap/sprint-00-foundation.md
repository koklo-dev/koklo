# Sprint 0 · Extensible foundation

**Duration**: three weeks · **Version**: v0.1.0 · **Goal**: lay down the Kit, the three doors, spaces and the desktop,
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
| KO-013 | Route every UI text through a message catalog, with plurals | M |
| KO-014 | Compare each screen with its board in CI | L |
| KO-015 | Create a module with one command | M |
| KO-016 | Run Koklo with demo data and a simulated AI | M |
| KO-017 | Measure operations and queues | S |
| KO-018 | Enforce naming conventions with tooling | S |
| KO-019 | Port what exists (minimal Functional app, conflicts, settings) to the Kit | M |
| KO-020 | Translate the remaining French in the code to English | M |
| KO-021 | Keep a linear history with `develop` first | S |
| KO-022 | Remember each person's language, time zone and formats | M |
| KO-023 | Show dates, numbers and amounts in the person's locale and time zone | M |
| KO-024 | Store messages, not sentences, in the log, notifications and emails | S |
| KO-025 | Make the desktop usable with the keyboard and a screen reader | M |
| KO-026 | Limit request rates and AI spending on the three doors | M |
| KO-027 | Let every module export and erase a person's data | M |
| KO-028 | Keep the desktop standing when an app fails or the connection drops | S |
| KO-029 | Check secrets, dependencies, code and images in CI | M |

Languages, formats and time zones follow [ADR 0007](../adr/0007-languages-and-time-zones.md).

---

### KO-001 · Reorganise the repository into core, modules and connectors

**Module** repository · **Size** L · **Status** In review · **Depends on** —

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

**Module** `core/kit` · **Size** L · **Status** In review · **Depends on** KO-001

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

**Module** `core/platform`, `apps/api` · **Size** L · **Status** In review · **Depends on** KO-002, KO-006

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

**Module** `core/platform`, `apps/api`, `apps/cli` · **Size** L · **Status** In review · **Depends on** KO-003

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

**Module** `core/agent`, `core/platform` · **Size** M · **Status** In review · **Depends on** KO-004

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

**Module** `core/platform` · **Size** L · **Status** In review · **Depends on** KO-002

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

**Module** `core/platform` · **Size** M · **Status** In review · **Depends on** KO-002

**Screens**: `FinJournal` (shape of entries, built in sprint 11).

**Why**: modules talk without importing each other, and every action leaves a readable trace.

**To build**
- `ctx.emit("idea.published", payload)` writes the event in the same transaction as the action (table
  `core_events`), then `pg_notify`; `ctx.on` subscribes a module, run by the worker (pg-boss) with retries.
- Activity log: every write operation produces an entry (who, through which door, what, when, which version), with a
  message key and parameters provided by the module, rendered in the reader's language (KO-024).
- The existing SSE stream `/events` also relays these events to screens.

**Acceptance criteria**
- Given an operation that fails after `emit`, then no event is published (transaction rolled back).
- Given a subscriber that crashes, then the event is replayed up to 5 times, then marked as failed, without blocking
  other subscribers.

---

### KO-008 · Give modules their tables and migrations

**Module** `core/kit`, `core/db` · **Size** M · **Status** In review · **Depends on** KO-002, KO-006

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

**Module** `core/ui` · **Size** L · **Status** In review · **Depends on** KO-001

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
- Layout written with CSS logical properties only (`margin-inline-start`, `inset-inline-end`), so a right-to-left
  language needs no rework (ADR 0007); a Biome or Stylelint rule refuses physical properties.
- Every animated component honours `prefers-reduced-motion`.
- A demo page in development (`/dev/ui`) showing each component in light and dark mode.

**Acceptance criteria**
- Given the `/dev/ui` page, when the comparison bench runs, then each component matches `FinComposants` within 4 px.
- Given a table of 24 rows, then pagination shows "1–10 sur 24" and three pages.
- Given dark mode, then no text has a contrast below 4.5:1 (axe test).

---

### KO-010 · Build the desktop: pages, dock, floating bars, windows

**Module** `core/shell` · **Size** L · **Status** In review · **Depends on** KO-009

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
  open), and also when keyboard focus reaches them (KO-025).

**Acceptance criteria**
- Given a module declaring an app, when it is enabled, then its tile appears on the right page without touching the
  shell.
- Given a full-screen window, when the pointer gets within 8 px of the bottom edge, then the dock comes back.
- Given a page reload, then open windows and their positions are restored.

---

### KO-011 · Add search, notifications, banner, right-click and quick actions

**Module** `core/shell` · **Size** M · **Status** In review · **Depends on** KO-010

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

**Module** `core/shell` · **Size** S · **Status** In review · **Depends on** KO-010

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

**Module** `core/kit`, `core/ui` · **Size** M · **Status** In review · **Depends on** KO-002

**To build**
- One catalog per module (`src/messages/fr.json`, `src/messages/en.json`), compiled and typed with Paraglide JS
  (`@inlang/paraglide-js` 3.x), keys `module.area.meaning`. Messages use ICU MessageFormat 1
  (plugin `@inlang/plugin-icu1`) for plurals and selects: `{count, plural, one {# critère}
  other {# critères}}`. No string concatenation to build a sentence.
- The same compiled messages run in the browser, the API, the worker and email templates; `ctx.t` in the Kit
  translates in the actor's language (ADR 0007).
- French is the reference language (the mockups' language); English ships from v0.1.0. A test checks both catalogs
  have the same keys.
- A test: no hard-coded text in a `ui/` folder (analysis of JSX literals).
- The language follows the resolution order of ADR 0007 (person, organization, request, `en`); the shell sets `lang`
  and `dir` on the document.

**Acceptance criteria**
- Given a `<p>Bonjour</p>` in `modules/idea/src/ui`, when CI runs, then the test fails and names the file and line.
- Given a key present in `fr.json` and missing in `en.json`, when CI runs, then the test fails and names the key.
- Given a message "1 critère" / "3 critères", when rendered in French and English for 0, 1 and 3, then each uses
  the right plural form.

---

### KO-014 · Compare each screen with its board in CI

**Module** `e2e/` · **Size** L · **Status** In review · **Depends on** KO-010, KO-016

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

**Module** `templates/`, `apps/cli` · **Size** M · **Status** In review · **Depends on** KO-002, KO-013

**To build**
- `pnpm koklo new module <id>` creates a complete module from `templates/module`: manifest, one operation, a window
  with a left sidebar, a widget, message catalogs, tests (domain, operation, parity), README.
- The new module shows up on the desktop in development with no other step.

**Acceptance criteria**
- Given `pnpm koklo new module notes`, when running `pnpm test`, then the new module's tests pass.
- Given an invalid id (`Notes`), then the command refuses and states the naming rule.

---

### KO-016 · Run Koklo with demo data and a simulated AI

**Module** `core/db`, `core/llm` · **Size** M · **Status** In review · **Depends on** KO-008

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

**Module** `core/platform`, `apps/worker` · **Size** S · **Status** In review · **Depends on** KO-003

**To build**
- Structured logs (pino) and OpenTelemetry traces: one trace per operation (door, module, duration, result), per
  pg-boss job and per AI call (tokens, cost).
- Export disabled by default, enabled through an environment variable.

**Acceptance criteria**
- Given `OTEL_EXPORTER_OTLP_ENDPOINT` set, when an operation is called over MCP, then a trace carries
  `koklo.door=mcp` and the operation id.

---

### KO-018 · Enforce naming conventions with tooling

**Module** repository · **Size** S · **Status** In review · **Depends on** KO-001

**To build**
- Rename React files to kebab-case (`Desktop.tsx` → `desktop.tsx`).
- Biome `useFilenamingConvention` (kebab-case), commitlint (Conventional Commits in English, scope = module or core
  folder), branch name check in CI.
- Guide [`docs/guides/naming.md`](../guides/naming.md) linked from `CONTRIBUTING.md`.

**Acceptance criteria**
- Given a `TicketCard.tsx` file, when Biome runs, then it fails.

---

### KO-019 · Port what exists (minimal Functional app, conflicts, settings) to the Kit

**Module** `modules/functional`, `modules/settings`, `core/shell` · **Size** M · **Status** In review ·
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

**Module** repository · **Size** M · **Status** In review · **Depends on** KO-001, KO-013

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

**Module** repository, `.github/` · **Size** S · **Status** In review · **Depends on** —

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

---

### KO-022 · Remember each person's language, time zone and formats

**Module** `core/platform`, `core/kit` · **Size** M · **Status** In review · **Depends on** KO-002, KO-006, KO-013

**Screens**: none in sprint 0. The settings screens come in sprint 12 (`FinReglages*`, `FinMarieReglages*`), once
the mockups show the time zone and formats (see ADR 0007).

**Why**: an agency in Lomé, a developer in Montréal and a client in Lyon each read Koklo in their language and at
their time, from the first day.

**To build**
- Columns on the person: `locale` (BCP 47, e.g. `fr-FR`), `format_region` (optional override, e.g. `FR`),
  `time_zone` (IANA). On the organization: `default_locale`, `default_time_zone`. Validation with zod:
  supported interface languages, `Intl.supportedValuesOf("timeZone")`.
- Resolution order shared by the three doors (ADR 0007): person, organization, request (`Accept-Language` negotiated
  with `@formatjs/intl-localematcher`; the screen sends the browser's time zone in a header), then `en` and `UTC`.
- Until the person confirms them at onboarding (KO-110), the detected language and time zone are used for the
  session but not saved as the person's choice; the organization's defaults are copied from its creator's
  confirmed values.
- Kit context: `ctx.locale`, `ctx.timeZone`, `ctx.t`, `ctx.format` (KO-023). An MCP token or the Koklo agent acting
  for a person uses that person's values.
- Operations `account.setPreferences` and `organization.setDefaults` (no screen yet; usable over MCP).

**Acceptance criteria**
- Given a browser in `en-US` and `America/Toronto`, when a person signs in for the first time and has not confirmed
  yet, then `ctx.locale` is `en-US` and `ctx.timeZone` is `America/Toronto`, and their account stores nothing.
- Given a time zone `Mars/Olympus`, when calling `account.setPreferences`, then it is refused with `INVALID`.
- Given Léa with no time zone set and an organization in `Africa/Lome`, then `ctx.timeZone` is `Africa/Lome`.

**Operations**: `account.setPreferences` (the person themself, write), `organization.setDefaults` (Owner and Admin,
write).

**Data**: migration adding the columns above to `users` and `organizations`.

---

### KO-023 · Show dates, numbers and amounts in the person's locale and time zone

**Module** `core/ui`, `core/kit` · **Size** M · **Status** In review · **Depends on** KO-022

**Screens**: `FinRegles` (dates in tables and the log), `FinJournal`, `FinNotifications`.

**Why**: "3 mars à 14 h" for Marie in Lyon and "Mar 3, 2:00 PM" for a developer in Toronto, for the same instant.

**To build**
- `@koklo/kit/format`: thin wrappers over `Intl` (`DateTimeFormat` with `timeZone`, `NumberFormat` for numbers,
  percentages, currencies and units, `RelativeTimeFormat` for "il y a 5 min", `ListFormat`), cached per locale.
- React hooks and components in `@koklo/ui`: `useFormat()`, `<DateTime>`, `<RelativeTime>` (with the exact date in a
  tooltip), `<Money>`, `<Duration>`.
- Calendar dates (deadlines, sprint days) are `date` columns with the time zone they belong to; conversions and
  arithmetic use Temporal (`temporal-polyfill` until native everywhere). A lint rule forbids `toLocaleString`,
  `new Date().getHours()`-style calls and `Date` arithmetic outside `@koklo/kit/format`.
- Money is an integer in minor units plus an ISO 4217 currency code (`defineTable` helper `money()`).
- Scheduled jobs that target a person ("résumé du matin" at 8:00) are planned in that person's time zone, and move
  when daylight saving time changes.

**Acceptance criteria**
- Given the instant `2026-03-03T13:00:00Z`, then Marie (`fr-FR`, `Europe/Paris`) sees "3 mars 2026 à 14:00" and a
  person in `en-US`, `America/Toronto` sees "Mar 3, 2026, 8:00 AM".
- Given a sprint ending on `2026-02-17` in `Africa/Lome`, then a person in `America/Toronto` still sees 17 February.
- Given a morning summary at 8:00 for a person in `Europe/Paris`, then it is sent at 7:00 UTC in winter and 6:00 UTC
  in summer.
- Given `new Date().toLocaleString()` in a module, when CI runs, then the lint fails.

---

### KO-024 · Store messages, not sentences, in the log, notifications and emails

**Module** `core/platform` · **Size** S · **Status** In review · **Depends on** KO-007, KO-011, KO-013

**Why**: Moussa reads the log in English and Awa in French; a sentence frozen in the writer's language at writing time
cannot be shown to both.

**To build**
- `core_events`, the activity log and `core_notifications` store `{ key, params }` (params typed by the message), never
  a rendered sentence. Values that must not be translated (names, titles typed by people) stay parameters.
- Rendering happens when reading, in the reader's language and time zone; emails are rendered at sending time in the
  recipient's language and time zone (KO-108).
- A missing key at read time (module removed) falls back to a generic "Action in {module}" message, never an error.

**Acceptance criteria**
- Given Awa (`fr`) publishing the idea, when Moussa (`en`) opens the log, then he reads the entry in English.
- Given the `core_notifications` table, then it has no column holding a rendered sentence (schema test).

---

### KO-025 · Make the desktop usable with the keyboard and a screen reader

**Module** `core/ui`, `core/shell`, `e2e/` · **Size** M · **Status** In review · **Depends on** KO-009, KO-010

**Why**: accessibility added at the end costs a rewrite of every component; built into the base components, every
app, community apps included, gets it for free. It is also required by many public and large clients (WCAG 2.2 AA).

**To build**
- Base components built on accessible primitives (focus trap in dialogs, roving focus in menus and tabs, labelled
  icon buttons), with visible focus in light and dark.
- Desktop and windows by keyboard: Tab order bar → desktop → dock, "Skip to content", ⌘K, Escape closes the top
  panel, a shortcut to cycle windows, focus returned to the opener when a window closes.
- Floating bars and dock come back on keyboard focus in full screen (KO-010).
- Live region for banners and Koklo's streamed answers.
- axe checks run on every board state of KO-014; a serious or critical violation fails CI.

**Acceptance criteria**
- Given the desktop, when using only the keyboard, then a person can open Idea, write, close the window and come back
  to the tile that opened it.
- Given any screen compared in KO-014, then axe reports no serious or critical violation.

---

### KO-026 · Limit request rates and AI spending on the three doors

**Module** `core/platform`, `core/llm` · **Size** M · **Status** In review · **Depends on** KO-003, KO-004, KO-005

**Why**: the MCP server opens in this sprint; one looping local agent must not slow everyone down or burn the
organization's AI budget. The hosted offer has to hold the load from the start.

**To build**
- Rate limits per person, per agent token and per organization, applied in the registry for the three doors, stored
  in PostgreSQL (no Redis needed at first, swappable through a port); `429` with `Retry-After`, translated message on
  screen, structured error over MCP.
- Stricter limits on sign-in, email code and invitation routes.
- AI budget per organization (monthly ceiling, optional), checked before each call; usage already recorded per call
  (KO-017) feeds it.
- Limits configured by environment variables, with defaults suited to a small self-hosted instance.

**Acceptance criteria**
- Given an agent token calling `idea.read` beyond its limit, then it gets a rate-limit error with a retry delay, and
  other people of the organization are not slowed down.
- Given an organization over its monthly AI ceiling, when Koklo is asked to propose, then the person sees a
  translated message and no provider call is made.

---

### KO-027 · Let every module export and erase a person's data

**Module** `core/kit`, `core/platform` · **Size** M · **Status** In review · **Depends on** KO-002, KO-008

**Screens**: none in sprint 0. "Vos données" (`FinMarieReglages`) and the organization export come with Settings in
sprint 12.

**Why**: GDPR gives every person the right to get and erase their data; if each module does not say from the start
what it holds, nobody can answer that request later.

**To build**
- `defineModule({ privacy: { exportPerson, erasePerson, exportOrganization } })`: each module says what it holds about
  a person and how to anonymise it (authors replaced by "Former member", content kept when it belongs to the
  project).
- Startup refuses a module that declares a table with a person column and no `privacy` handler.
- Operations `account.exportData` (archive of JSON files, prepared by a job, link by email) and `account.erase`
  (irreversible, with confirmation); `organization.export` for Owners.
- Retention: sessions, email codes and expired invitations are purged by a daily job.

**Acceptance criteria**
- Given a module table with a `user_id` column and no `privacy` handler, when the API starts, then it refuses and
  names the module.
- Given Léa erased, then the log shows "Ancien membre" for her past actions and no table still holds her email.

**Operations**: `account.exportData` (the person, write), `account.erase` (the person or an Owner, irreversible),
`organization.export` (Owner, write).

---

### KO-028 · Keep the desktop standing when an app fails or the connection drops

**Module** `core/shell`, `core/platform` · **Size** S · **Status** In review · **Depends on** KO-010

**Screens**: `FinComposants` (error states, banner).

**Why**: with community apps, one broken app must never take the whole desktop down, and a person must know when
Koklo is offline.

**To build**
- An error boundary per window and per widget: the failing app shows the shared error state with "Recharger l'app";
  the rest of the desktop keeps working.
- Every request carries a correlation id, logged with the trace (KO-017) and shown in error states ("Code : 7F3A")
  so support can find it.
- Connection lost (SSE or requests failing): a banner "Connexion perdue, nouvelle tentative…", automatic reconnect
  with backoff, and unsaved input kept in the window.

**Acceptance criteria**
- Given a widget that throws while rendering, then only that widget shows the error state.
- Given the API stopped for 10 s, then the banner appears, and disappears by itself when the API is back.

---

### KO-029 · Check secrets, dependencies, code and images in CI

**Module** repository, `.github/` · **Size** M · **Status** In review · **Depends on** KO-001

**Why**: review by people and agents misses leaked keys, vulnerable packages and risky code; Jo wants free automatic
checks on the private repository as another guarantee of quality and security (2026-12-14).

**To build**
- Workflow `security.yml`, on every pull request, on pushes to `develop` and `main`, every Monday and by hand. Each
  tool is downloaded at a pinned version and checked against its release checksums; permissions are read-only.
- **Secrets**: gitleaks CLI (the gitleaks GitHub Action asks organizations for a licence key) scans the pull
  request's commits, and the whole history elsewhere. Fake secrets in tests are allowed in `.gitleaks.toml`, matched
  by value and limited to `test/` folders.
- **Dependencies**: Dependabot (`.github/dependabot.yml`) opens grouped weekly pull requests against `develop` for npm
  (pnpm), GitHub Actions and Docker base images, with `build(deps)`, `build(deps-dev)` and `ci(deps)` commits.
  OSV-Scanner checks `pnpm-lock.yaml`; exceptions in `osv-scanner.toml` carry a reason and an expiry date.
- **Code**: Semgrep CE with the public rulesets `p/typescript`, `p/react`, `p/nodejs`, `p/secrets`,
  `p/github-actions` and `p/dockerfile`, no account and no metrics. Exceptions: `.semgrepignore` for paths,
  `nosemgrep: <rule-id>` with a reason for a single line. The mutable action tag rule is excluded: actions stay on
  major tags, updated by Dependabot.
- **Coverage**: every package with tests runs `vitest run --coverage` (v8) with thresholds. The packages that had none
  (`apps/api`, `apps/worker`, `apps/web`, `core/sync`) get a floor just below today's values; it is raised as tests
  are added, never lowered (`CONTRIBUTING.md`).
- **Images**: Trivy scans the `api`, `worker` and `web` images built from the Dockerfile and fails on HIGH or
  CRITICAL vulnerabilities that have a fix (`--ignore-unfixed`); it also checks the Dockerfile. Exceptions in
  `.trivyignore`, each with a reason and an expiry date; build tools that are never run (esbuild and tsc binaries
  pulled in by better-auth's optional peers) are skipped in `trivy.yaml`. The runtime images apply Alpine security fixes and drop
  npm, npx, corepack and yarn, which only the build needs.
- `CONTRIBUTING.md` shows how to run each check locally.

**Acceptance criteria**
- Given a commit that adds a real-looking API key outside the allowlist, then the `Secrets (gitleaks)` check fails.
- Given a lockfile with a known vulnerable version and no exception, then the `Dependencies (OSV-Scanner)` check
  fails.
- Given a package whose coverage drops below its threshold, then `pnpm test` fails in CI.
- Given an image with a fixable HIGH vulnerability, then its `Image … (Trivy)` check fails.
- Given the Monday schedule, then the four checks run on `develop` without any push.

**Later**
- CodeQL (GitHub code scanning) and SonarCloud when the repository goes public: both are free for public
  repositories only. Semgrep and Trivy results can then also be uploaded as SARIF to the Security tab.
