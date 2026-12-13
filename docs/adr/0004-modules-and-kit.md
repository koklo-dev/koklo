# 0004 — A core, modules and connectors: the Koklo Kit

- **Status**: accepted on 2026-12-13 (Jo's decision)
- **Builds on**: [0001](0001-database-first.md) (database first), [0005](0005-one-operation-three-doors.md)
  (one operation, three doors), [0006](0006-spaces-and-teams.md) (organization, spaces and teams)

## Context
Koklo must host new apps, widgets and integrations (Google Analytics, a CRM, invoicing), written by the team or by
contributors, and be able to grow into a business management tool. The repository was split into technical packages
(`sync`, `schema`, `db`, `contract`…): adding an app meant touching the contract, the router, the desktop and the
schema, across four packages.

## Decision
- The repository is organised in four families:
  - `apps/`: thin executables (`api`, `worker`, `web`, `cli`) that assemble the list of enabled modules;
  - `core/`: the platform (`kit`, `platform`, `db`, `sync`, `spec-format`, `agent`, `llm`, `ui`, `shell`, `config`),
    which knows no app;
  - `modules/`: a Koklo app = a module (`idea`, `functional`, `versions`, `tickets`…), including our own;
  - `connectors/`: integrations with external services (`github`, `google-analytics`, `mcp-remote`).
- `@koklo/kit` is the only public API to write a module: `defineModule`, `defineOperation`, `defineApp`,
  `defineWidget`, `defineConnector`, `defineTable`, `defineJob`, `defineProposal`, `defineSpaceTemplate`. A module is
  described in `koklo.module.ts` and always lays out its code the same way (`domain/`, `operations/`, `entities/`,
  `db/`, `jobs/`, `agent/`, `ui/app`, `ui/widgets`, `ui/client`, `messages/`).
- Boundaries checked in CI (`turbo boundaries`): a module imports only `@koklo/kit`, `@koklo/ui` and `@koklo/shell`;
  it talks to other modules through their operations (`ctx.call`) and events (`ctx.on`); the core never imports a
  module; a connector imports only `@koklo/kit`.
- Two kinds of data: **spec elements** (`entities`), versioned, reviewed, signed and synced with git by a codec
  (ADR 0001); **business data** (`tables`), plain module tables prefixed with the module id, always attached to an
  organization and a space, logged, never going through git. This is what allows a CRM or invoicing without bending
  the spec.
- A connector declares its authentication (OAuth 2, key), operations, webhooks and limits. The core handles, for all
  of them, the encrypted vault per organization, the OAuth flow, retries and rate limits. A remote MCP server (Gmail,
  Drive) is plugged in through the generic `mcp-remote` connector.
- Community apps follow the "Create an app" standard from the mockups: a separate web project
  (`npm create koklo-app`), a `koklo-app.json` manifest (name, version, permissions, connections, app and widget
  entries), run in an isolated frame (iframe) through `@koklo/app-sdk`, which only calls the allowed operations, with
  the same list of permissions as agents. The app never sees service keys: it goes through Koklo's connections.
  Published to the catalog after review by the Koklo team.
- Modules are enabled per space (Catalog, see [0006](0006-spaces-and-teams.md)). A disabled module disappears from
  the desktop, from MCP and from the agent for that space.

## Consequences
- Adding an app no longer touches the core. If the Kit is enough to build Tickets, it is enough for a CRM.
- Current packages are moved without rewriting; `packages/domain` and `packages/rules`, taken from the legacy Koklo,
  are emptied module by module, then deleted.
- The isolated frame for community apps costs a cross-window messaging SDK, but lets the hosted offer open a catalog
  without running unknown code in the server.
- Naming conventions are set in [`docs/guides/naming.md`](../guides/naming.md).
