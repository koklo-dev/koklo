# Agents

The Agents app (sprint 9, KO-909): the team's coding agents plugged in by MCP (Claude Code, Codex, Cursor or another),
who each acts for, on which machine, what it does now and its last action, and an agent's sheet with what its
person's role lets it do, what no agent ever does, its latest actions, pausing and unplugging it. A preview module
(`KOKLO_PREVIEW_MODULES`), until v0.4.0 is complete (sprints 10 and 11, KO-913). See
[Create a module](../../docs/guides/create-a-module.md) and, for the agent's side, [Agents over
MCP](../../docs/guides/agents-over-mcp.md). Every screen is audited by axe in the dark theme and on a phone
(`e2e/a11y/dark.spec.ts`; `Droits` on a phone waits for KO-1313).

It declares no operation: an agent is a personal agent token (`core_agent_tokens`, KO-004), the platform's own data,
so its operations are the platform's (`apps/api/src/agents/`), on the three doors. Pausing or unplugging any agent is
the core's `agents.manage` (the Owner and the Admin); anyone pauses or unplugs her own. A paused agent's MCP calls are
refused with `agents.error.paused`, whose text is in this module's catalogs.

`Brancher un agent` (KO-910) gives the command for Claude Code, Codex, Cursor or another agent with the instance's MCP
address; the agent's first call gets the MCP authorization flow (protected-resource metadata, OAuth 2.1 with PKCE, a
client metadata document or dynamic registration, and the device grant for `koklo mcp`, Koklo's command line). The
request (`core_agent_authorizations`) shows as a dialog in the person's open window and on the page the agent opens:
`Autoriser` mints the token, which the agent gets from the token endpoint and nobody ever sees. Client and Suivi
connect no agent; an unanswered request lapses after 10 minutes.

The app has no tile of its own in a project (the Tickets app's `Agents` line, search ⌘K and the dock once minimized
open it); on the organization's desktop it takes the place of the dock's coming-up `Agents`, so the address an agent
sends its person to (`/?w=agents&at=/device/<code>`, no project open) reaches the consent (KO-913).

`Ce qu’ils ont fait` (KO-911) reads the activity log's agent lines (`core_activity`, actor kind `agent`) with each
agent's product and person, unplugged agents included, 10 a page, searched in the words the reader sees; `Par
personne` and the sheet's `Tout voir` keep one person's agents. `Droits` is the matrix of what an agent may do by its
person's role, derived from the roles (one list of rows and their permission, shared with the sheet); merging,
freezing a deliverable and signing read `Jamais`: those operations are flagged `humanOnly` in the Kit, refused to any
agent token whatever its person's role (`kit.error.humanOnly`) and left out of the MCP door's tools.

| Operation               | What                                                                                           |
| ----------------------- | ---------------------------------------------------------------------------------------------- |
| `agents.list`           | The team's agents, never a token, and what the caller's own agent could do (`team.members`).   |
| `agents.get`            | One agent: its rights from its person's role and its latest actions (`team.members`).          |
| `agents.pause`          | Pauses an agent: the MCP door refuses its calls until it is resumed (own, or `agents.manage`). |
| `agents.resume`         | Resumes a paused agent (own, or `agents.manage`).                                              |
| `agents.revokeToken`    | Unplugs an agent, irreversibly: its token is revoked, its actions stay in the log.             |
| `agents.authorizations` | The caller's own requests to connect an agent: product, machine, place, state (own).           |
| `agents.authorize`      | Answers a request yes: the token is minted for the agent, never shown (the person only).       |
| `agents.refuse`         | Answers a request no: the agent gets no token (the person only).                               |
| `agents.actions`        | What the agents did, 10 a page, searched, one person's agents (`team.members`).                |
| `agents.rights`         | What an agent may do by role, and the human-only gestures (`team.members`).                    |
| `tickets.agentActivity` | The Tickets module's: what each agent does now on its ticket (`En ce moment`).                 |

| Screen            | Board                                                 | Path                |
| ----------------- | ----------------------------------------------------- | ------------------- |
| The team's agents | `FinAgents`, `FinAgentsLea`                           | `/`                 |
| An agent's sheet  | `FinAgentsFiche`, `FinAgentsPause`, `FinAgentsSombre` | `/agent/<token id>` |
| Connect an agent  | `FinAgentsBrancher`, `FinAgentsBranche`               | `/connect`          |
| Its consent       | `FinAgentsAutoriser`                                  | `/authorize/<id>`   |
| What they did     | `FinAgentsActions`                                    | `/actions`          |
| Their rights      | `FinAgentsDroits`                                     | `/rights`           |
| Another agent     | (the device code, no board)                           | `/device/<code>`    |

| Path              | What                                                                    |
| ----------------- | ----------------------------------------------------------------------- |
| `koklo.module.ts` | The manifest: the teal app with the robot, opened from the Tickets app. |
| `src/domain/`     | The reads' shapes and the screens' pure rules.                          |
| `src/ui/app/`     | The window: the list, a sheet, connecting, the log and the rights.      |
| `src/messages/`   | `fr.json` (reference) and `en.json`, keys `agents.area.meaning`.        |
| `test/`           | Domain, manifest, catalog and window tests.                             |
