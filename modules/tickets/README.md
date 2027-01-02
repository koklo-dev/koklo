# Tickets

The `tickets` module of Koklo (sprint 9, KO-901 onwards): a version the client signed becomes the team's work, in its
own app next to the Versions it comes from. Koklo breaks the signed version down into tickets, one per validated
screen with the features whose criteria it serves, grouped into one-week sprints (KO-902); the team follows the sprints
and moves the tickets (KO-903, KO-904); each ticket tells its coding agent what to build, how it is tested and when it
is done (KO-905 to KO-908).

The Tickets app ("Tickets · Les tickets de la version", orange with the ticket) follows the signed version the desktop
follows (the project's badge), else the signed version being built (the lowest one not delivered, since the desktop
follows the next version once Marie signed), else the last delivered. Its sidebar holds the version's number, then
`Sprints` with their count and one line per sprint with its tickets done out of all (`7 sur 7`), then `Équipe` ›
`Agents` with the agents at work (`2 au travail`); before the version is broken down, only `Découpage proposé` with the
number of tickets Koklo proposed (boards `FinTickets`, `FinTicketsDecoupage`). The window opens on the sprints once the
version has tickets, else on the breakdown; before any version is signed it says `Aucune version signée pour
l’instant.` and opens Versions. It opens from the dock, from Koklo, from search ⌘K and from a link
(`/p/$projectId/tickets/sprints`).

In Versions, the signed version's card shows `Générer les tickets` to those who may create them (`tickets.manage`)
while the version has no tickets, where the Tickets app is on; it opens the app on the breakdown. Once the tickets
exist, it reads `Ouvrir les tickets` (board `FinVersionsSignee`).

It is a preview module, off unless the instance lists it in `KOKLO_PREVIEW_MODULES`, with `versions` and `design`
(which it requires; see [preview modules](../../docs/guides/preview-modules.md)).

## Permissions

| Permission           | Who                                                                    |
| -------------------- | ---------------------------------------------------------------------- |
| `tickets.read`       | the agency's roles; never the client side                              |
| `tickets.manage`     | Owner, Admin, Developer: the Designer reads only (`DESIGNER_NOT_CODE`) |
| `tickets.clientRead` | the client only (her `Avancement`, KO-912)                             |

## Data

Tickets are work tracking, in the module's tables, never in the spec: a ticket refers to the spec by its ids (`S-06`,
`F-016`) and to the signed version (`0.1.0`).

| Table                | Holds                                                                                           |
| -------------------- | ----------------------------------------------------------------------------------------------- |
| `tickets_breakdowns` | what Koklo proposed for a signed version (tickets in order), named by the rules or by Koklo     |
| `tickets_sprints`    | the version's one-week sprints, numbered from 1, first and last days in the project's time zone |
| `tickets_tickets`    | `TK-` + number (from 101, never reused), state, place in its column, blocked reason, assignee   |

A ticket has four states, the board's columns: `to_do`, `in_progress`, `in_review`, `done`. Blocked is a flag with its
reason, not a state.

## Operations

| Operation          | Effect | Permission     | What it does                                                                                                       |
| ------------------ | ------ | -------------- | ------------------------------------------------------------------------------------------------------------------ |
| `tickets.overview` | read   | `tickets.read` | the version followed, whether it is broken down, the tickets proposed, its sprints with counts, the agents at work |

## Screens

| Board                 | Demo state         | What                                     |
| --------------------- | ------------------ | ---------------------------------------- |
| `FinTicketsDecoupage` | `ticketsDecoupage` | the sidebar before the tickets exist     |
| `FinTickets`          | `ticketsSprints`   | the sidebar with the sprints and agents  |
| `FinVersionsSignee`   | `versionsSigned`   | `Générer les tickets` on the signed card |
