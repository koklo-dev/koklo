# Koklo

From idea to delivery: spec, data, architecture, design, code and client follow-up in a single space, designed like
an operating system (a desktop, apps, several windows open at once).

This repository is the new foundation of Koklo. The legacy version lives in `koklo-dev/koklo-legacy-2`.

## The principle: database first, GitHub next

Every change is written to the database within the request (a few milliseconds), with one version per element. A
worker then groups pending changes and writes a single commit to the project's spec repository. What is pushed
outside Koklo is imported back element by element, with a three-way merge. Screens receive every change in real time
over SSE. See [ADR 0001](docs/adr/0001-database-first.md).

```
Window ──change + version──▶ API (Hono) ──transaction──▶ Postgres (elements, log, NOTIFY)
   ▲                                                         │            │
   └──────────── SSE stream ◀── LISTEN ──────────────────────┘            │ pg-boss job (3 s)
                                                                          ▼
                                              GitHub ◀── one batched commit ── sync worker
                                                     ──── foreign push ──▶ import and merge
```

## Getting started

Requirements: Node 22.18 or later, pnpm 10, Docker (or your own Postgres 16), git. No GitHub account and no AI key
are needed.

```bash
docker compose up -d   # Postgres on localhost:5432, Mailpit (emails) on http://localhost:8025
pnpm install
pnpm seed              # demo data: Atelier Lumière and its booking project
pnpm dev               # API on :4000, sync worker, screen on http://localhost:5173
```

Then open <http://localhost:5173/api/dev/sign-in/awa>: you are Awa Diallo. She belongs to two organizations, so you first
pick one (Atelier Lumière, then Studio Nord); the other people open straight on their desktop.
`pnpm seed` prints the same link for every demo person:

| Person        | Role                                               | Sign in                   |
| ------------- | -------------------------------------------------- | ------------------------- |
| Awa Diallo    | owner of Atelier Lumière, developer at Studio Nord | `/api/dev/sign-in/awa`    |
| Moussa Keita  | developer                                          | `/api/dev/sign-in/moussa` |
| Karim Haddad  | developer                                          | `/api/dev/sign-in/karim`  |
| Léa Martin    | designer                                           | `/api/dev/sign-in/lea`    |
| Marie Lefèvre | client, Salon Lumière                              | `/api/dev/sign-in/marie`  |

The project "Portail de réservation" (a hair salon booking portal) belongs to the Product space and is shared with
Salon Lumière's Client space, so Marie sees it too.

**Settings.** `pnpm dev` and `pnpm seed` read the committed development defaults in [`dev.env`](dev.env), then a
`.env` file if you create one (copy [`.env.example`](.env.example)); a variable set in `.env` wins over `dev.env`.
The shipped image reads neither.

- `GIT_MODE=local`: each project is synced with a bare git repository under `apps/worker/.koklo/git/`, no GitHub App
  needed. Clone that repository, push a change to it, then click "Réessayer" in the sync indicator: it is imported.
- `KOKLO_LLM=fake`: the simulated AI answers with recorded replies (`@koklo/llm/testing`), with no key and no network.
  Remove it to use the organization's own AI keys.
- `KOKLO_DEV_SIGN_IN=1`: the `/api/dev/sign-in/<person>` links above. They exist only in development: with this flag
  and `NODE_ENV=production` or an `APP_ENV` other than `development`, the API refuses to start.
- `KOKLO_PREVIEW_MODULES=framing,functional,review,versions,design,mockups,data,technical,architecture,tickets,acceptance,agents`: turns on the modules of the version being built
  ([preview modules](docs/guides/preview-modules.md)) and, with `framing`, the `versions.list` and `versions.create`
  operations. Off unless listed.

- `LOG_LEVEL` (`info` by default): the API and the worker write structured JSON logs (pino) on stdout, in English,
  with the trace and span ids when traces are exported. `debug` also logs every operation call and every job.
- `OTEL_EXPORTER_OTLP_ENDPOINT` (unset by default): exports OpenTelemetry traces over OTLP/HTTP, e.g.
  `http://localhost:4318`. Unset, nothing leaves the process. One span per operation call on every door
  (`koklo.door`, `koklo.operation`, `koklo.module`, `koklo.duration_ms`, `koklo.result`, `koklo.error`), per pg-boss
  job in the worker, and per AI call (provider, model, tokens, cost). `OTEL_EXPORTER_OTLP_HEADERS` and the other
  standard `OTEL_*` exporter variables apply; `OTEL_SERVICE_NAME` overrides `koklo-api` or `koklo-worker`.

- Rate limits (KO-026), counted in PostgreSQL and shared by every API process: operation calls per minute per person
  (`KOKLO_RATE_LIMIT_PERSON_PER_MINUTE`, 300), per agent token (`KOKLO_RATE_LIMIT_AGENT_TOKEN_PER_MINUTE`, 120) and per
  organization (`KOKLO_RATE_LIMIT_ORGANIZATION_PER_MINUTE`, 1200), on all three doors; AI key checks (KO-104) per
  organization per minute (`KOKLO_RATE_LIMIT_AI_KEY_CHECKS_PER_MINUTE`, 10) and at once on a process
  (`KOKLO_AI_KEY_CHECKS_CONCURRENT`, 2); sign-in, email code and
  invitation routes per client address (`KOKLO_RATE_LIMIT_AUTH_PER_15_MINUTES`, 20, read from the last
  `X-Forwarded-For` entry, so keep the API behind the bundled Caddy) and sign-in emails per email address, whoever
  asks (`KOKLO_RATE_LIMIT_AUTH_EMAIL_PER_HOUR`, 5; the same limit applies to the invitation emails one address receives), and
  invitation emails per organization and day (`KOKLO_RATE_LIMIT_INVITATIONS_PER_DAY`, 100); the public invitation page and its "ask for a new invitation" request per client address (`KOKLO_RATE_LIMIT_INVITATION_PAGE_PER_15_MINUTES`, 60); the messages a client of the agency writes to Koklo (KO-308), per person (`KOKLO_RATE_LIMIT_CLIENT_MESSAGES_PER_10_MINUTES`, 10, and `KOKLO_RATE_LIMIT_CLIENT_MESSAGES_PER_DAY`, 40), since the agency's AI key pays for them. `0` turns a limit off. A refused call gets HTTP
  429 with `Retry-After` and a translated message; over MCP, a tool error with `code: "RATE_LIMITED"` and
  `retryAfterSeconds`.
- Emails (KO-108): the API queues them and the worker sends them over SMTP, in the recipient's language and time zone.
  `KOKLO_SMTP_URL` (`smtps://user:password@host:465`, or `smtp://localhost:1025` for Mailpit) and `KOKLO_MAIL_FROM`
  (`Koklo <no-reply@example.com>`, required with a server) set where they leave from. A mail server that is down is
  retried for about two hours; nothing the person did fails. Unset, development prints emails in the worker's
  terminal and a deployed instance sends none (the email sign-in is not offered).
- `KOKLO_AI_MONTHLY_BUDGET_USD` (unset by default: no ceiling): the AI budget of each organization per UTC month,
  checked before each provider call against the usage recorded per call (tokens and cost). Over it, Koklo stops
  proposing until the next month and says so.

Any other address can still sign in: in development, the sign-in email lands in Mailpit (<http://localhost:8025>;
without `KOKLO_SMTP_URL` it is printed in the worker's terminal). The first visit of a new account creates its
organization, then its first project.

### Demo data and board states

`pnpm seed` empties the database, then builds the demo world: it is safe to run again at any time and refuses to
run in production. Named states reproduce the boards of the mockups (used by the screen comparison, KO-014):

```bash
pnpm seed --list            # every known state
pnpm seed --state empty     # no data at all: the first-visit screens
pnpm seed --state default   # the demo world and every module's demo rows (the default)
```

Each module adds its demo rows and its own states (`idea-published`…) with `defineSeed`: see
[Create a module](docs/guides/create-a-module.md#6-demo-data).

### Accounts, organizations, GitHub

- **Sign-in** (KO-101): Better Auth, with an email address or with GitHub (`GITHUB_CLIENT_ID`,
  `GITHUB_CLIENT_SECRET`); GitHub is never required. One email holds a link and a 6-digit code (to type on another
  device), both valid 15 minutes and once, and "Renvoyer" asks for a new email that replaces the first. An unknown
  address creates its account on the first sign-in, unless `KOKLO_SIGNUP=invite-only` (private instances): then only a
  person with an account, or an address with a pending invitation, can enter. One account per email address: GitHub
  signs in to the account of the same _verified_ address, and can be linked or unlinked in Settings → My account while
  another way in remains. Session cookie on the same origin as the screen.
- **Organizations**: every project, AI key and GitHub installation belongs to an organization. Roles: `owner`,
  `admin` (manage the organization, GitHub, keys and projects), `dev`, `designer` (write the spec), `business`
  (reads), `client` (will get its own view). Spaces and scoped roles come in sprint 0
  ([ADR 0006](docs/adr/0006-spaces-and-teams.md)).
- **GitHub App**: installed from Settings → GitHub. On return, Koklo checks with the person's token that they can see
  the installation; otherwise anyone could link someone else's installation. App settings: Setup URL
  `$PUBLIC_URL/api/github/callback`, "Request user authorization (OAuth) during installation" checked, Contents
  permission read and write, `push` event to `$PUBLIC_URL/webhooks/github`.
- **AI keys**: one per provider and per organization, encrypted with `KOKLO_ENCRYPTION_KEY`, never sent back to the
  screen (only the last four characters).

### Local agents (MCP)

Every operation is also an MCP tool (`tickets.move` → `tickets_move`, [ADR 0005](docs/adr/0005-one-operation-three-doors.md)),
served on `/mcp` (streamable HTTP) with a personal agent token: `Authorization: Bearer koklo_pat_…`. A token acts
with its person's permissions, never more, optionally in one space only; it is shown once when created
(`agents.createToken`; the Agents app arrives in sprint 9) and can be revoked at any time. An irreversible action
asked by an agent waits for its person's approval in Koklo, then runs on the agent's next identical call.

For an agent that speaks stdio, `koklo mcp` (`apps/cli`) serves the same tools and relays to the API:

```json
{
  "mcpServers": {
    "koklo": {
      "command": "node",
      "args": ["<repo>/apps/cli/src/main.ts", "mcp"],
      "env": { "KOKLO_URL": "http://localhost:4000", "KOKLO_TOKEN": "koklo_pat_…" }
    }
  }
}
```

`koklo design pull S-04` (same `KOKLO_URL` and `KOKLO_TOKEN`, `--project <id or name>` or `KOKLO_PROJECT` when the
person has several projects) writes a screen's sheet, what the coding agent receives, in `.koklo/screens/S-04/`:
`brief.json` (the `design.brief` tool's answer) and `brief.md` (readable). It reads with the token's rights: without
`design.read` it is refused and nothing is written.

## Layout

The repository follows a core, modules and connectors layout ([ADR 0004](docs/adr/0004-modules-and-kit.md)); the
development plan is in [`docs/roadmap/`](docs/roadmap/README.md). `turbo boundaries` enforces it: a module imports
only `@koklo/kit`, `@koklo/ui` and `@koklo/shell`, a connector only `@koklo/kit`, and the core never imports a module.

| Folder                              | Role                                                                                                                             |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `apps/api`                          | Hono API: operations on `/rpc` and `/mcp`, Better Auth, SSE stream `/events`, GitHub installation and webhook                    |
| `apps/worker`                       | pg-boss worker: sync with GitHub or a local git repository                                                                       |
| `apps/cli`                          | `koklo` command line: `koklo mcp` serves the MCP tools over stdio for a local agent; `koklo design pull` writes a screen's sheet |
| `apps/web`                          | Vite, React, TanStack Router and Query screen: the Koklo OS desktop                                                              |
| `core/sync`                         | the heart: database write, batched commit, import, merge, conflicts                                                              |
| `core/db`                           | Drizzle schema and migrations                                                                                                    |
| `core/platform`                     | `@koklo/contract`: oRPC contract shared between the API and the screen                                                           |
| `core/spec-format`                  | `@koklo/schema`: spec format (YAML, Markdown), parsing and serialisation                                                         |
| `connectors/github`                 | GitHub App, tokens, Git Data, webhooks                                                                                           |
| `core/llm`                          | AI providers                                                                                                                     |
| `core/config`                       | shared tooling: TypeScript, Biome and Vitest presets, repository guards                                                          |
| `modules/`                          | Koklo apps built on the Kit (one folder per module)                                                                              |
| `templates/`                        | templates copied by the command line (module template)                                                                           |
| `e2e/`                              | end-to-end tests                                                                                                                 |
| `packages/domain`, `packages/rules` | legacy business rules and rules catalog, moved module by module into `modules/`                                                  |

## Checking

```bash
pnpm build && pnpm typecheck && pnpm lint && pnpm test
```

Tests of `core/sync` and `apps/api` use Postgres (`TEST_DATABASE_URL`, by default
`postgres://postgres@localhost:5432/koklo_test`; the API creates its own `koklo_test_api` database next to it).

## License

Koklo is **fair source**, not open source: the code is public, under the [Business Source License 1.1](LICENSE). You
may install it on your server and use it in production, including for your clients, except in two cases: offering it
to others as a hosted service, or using it in an organization of 50 people or more, or with more than EUR 10 million
in revenue. In those cases, a commercial license or the hosted Koklo offer is required. Each version moves to the
Apache 2.0 license three years after it is published.

Details, with examples: [`LICENSING.md`](LICENSING.md). Name and logo: [`TRADEMARKS.md`](TRADEMARKS.md). To
contribute: [`CONTRIBUTING.md`](CONTRIBUTING.md) and the contributor agreement [`CLA.md`](CLA.md).
