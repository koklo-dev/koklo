# Tickets

The `tickets` module of Koklo (sprint 9, KO-901 onwards): a version the client signed becomes the team's work, in its
own app next to the Versions it comes from. Koklo breaks the signed version down into tickets, one per validated
screen with the features whose criteria it serves, grouped into one-week sprints (KO-902); the team follows the sprints
and moves the tickets (KO-903, KO-904); each ticket tells its coding agent what to build, how it is tested and when it
is done, and gives it to the coding agent (KO-905 to KO-908).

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

The Sprints page (KO-903, board `FinTickets`) reads `Tickets de v0.1.0`, its tickets, sprints and those done, and when
the version was signed. `À regarder maintenant` lists the tickets that wait for a person, most urgent first, one row
each with its number, its person's avatar, its title and why: `Pull request à relire` (its pull request waits for a human
review), `Bloqué : …` with the blocked reason (red), `Écart de 6 px avec l’écran validé` (a failed screen check,
orange, the largest drift of the ticket's last failed screen pushes, KO-908); hidden when nothing waits. The sprints' table gives each
sprint's dates (`Du 10 au 17 févr.`), its tickets done out of all with a bar (green once complete) and its state:
`Terminé` once all its tickets are done, `À venir` before its first day, else `En cours`; `1–2 sur 2` below, the pager
past 10 sprints; on a phone its rows stack. The search (`/` jumps to it, Escape clears it) finds the version's tickets by
number (`TK-11` lists TK-110 to TK-114) or title, accents and case aside, and lists them in place of the page;
`tickets.search` is also the module's search ⌘K. A sprint's row, and its line in the sidebar, open the sprint's page;
a waiting row, a search result and a ⌘K result open the ticket's page.

A sprint's page (KO-904, boards `FinTicketsSprint`, `FinTicketsListe`, `FinTicketsSombre`, link
`/p/$projectId/tickets/sprint/2`) reads `Sprint 2`, its days and its tickets done (`Du 18 au 24 févr. · 2 sur 7
terminés`), the switch `Colonnes` / `Liste` (kept in the browser for the next opening) and a search that filters the
sprint's tickets in place. `Colonnes` shows `À faire`, `En cours`, `À relire` and `Terminé` with their counts; a card
gives the ticket's number, the robot when an agent works on it, its person's avatar, its title, its features and screen
(`2 fonctionnalités · S-06 Paiement de l’acompte`), and the blocked line in red. `Liste` gives the number, the ticket,
the person's first name, the version and the state's chip, 10 a page. Those who may manage tickets (`tickets.manage`)
drag a card between and inside the columns, or use its menu (keyboard-reachable): move it to another column, change its
sprint, give it to a member, flag it blocked with a reason of at most 120 characters, clear the flag. A blocked ticket
stays blocked when it moves. Marking a ticket done by hand while its pull request is open asks first (the pull request
is stored with KO-907). Every change is shown at once, written, then emits `tickets.changed` so the other windows read
again; a refused change puts the ticket back and says why. On a phone, one column at a time with a column picker. A
card (anywhere but its menu, or its title's button from the keyboard) and a list row open the ticket's page.

A ticket's page (KO-905, board `FinTicketsTicket`, link `/p/$projectId/tickets/ticket/TK-110`) reads `Sprint 2 › TK-110`
in its trail, the ticket's title with its state's chip, and `TK-110 · Sprint 2 · Moussa et son agent`. `À construire`
lists its features (number, title, group, criteria; each opens in the Functional app) with their criteria in all, its
test scenarios (one per criterion, tagged after the feature: `@TS-016`) and `Fait quand` (every criterion tested and
passing, the built screen no more than the Design's `driftLimit` off the validated one, a person reviewed and merged the
pull request on GitHub); the side card shows the validated screen's mockup on its main support (in the shared sandbox's
rules), who validated it for the client and when, then the person and the agent working with her rights. A ticket
without screen says `Pas d’écran pour ce ticket.`. `Pull request` fills with KO-907; `Historique` lists the ticket's
entries of the project's log, newest first. On a phone the side card goes under the content.

A coding agent reads `tickets.brief` over MCP: the ticket, its version and the spec's tag (`spec-v0.1.0`), each
criterion's full text with its scenario tag (the criterion's, `@TS-016-1`, since KO-1002; a test tagged with the
feature's `@TS-016` still counts for all its criteria), when it is done, the screen's sheet (`design.brief`: the mockup's
HTML per support with its `data-k` keys to keep, the texts, the states, the data, the operations), the branch
(`tk-110-payer-l-acompte`) and the pull request's title (ending with `(TK-110)`), `koklo tickets screen push TK-110`,
and the rule that it never merges.

An agent takes a ticket (KO-906, board `FinTicketsSession`): `tickets.mine` lists its person's tickets of the current
sprint, `tickets.take` gives the ticket to its person, moves it from `À faire` to `En cours` and opens the agent's
session (a person or the Koklo agent takes without one); reading `tickets.brief` then notes `A lu TK-110 : 3
fonctionnalités, 9 critères et l’écran S-06` in it (KO-1285), and the agent reports its steps with `tickets.report` (a
known step: the branch, the tests written, the tests passing, the pull request; or its own words, 200 characters at
most) until `tickets.endSession`. The ticket's `Session` tab shows `Agent de Moussa · Claude Code, branché par MCP`, the
rights it acts with and that it never merges, then each step with its time, adding a reported one live; the card
carries the robot while the session is open. The agent's product is read from its token's name until KO-909 stores it
on the token; a first push of the ticket's branch adds `A créé la branche tk-110-acompte` (KO-907).

A ticket's pull request (KO-907, board `FinTicketsPR`) is found by its head branch (`tk-110-…`) or its title
(`(TK-110)`) when GitHub's webhooks reach the API (`/webhooks/github` hands the normalized `pull_request`,
`pull_request_review`, `check_run`, `check_suite` and `push` to `applyGithubEvent`, as the platform), or reported by the
agent with `tickets.linkPullRequest`. Opened, the ticket goes to `À relire` and the open session notes it; merged on
GitHub by a person, `Terminé`; closed unmerged, back to `En cours`. Its five checks are recomputed on each event:
`Tests` from the CI's report (`tickets.reportTests`), else GitHub's check runs of the head commit; `Scénarios du
ticket` from the tests tagged with the ticket's `@TS-nnn`; `Écran conforme à l’écran validé` from the screens pushed
for the head commit (below); `Version signée` from `versions.get` (signed and tagged); `Relecture humaine` from a person's review on
GitHub, never a bot's or an app's, naming who may review while it waits. The `Pull request` tab shows the card, the
checks and that Koklo never merges: no operation merges a pull request, a person merges on GitHub.

The screen check (KO-908, boards `FinTicketsEcart`, `FinTicketsComparer`): `koklo tickets screen push TK-112 --url
<built page>` lays out the validated mockup and the built page in Playwright's Chromium at each validated support's
width, reads every `data-k` box and sends them with a capture to `tickets.pushScreen`. The comparison is pure
(`compareScreens`): an element's drift is the largest move or resize of its box, a key missing fails, and a screen fails
past the Design's drift limit (4 px). While the open pull request's screen fails, its check names the element (`S-04 ·
le bouton « Continuer » est 6 px trop bas, seuil 4 px`), `Relecture humaine` reads `Après la correction`, and the card
offers `Comparer avec l’écran validé`: the page `/ticket/TK-112/compare` lays the mockup and the capture side by side
(drifts marked in red) or one over the other, and `Demander la correction` (`tickets.requestFix`) gives the agent the
elements to fix in `tickets.mine` and `tickets.brief` (`fix`) until a push passes. A screen pushed before the pull
request opens is not counted in its check (KO-1290); GitHub's check run waits for KO-1287.

The sidebar's `Équipe › Agents` opens the team's agents (KO-910, board `FinTicketsAgents`, path `/agents`): every agent
of the team (`agents.list`, the platform's) with its person, product, role and what it does now
(`tickets.agentActivity`), then each Developer and Designer without one (`Pas d’agent branché`, with what that role
does instead), `1–3 sur 3`, and the card `Brancher votre agent` with the same command as the Agents app and `Copier`.
A line with an agent opens its sheet in the Agents app, where that app is on.

The client follows the construction in her own app, `Avancement` (KO-912, boards `FinMarieAvancement*`), the Tickets
app's shared view on her desktop (`tickets.clientRead`, never the agency's window): its tile waits on the coming-up
screen until the project is built (the tickets' creation marks the version `construction`). `Vue d’ensemble` gives the
next step and the features ready (`Prochaine étape : vos essais, vers le 25 févr. · 17 fonctionnalités prêtes sur 28`,
or `Tout est prêt pour vos essais.`), the six steps with their dates (what happened: the idea published, the version
handed to her, her signature; then the last sprint's end, the trials the day after and going live a week later, said
`début mars`, estimates until Acceptance and Delivery set them) and her site's groups with their features ready; a group
lists its features ten a page with what to check and `Rechercher`; a feature gives its criteria, `Demander un
changement` (the Functional spec's change request, recorded on the signed version for the team to plan later) and `Un
mot pas clair ?` (Koklo). A feature is `Prête` when every ticket carrying it is done, `En construction` when one is
started, else `À venir`; `tickets.progress` never gives a ticket, a person, an agent nor a feature's number. It reads
the project's tickets across spaces (KO-913): the client's own spaces do not include the project's.

In Versions, the signed version's card shows `Générer les tickets` to those who may create them (`tickets.manage`)
while the version has no tickets, where the Tickets app is on; it opens the app on the breakdown. Once the tickets
exist, it reads `Ouvrir les tickets` (board `FinVersionsSignee`).

It is a preview module, off unless the instance lists it in `KOKLO_PREVIEW_MODULES`, with `versions` and `design`
(which it requires; see [preview modules](../../docs/guides/preview-modules.md)). It stays previewed until v0.4.0 is
complete (sprints 10 and 11, KO-913): the Versions and Design it breaks down are previewed themselves. The client's
space holds the module for `tickets.clientRead` alone (migration `0041_tickets-in-client-spaces`, KO-913).

How a coding agent connects, takes a ticket, reports, pushes its screen in CI and hands its pull request to a person
is in [Agents over MCP](../../docs/guides/agents-over-mcp.md). The tickets journey (`e2e/journey/tickets.spec.ts`,
KO-913) runs the whole path on the real stack. Every screen is audited by axe in the dark theme and on a phone
(`e2e/a11y/dark.spec.ts`).

## Permissions

| Permission           | Who                                                                    |
| -------------------- | ---------------------------------------------------------------------- |
| `tickets.read`       | the agency's roles; never the client side                              |
| `tickets.manage`     | Owner, Admin, Developer: the Designer reads only (`DESIGNER_NOT_CODE`) |
| `tickets.clientRead` | the client only (her `Avancement`, KO-912)                             |

## Data

Tickets are work tracking, in the module's tables, never in the spec: a ticket refers to the spec by its ids (`S-06`,
`F-016`) and to the signed version (`0.1.0`).

| Table                     | Holds                                                                                             |
| ------------------------- | ------------------------------------------------------------------------------------------------- |
| `tickets_breakdowns`      | what Koklo proposed for a signed version (tickets in order), named by the rules or by Koklo       |
| `tickets_sprints`         | the version's one-week sprints, numbered from 1, first and last days in the project's time zone   |
| `tickets_tickets`         | `TK-` + number (from 101, never reused), state, place in its column, blocked reason, assignee     |
| `tickets_sessions`        | an agent's session on a ticket: its token, its person, its product, started, ended, state         |
| `tickets_session_steps`   | a session's steps: when, who added it (agent, GitHub, Koklo), a message key or the agent's words  |
| `tickets_pull_requests`   | a ticket's pull request: repository, number, branches, head commit, state, opener, checks, facts  |
| `tickets_screen_checks`   | one pushed screen per support: head commit, mockup's revision, both boxes, drifts, limit, verdict |
| `tickets_screen_captures` | the built page's PNG capture of a pushed screen, apart so that lists never read it (KO-1291)      |

A ticket has four states, the board's columns: `to_do`, `in_progress`, `in_review`, `done`. Blocked is a flag with its
reason, not a state.

## Operations

| Operation                  | Effect | Permission           | What it does                                                                                                                                                          |
| -------------------------- | ------ | -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tickets.overview`         | read   | `tickets.read`       | the version followed, whether it is broken down, the tickets proposed, its sprints with counts, the agents at work                                                    |
| `tickets.proposeBreakdown` | write  | `tickets.manage`     | computes the breakdown (one ticket per validated screen, at most 3 features, sprints of 7), Koklo names it, stores it                                                 |
| `tickets.breakdown`        | read   | `tickets.read`       | who signed the version, whether its tickets exist, the proposal waiting with the keys its tickets will take                                                           |
| `tickets.create`           | write  | `tickets.manage`     | creates the sprints and the tickets of the proposal (`TK-101`…), once, and moves the version to construction                                                          |
| `tickets.sprints`          | read   | `tickets.read`       | the signature's day, the sprints with their counts and state, the tickets waiting for a person and why                                                                |
| `tickets.search`           | read   | `tickets.read`       | the version's tickets by number or title (the Sprints page's results, and search ⌘K)                                                                                  |
| `tickets.sprint`           | read   | `tickets.read`       | one sprint's board: its tickets with their column, place, person, screen and blocked reason, the members to give them to                                              |
| `tickets.move`             | write  | `tickets.manage`     | moves a ticket to another column, place or sprint; entering `done` dates it, leaving it clears the date                                                               |
| `tickets.assign`           | write  | `tickets.manage`     | gives a ticket to a member of the project, or to no one                                                                                                               |
| `tickets.block`            | write  | `tickets.manage`     | flags a ticket blocked with its reason (1 to 120 characters); the ticket keeps its column                                                                             |
| `tickets.unblock`          | write  | `tickets.manage`     | clears the blocked flag and its reason                                                                                                                                |
| `tickets.ticket`           | read   | `tickets.read`       | a ticket's page: its features with groups, criteria and scenario tags, the drift limit, the validated screen, its person                                              |
| `tickets.brief`            | write  | `tickets.read`       | what a coding agent builds from: criteria's texts and tags, the screen's sheet, branch, pull request, never merging; notes the reading in the reading agent's session |
| `tickets.history`          | read   | `tickets.read`       | the ticket's entries of the project's activity log, newest first                                                                                                      |
| `tickets.mine`             | read   | `tickets.read`       | the caller's person's tickets of the current sprint, to do first, and which ones the calling agent holds                                                              |
| `tickets.take`             | write  | `tickets.manage`     | gives a free ticket to the caller's person, moves it to in progress, opens the agent's session; refused when taken                                                    |
| `tickets.report`           | write  | `tickets.manage`     | adds a step to the calling agent's session: a known step with its facts, or its own words                                                                             |
| `tickets.endSession`       | write  | `tickets.manage`     | ends the calling agent's session; the ticket stays where it is                                                                                                        |
| `tickets.session`          | read   | `tickets.read`       | the ticket's open (else latest) session: the agent's product, its person and role, its steps in the reader's language                                                 |
| `tickets.pullRequest`      | read   | `tickets.read`       | the ticket's open (else latest) pull request: its card, its five checks in the reader's language, whether one blocks                                                  |
| `tickets.linkPullRequest`  | write  | `tickets.manage`     | links a pull request the agent opened; opening it moves the ticket to in review and notes it in the session                                                           |
| `tickets.reportTests`      | write  | `tickets.manage`     | the CI's tests of the open pull request: recomputes `Tests` and `Scénarios du ticket`                                                                                 |
| `tickets.pushScreen`       | write  | `tickets.manage`     | stores a built screen's boxes and capture per validated support, compares them with the mockup, recomputes the open pull request's `Écran conforme`                   |
| `tickets.screenCheck`      | read   | `tickets.read`       | the ticket's last pushed screens per support: mockup, built boxes, drifts, verdict, whether a fix was asked; captures on demand                                       |
| `tickets.requestFix`       | write  | `tickets.manage`     | asks the agent to fix the last failed screens: notes it in the open session, the agent reads `fix` in `tickets.mine` and `tickets.brief`                              |
| `tickets.agentActivity`    | read   | `tickets.read`       | what each agent does now in the project: its latest open session's ticket and whether it fixes, waits for a review or is blocked                                      |
| `tickets.progress`         | read   | `tickets.clientRead` | her `Avancement`: the version being built, the six steps' dates, each group and feature with its readiness, never a ticket, person or agent                           |
| `tickets.createDefect`     | write  | `tickets.manage`     | a defect of the acceptance (KO-1007): a ticket in the last sprint, `to_do`, once per return                                                                           |
| `tickets.defects`          | read   | `tickets.read`       | the version's acceptance defects: ticket, return, kind, state, when done and who holds it                                                                             |

## Screens

| Board                              | Demo state                | What                                                                              |
| ---------------------------------- | ------------------------- | --------------------------------------------------------------------------------- |
| `FinTicketsDecoupage`              | `ticketsDecoupage`        | the sidebar before the tickets exist, Koklo's proposal and its 14 tickets         |
| `FinTickets`                       | `ticketsSprints`          | the sidebar, what needs a look now, the sprints' table and the search             |
| `FinVersionsSignee`                | `versionsSigned`          | `Générer les tickets` on the signed card                                          |
| `FinTicketsSprint`                 | `ticketsSprint`           | sprint 2 in columns: the counts, the cards, the robot, the blocked line           |
| `FinTicketsListe`                  | `ticketsSprintList`       | sprint 2 as a list with the state's chips                                         |
| `FinTicketsSombre`                 | `ticketsSprintDark`       | sprint 2 in columns, dark                                                         |
| `FinTicketsTicket`                 | `ticketsTicket`           | TK-110 to build: its features, scenarios, when it is done, its screen             |
| `FinTicketsSession`                | `ticketsSession`          | TK-110's session: Moussa's Claude Code and its five steps                         |
| `FinTicketsPR`                     | `ticketsPullRequest`      | TK-110's pull request #42 and its five checks                                     |
| `FinTicketsEcart`                  | `ticketsEcart`            | TK-112's pull request #44 blocked by its screen drifting 6 px                     |
| `FinTicketsComparer`               | `ticketsComparer`         | TK-112's built screen beside the validated one, its drift and the fix to ask      |
| `FinTicketsAgents`                 | `ticketsAgents`           | the team's agents, Léa without one, and the command to connect one's own          |
| `FinMarieAvancement`               | `client-progress`         | her Avancement: the next step, the six steps, the groups and their features ready |
| `FinMarieAvancementGroupe`         | `client-progress-group`   | a group's features, what to check and their readiness, ten a page                 |
| `FinMarieAvancementFonctionnalite` | `client-progress-feature` | a feature being built: its criteria, `Demander un changement`, Koklo              |
| `FinMarieAvancementSombre`         | `client-progress-dark`    | her Avancement, dark                                                              |
