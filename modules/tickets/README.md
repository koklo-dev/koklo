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

The breakdown (KO-902, board `FinTicketsDecoupage`) is computed, never invented: from the signed version's validated
screens (read through `design.screens`, a signed version as the client signed it), its journeys and its features
(`functional.list`), one ticket per validated screen with the version's features it serves, at most 3 a ticket (a screen
serving more gives several, a group's features kept together), one ticket per feature served by no screen, in the
journeys' order, then one-week sprints of at most 7 tickets, as even as possible. Koklo's model only names the tickets
(and may reorder them inside a journey and a sprint); without AI, or when the model fails, they carry their screen's
title, and the structure is the same. The window asks for the proposal when it opens on a signed version without one
(`Koklo découpe la version en tickets…`), then shows `Découper v0.1.0 en tickets`, who signed and what it covers, the
violet card `Koklo propose 14 tickets en 2 sprints d’une semaine` with `Créer les 14 tickets`, and the tickets 10 a page.
Creating them numbers them after the project's highest ticket, starts the first sprint the next day (in the person's
time zone) and moves the version to construction (`versions.markBuilding`, `versions.build`), so Versions and the
badge say `en construction`.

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

| Operation                  | Effect | Permission       | What it does                                                                                                          |
| -------------------------- | ------ | ---------------- | --------------------------------------------------------------------------------------------------------------------- |
| `tickets.overview`         | read   | `tickets.read`   | the version followed, whether it is broken down, the tickets proposed, its sprints with counts, the agents at work    |
| `tickets.proposeBreakdown` | write  | `tickets.manage` | computes the breakdown (one ticket per validated screen, at most 3 features, sprints of 7), Koklo names it, stores it |
| `tickets.breakdown`        | read   | `tickets.read`   | who signed the version, whether its tickets exist, the proposal waiting with the keys its tickets will take           |
| `tickets.create`           | write  | `tickets.manage` | creates the sprints and the tickets of the proposal (`TK-101`…), once, and moves the version to construction          |

## Screens

| Board                 | Demo state         | What                                                                      |
| --------------------- | ------------------ | ------------------------------------------------------------------------- |
| `FinTicketsDecoupage` | `ticketsDecoupage` | the sidebar before the tickets exist, Koklo's proposal and its 14 tickets |
| `FinTickets`          | `ticketsSprints`   | the sidebar with the sprints and agents                                   |
| `FinVersionsSignee`   | `versionsSigned`   | `Générer les tickets` on the signed card                                  |
