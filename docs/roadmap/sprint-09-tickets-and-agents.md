# Sprint 9 · Tickets and Agents

**Duration**: one week · **Version**: v0.4.0 · **Goal**: a version Marie signed becomes tickets the coding agents build
exactly as it was thought. Koklo breaks the signed version down into tickets (one per validated screen, with the
features whose criteria it serves) grouped into one-week sprints; each ticket tells its agent what to build, how it is
tested (`@TS-nnn` scenarios) and when it is done; the agent of a developer takes it over MCP, reports its session and
opens its pull request; Koklo runs the checks (tests, the ticket's scenarios, the built screen against the validated
one, the signed version, a human review) and never merges. A built screen that drifts more than 4 px from its mockup
blocks the pull request until it is fixed or the change goes through Mockups and Marie. The Agents app lists the team's
agents, connects a new one without copying a token, shows what each can do and never will, pauses or unplugs it and
keeps everything they did. Marie follows the construction in her "Avancement" app, in plain words.

| Ticket  | Title                                                                                            | Size |
| ------- | ------------------------------------------------------------------------------------------------ | ---- |
| KO-1280 | Read less often while a person works                                                             | M    |
| KO-901  | Open the Tickets app, and "Générer les tickets" on a signed version                              | M    |
| KO-902  | Break a signed version down: Koklo proposes the tickets and their sprints                        | L    |
| KO-903  | See the version's sprints and what needs a look now                                              | M    |
| KO-904  | Follow a sprint in columns or as a list, move a ticket, flag it blocked                          | L    |
| KO-905  | Read what a ticket asks, and give its brief to the coding agent                                  | M    |
| KO-906  | Let an agent take a ticket and report its session                                                | M    |
| KO-907  | Link the ticket's pull request and run its checks, without ever merging                          | L    |
| KO-908  | Block a built screen that drifts from the validated one, and compare them                        | L    |
| KO-909  | Open the Agents app: the team's agents, an agent's sheet, pause and unplug                       | L    |
| KO-910  | Connect an agent without copying a token: command, consent, connected                            | L    |
| KO-911  | See what the agents did and their rights, and keep merge, sign, freeze and secrets human-only    | M    |
| KO-912  | Let Marie follow the construction in "Avancement"                                                | L    |
| KO-913  | Finish the sprint: dark mode, phone, board comparison, the tickets journey and the agents' guide | S    |

Order: KO-1280 first (the two apps add live module events that would multiply the desktop's reads), KO-901 then KO-902
(the app, then the tickets it holds), KO-903 and KO-904 (sprints and the board), KO-905 (the ticket and its brief),
KO-906 to KO-908 (the agent's session, the pull request, the screen check), KO-909 to KO-911 (the Agents app: list,
connection, actions and rights), KO-912 (Marie), KO-913 last.

**Decisions taken for this sprint** (reversible, to confirm with Jo):

- **Tickets are work tracking, in tables, not in the spec.** The spec holds what was agreed and signed (features,
  criteria, screens, mockups, data, stack); a ticket is how the agency builds it, changes state many times a day, holds
  people and agents, and must not make a commit on every move nor go through the Review. So `tickets_*` tables, not
  spec kinds; a ticket refers to the spec by its ids (`S-06`, `F-016`) and to the signed version (`spec-v0.1.0`). If the
  team later wants tickets in the repository, an export can write them (not this sprint).
- **Numbering `TK-nnn` per project**, sequential, never reused, the first ticket of a project being `TK-101` (as the
  boards draw it); a ticket keeps its number when it moves from sprint to sprint.
- **The breakdown is computed, not invented.** From the signed version's snapshot (`versions.get` and the specs'
  `ctx.spec.snapshot`): one ticket per validated screen, carrying the features of the version whose acceptance criteria
  that screen serves (`design.brief`'s features), at most 3 features a ticket (a screen serving more is split, features
  of one group kept together); a feature served by no screen gets a ticket of its own, without screen. Tickets follow
  the journeys' order, then grouped into one-week sprints of at most 7 tickets, the first sprint starting the day after
  the tickets are created. Koklo's LLM, when the organization has an AI key, only names the tickets in the person's words
  and may reorder them inside the journey's order ("Afficher les prestations" rather than the screen's title); without
  a key, a ticket is named after its screen. The structure (which features, which screen, which sprint) never depends
  on the model, so the same signed version gives the same tickets.
- **Four states** `to_do` ("À faire"), `in_progress` ("En cours"), `in_review` ("À relire"), `done` ("Terminé"), in
  this order, the board's four columns. **Bloqué is a flag with its reason** on the card, not a state: a blocked ticket
  stays in its column. A ticket moves by hand (drag or the card's menu), or by itself: an agent taking it puts it
  `in_progress`, its pull request opened puts it `in_review`, the pull request merged puts it `done`.
- **The ticket's pull request** is found by its branch (`tk-110-…`) or its title (`(TK-110)`) through the GitHub App's
  webhooks (`pull_request`, `pull_request_review`, `check_run`, `check_suite`, `push`), or reported by the agent
  (`tickets.linkPullRequest`). **Koklo never merges a ticket's pull request**: there is no operation for it, merging is
  human-only (below) and happens on GitHub.
- **Koklo publishes one check run per pull request, `Koklo · écran conforme`** (`koklo/screen`), through the GitHub
  App's existing `publishCheck` (check runs rather than a commit status: the App already holds `checks: write`), red
  while a screen drifts beyond 4 px or was not pushed, so the repository's branch protection can require it. The guide
  says how to require it and a human review; Koklo cannot stop an agent holding its own GitHub credentials from
  merging, branch protection can.
- **The screen check compares boxes, measured by one browser.** `koklo tickets screen push TK-112` (or the operation
  `tickets.pushScreen`, over MCP) opens the built page and the ticket's mockup in the same headless browser, at each
  validated support's size, reads the box of every element carrying a `data-k` of the mockup (the brief asks the agent
  to keep the mockup's keys), and sends both sets of boxes with a capture of the built page. Koklo computes the drift
  itself (a pure function: largest move or resize of an element, a missing key fails), against the threshold of the
  Design's sheet (`driftLimit`, 4 px). The check is as trustworthy as whoever runs the push: the guide recommends
  running it in CI with the ticket's pull request.
- **An agent is a personal agent token** (KO-004's `core_agent_tokens`), now with the agent's product (Claude Code,
  Codex, Cursor, another), its machine's name ("MacBook Pro de Moussa") and a pause. The tokens stay in the platform
  (the MCP door authenticates with them on every call); the new module `agents` brings the app, and its operations keep
  the `agents.*` ids the platform already has. **The list is shared with the team**: every member of the organization
  sees its agents (person, product, machine, what it does now, last action), never a token.
- **Connecting an agent issues its token without copy-paste**: the agent runs the pasted command, calls Koklo's MCP
  address, and the MCP authorization flow (OAuth 2.1 with PKCE, as the MCP specification asks remote servers; the
  device authorization grant for an agent without a browser, "Autre agent") creates an authorization request the person
  answers in Koklo ("Autoriser" / "Refuser"); on "Autoriser" Koklo mints the personal token and hands it to the agent,
  which stores it. The token is never shown. Client and Suivi roles connect no agent.
- **Human-only operations, enforced in the Kit.** An operation may be flagged `humanOnly`: an agent token (actor kind
  `agent`) is refused it on every door whatever its person's role (`kit.error.humanOnly`), and MCP does not list it.
  Flagged this sprint: signing a version (`versions.approve`; the acceptance report's signature later), freezing a
  deliverable (`framing.freeze`, `framing.reopen`), minting or approving tokens and confirmations (already person-only),
  and any operation that reads a secret's value. Merging has no operation at all. Koklo's own agent keeps ADR 0005's
  rule: an irreversible operation waits for the person's confirmation in Koklo.
- **Pause = the token is refused with a clear message** until resumed: "En pause, il ne prend aucun ticket. Ses droits
  restent, son historique aussi." An MCP call of a paused agent answers `agents.error.paused` (in the person's
  language, naming who paused it); its open ticket session stays open. The person pauses her own agent; the Owner and
  the Admin pause or unplug any agent of the team. Unplugging revokes the token (irreversible, with a confirmation).
- **Marie's "Avancement" is the client app of the `tickets` module** (`tickets.clientRead`, client only): it reads the
  readiness of each feature of the version being built (a feature is "Prête" when every ticket carrying it is done, "En
  construction" when one is started, "À venir" otherwise) and never shows tickets, people or agents. The steps' dates
  come from what happened (idea published, version handed to her, signed) and from the sprints' end; "Vos essais" and
  "Mise en ligne" are estimates until the Acceptance and Delivery apps (sprints 10 and 11) set them.
- Both modules stay previewed (`KOKLO_PREVIEW_MODULES`: `tickets` requires `versions` and `design`; `agents` requires
  nothing), so `develop` stays releasable. KO-913 says whether they leave preview.

**Data**:

- Tables of the `tickets` module (one migration per ticket that adds one, `pnpm db:generate`):
  - `tickets_breakdowns`: project, version (`0.1.0`), the proposal (tickets with title, screen, features, sprint, in
    order), `named_by` `rules` | `koklo`, created by and at, `applied_at`.
  - `tickets_sprints`: project, version, number (`1`, `2`…), `starts_on`, `ends_on` (dates in the project's time zone).
  - `tickets_tickets`: project, `number` (unique per project, `TK-` + number), title, version, sprint, `screen_id`
    (`S-06`, nullable), `feature_ids` (`F-016`…), `state` `to_do` | `in_progress` | `in_review` | `done`, `position` in
    its column, `blocked_reason` (null when not blocked), `assignee_id` (person), created by and at, `done_at`.
  - `tickets_sessions`: ticket, agent token, person, `started_at`, `ended_at`, `state` `working` | `ended`;
    `tickets_session_steps`: session, at, source `agent` | `github` | `koklo`, message key and parameters (or the
    agent's own words, 200 characters at most).
  - `tickets_pull_requests`: ticket, repository, number, title, head branch, base, head commit, `state` `open` |
    `merged` | `closed`, opened by (agent token or GitHub login), opened and merged at, and the five checks (`tests`,
    `scenarios`, `screen`, `version`, `review`), each `pending` | `passed` | `failed` with its detail parameters.
  - `tickets_screen_checks`: ticket, pull request, head commit, screen, mockup revision, support, the mockup's and the
    built page's element boxes by `data-k`, the drifts above the threshold, the largest drift, `passed`, the built
    page's capture (PNG, 2 MB at most), pushed by and at.
- Platform tables (`core/db`):
  - `core_agent_tokens` gains `client` (`claude-code` | `codex` | `cursor` | `other`), `machine`, `paused_at`,
    `paused_by`.
  - `core_agent_authorizations`: organization, client, machine, the PKCE challenge or the device code's hash and its
    user code, the person who answered, `state` `pending` | `approved` | `refused` | `expired`, `expires_at` (10
    minutes), the token it issued.
- No spec kind and no format change: tickets are not in the repository.

---

### KO-1280 · Read less often while a person works

**Module** `apps/web`, `core/shell`, `core/events` · **Size** M · **Status** In review · **Depends on** KO-1312

**Screens**: none.

**Why**: the Tickets and Agents apps add live module events (an agent's steps, a pull request's checks, a screen
pushed); today a module event makes every open window read again, and one person's desktop already makes about 1,200
reads a minute while she reviews and freezes, the organization's limit, so two people working at once are refused.

**To build**

- Module events name the module that emitted them: the SSE notice `module.event` carries `module` (still no payload,
  KO-007), and `useProjectEvents` invalidates only the queries of that module's keys (`orpc.<module>.key()`), after the
  burst settles (`FRAMING_SETTLE`); the windows' `onModuleEvent` callbacks go.
- Reads that several windows make after one change are shared: the desktop, the Framing folder and the Review read one
  `framing.overview` (one query key, one fetch in flight), as `versions.list`, `versions.get` and `review.overview` do;
  an `entity.changed` burst invalidates each key once.
- A read refused with `RATE_LIMITED` is tried again after the `Retry-After` delay the API sends (TanStack Query's retry
  reading the error), at most twice; a window whose read was refused shows its last data, never stays disabled.
- A test counts the reads: a web test replays a burst of 20 `entity.changed` and 20 `module.event` for one module with
  three windows open and asserts the number of requests; the deliverables journey runs with the default limits.

**Acceptance criteria**

- Given three windows open and a burst of 20 `entity.changed`, then `framing.overview` is read once.
- Given a `module.event` from `tickets`, then no query of another module is read again.
- Given a read answered `RATE_LIMITED` with `Retry-After: 2`, then it is tried again after 2 seconds and the window
  keeps its data meanwhile.
- Given the deliverables journey with the default limits (no raised `KOKLO_RATE_LIMIT_*`), then no read is refused and
  it passes.

**States to cover**: reconnection (everything shown is read again once), refused read.

**Operations**: none.

**Data**: none.

**Out of scope**: pushing data in the events themselves (still notices), server-side caching.

---

### KO-901 · Open the Tickets app, and "Générer les tickets" on a signed version

**Module** `tickets` (new), `versions` · **Size** M · **Status** In review · **Depends on** KO-605, KO-1280

**Screens**: `FinTickets` (frame, sidebar), `FinTicketsDecoupage` (sidebar before tickets exist), `FinVersionsSignee`
("Générer les tickets").

**Why**: once Marie signed, the team turns the version into work in its own app, next to the Versions it comes from.

**To build**

- The module `modules/tickets` (Kit module, previewed, `requires: ["versions", "design"]`), permissions `tickets.read`,
  `tickets.manage` (already kept from the Designer by the product space's `DESIGNER_NOT_CODE`) and `tickets.clientRead`
  (client only, KO-912); its app icon (orange, the ticket), its catalogs (fr, en) and its window, following "one window,
  one block".
- The sidebar: "Tickets" / "Les tickets de la version", the version's number ("v0.1.0"), then "Sprints" with their count
  and one entry per sprint with "7 sur 7" (done out of total), then "Équipe" › "Agents" with "2 au travail" (the agents
  working on a ticket of the version, KO-910). Before the version is broken down, the sidebar holds only "Découpage
  proposé" and the number of tickets proposed. The version followed is the one of the project's badge; the badge's
  version reads "v0.1.0 · en construction" once its tickets are created (KO-902).
- In Versions, the signed version's card (`FinVersionsSignee`) shows "Générer les tickets" where the Tickets app is on
  and the version has no tickets yet: it opens the Tickets app on the breakdown (KO-902). Once the tickets exist, the
  button reads "Ouvrir les tickets". This takes the `FinVersionsSignee` part of KO-1215 (the button and "en
  construction").
- The window opens on "Sprints" (KO-903) when the version has tickets, else on the breakdown; before any version is
  signed it says "Aucune version signée pour l’instant." with "Ouvrir Versions". It opens from the dock, from Koklo,
  from search ⌘K and from a link (`/p/$projectId/tickets/…`).
- Read operation `tickets.overview` (the version followed, whether it is broken down, its sprints with counts, the
  agents at work).

**Acceptance criteria**

- Given v0.1.0 signed and not broken down, when Awa opens Versions, then the card shows "Générer les tickets", which
  opens the Tickets app on "Découpage proposé".
- Given no signed version, then the Tickets window says so and offers to open Versions.
- Given a Designer, then the app opens read-only (no "Générer les tickets", no move).
- Given a client, then `tickets.overview` is refused.

**States to cover**: loading, error, no signed version, insufficient permissions, dark, narrow window (sidebar
collapses).

**Operations**: `tickets.overview` (read, `tickets.read`).

**Data**: the module's tables above (first migration: `tickets_sprints`, `tickets_tickets`, `tickets_breakdowns`).

**Out of scope**: the breakdown (KO-902), the sprints' page (KO-903).

**Built** (in review): the previewed module `modules/tickets` (requires `versions` and `design`; on in development and
staging), its first migration (`tickets_breakdowns`, `tickets_sprints`, `tickets_tickets`), `tickets.overview` and the
window (sidebar, `/sprints`, `/breakdown`, no signed version, loading, error, refusal), read through `readOf(host)`;
the client's roles never hold `tickets.read` or `tickets.manage` (`AGENCY_TICKETS` in the client template). The
signed card in Versions reads `tickets.overview` by its id: "Générer les tickets" (only with `tickets.manage`) or
"Ouvrir les tickets". The version followed is the desktop's when it is signed, else the lowest signed version not
delivered (the desktop follows v0.2.0 once v0.1.0 is signed), else the last delivered. Until KO-904 and KO-909 the
sprint lines and `Agents` open nothing (shown, `aria-disabled`); the agents at work count 0 until KO-906's sessions.
The badge's "en construction" comes with the tickets' creation (KO-902): the FinVersionsSignee drifts on the badge and
the state keep `KO-1215` until then. Boards FinTicketsDecoupage and FinTickets are compared on the frame, the sidebar
(one-window-rule), the trail and the title; their content is `pending` for KO-902 and KO-903; FinVersionsSignee's
button is compared.

---

### KO-902 · Break a signed version down: Koklo proposes the tickets and their sprints

**Module** `tickets`, `versions` · **Size** L · **Status** In review · **Depends on** KO-901

**Screens**: `FinTicketsDecoupage`.

**Why**: nobody writes fourteen tickets by hand from a signed spec; Koklo proposes them, each tied to its features, its
validated screen and its test scenarios, and the team creates them in one click.

**To build**

- The proposal, pure and tested in the module's domain (see Decisions): from the signed snapshot's screens, features and
  criteria, one ticket per validated screen with the features it serves (at most 3, split by group), a ticket per
  feature served by no screen, in the journeys' order, sprints of at most 7 tickets, one week each. Koklo names the
  tickets (and may reorder inside a journey) in `prepare` with `askKoklo` when the organization has an AI key; the
  names are checked (non-empty, 80 characters at most, one per ticket) and fall back on the screen's title.
- `tickets.propose` (write) stores the proposal in `tickets_breakdowns`; the window calls it when it opens on a signed
  version without a proposal. `tickets.breakdown` (read) gives it.
- The page: title "Découpage de v0.1.0", heading "Découper v0.1.0 en tickets", "Signée par Marie le 9 févr. · 28
  fonctionnalités, 14 écrans"; the violet card "Koklo propose 14 tickets en 2 sprints d’une semaine" / "Chaque ticket
  est relié à ses fonctionnalités, à son écran validé et à ses scénarios de test." with "Créer les 14 tickets"; the
  table "N°", "Ticket", "Écran validé", "Version", "Sprint" (row: "TK-101", "Afficher les prestations · 3
  fonctionnalités", "S-02 · Prestations", "v0.1.0", "Sprint 1"), 10 rows a page, "1–10 sur 14" and the pager.
- `tickets.create` (write, `tickets.manage`) creates the sprints and the tickets of the proposal in one transaction,
  numbers them (`TK-101`…), marks the breakdown applied, and calls `versions.markBuilding` (new, `versions.manage`,
  three doors) so the version reads "en construction" in Versions and on the project's badge. Refused when the version
  is not signed, or already broken down (`tickets.error.alreadyBrokenDown`, 409). Emits `tickets.changed`.
- Without an AI key, the card says "Koklo propose…" all the same, and the names are the screens' titles.

**Acceptance criteria**

- Given v0.1.0 signed with 14 validated screens and 28 features, when Awa opens the Tickets app, then 14 tickets in 2
  sprints are proposed, each with its screen, its features and "v0.1.0".
- Given the same signed version twice, then the proposal's tickets, screens, features and sprints are the same (only the
  names may differ with Koklo).
- Given a screen serving 5 features, then it gives two tickets.
- Given "Créer les 14 tickets", then 14 tickets `TK-101` to `TK-114` exist in 2 sprints, the version reads "en
  construction", and a second call is refused.
- Given Koklo's model failing, then the proposal is made with the screens' titles and says nothing is lost.

**States to cover**: proposing (skeleton rows), no AI key, error, nothing to break down (no validated screen),
insufficient permissions, dark.

**Operations**: `tickets.propose` (write, `tickets.manage`, asks Koklo), `tickets.breakdown` (read, `tickets.read`),
`tickets.create` (write, `tickets.manage`), `versions.markBuilding` (write, `versions.manage`).

**Data**: `tickets_breakdowns`, `tickets_sprints`, `tickets_tickets`; the version's state `building` in `versions.yaml`
(a new value, read as `validated` by older readers).

**Out of scope**: editing the proposal before creating it (the team moves tickets afterwards, KO-904), a version
planned after another one's tickets.

**Built** (in review): the breakdown is a pure function of the module's domain (`breakDown`, `nameTickets`), fed
through the modules that hold the spec: `design.screens` with the version (which now reads a signed version from its
snapshot, as the client signed it), `design.journeys` and `functional.list`. Sprints of at most 7 are balanced (15
tickets give 5, 5, 5); a screen giving several tickets names them `(1/2)`, `(2/2)` by the rules; Koklo's names are
checked one by one and it may reorder only inside a sprint and a journey, so no ticket changes sprint. The Kit reserves
`<module>.propose` for `defineProposal`, so the operation is `tickets.proposeBreakdown` (write, `asksKoklo`, `names`
for Koklo's own door and local agents; `naming` says `koklo`, `rules` without AI, or `failed`, which the page says
with "Rien n’est perdu"). `tickets.breakdown` gives the proposal with the keys its tickets will take; `tickets.create`
creates them once (an organization lock, then `tickets.error.alreadyBrokenDown`, 409), the first sprint starting the
day after in the person's time zone (no project time zone exists yet: KO-1283). The version's new state is the
existing `construction` (already in `versions.yaml`'s format and read by every reader), not a new `building` value;
`versions.markBuilding` holds a new permission `versions.build` (Owner, Admin, Developer; not the Designer, in
`DESIGNER_NOT_CODE`), since `versions.manage` is the Owner's and the Admin's only and a Developer creates tickets.
Board FinTicketsDecoupage is compared on its whole content (what stands against the window's right edge, the button
and the pages, where the board draws it; the rest shifted by the one-window rule).

---

### KO-903 · See the version's sprints and what needs a look now

**Module** `tickets` · **Size** M · **Status** In review · **Depends on** KO-902

**Screens**: `FinTickets`.

**Why**: the developer or the lead opens the app and sees at once where the version stands and which tickets wait for
a person.

**To build**

- The page "Sprints": heading "Tickets de v0.1.0", "14 tickets en 2 sprints · 9 terminés · tirés de la version signée
  le 9 févr.", the search field "Rechercher" (`/`, searches the tickets' numbers and titles, results as a list).
- "À regarder maintenant": the tickets that wait for a person, most urgent first, each with its number, its person's
  avatar, its title and why: "Pull request à relire" (a pull request whose human review is pending), "Bloqué : attend
  la clé Stripe de test" (the blocked reason, red), "Écart de 6 px avec l’écran validé" (a failed screen check,
  orange); the row opens the ticket. Hidden when nothing waits.
- "Sprints": the table "Sprint", "Dates", "Avancement", "État": "Sprint 1", "Du 10 au 17 févr.", "7 sur 7 terminés"
  with its bar (green when complete), "Terminé" or "En cours" (or "À venir" before it starts); a row opens the sprint
  (KO-904); "1–2 sur 2" and the pager past 10.
- Read operation `tickets.sprints` (sprints with counts and state, the waiting tickets with their reason).

**Acceptance criteria**

- Given TK-110 with a pull request awaiting review, TK-111 blocked and TK-112 with a screen drift of 6 px, then the
  three rows show with their reason in this order.
- Given sprint 1 with 7 done out of 7 and sprint 2 with 2 out of 7, then their rows read "Terminé" and "En cours".
- Given "TK-11" typed in the search, then the tickets TK-110 to TK-114 are listed.

**States to cover**: empty (no sprint), nothing waiting, loading, error, dark, phone (the table becomes rows).

**Operations**: `tickets.sprints` (read, `tickets.read`), `tickets.search` (read, `tickets.read`).

**Data**: none new.

**Out of scope**: creating or reordering sprints by hand (follow-up if asked), burndown charts.

**Built** (in review): the rules are pure in the module's domain (`sprintState`, `waitingTickets`, `searchTickets`).
A sprint is `Terminé` once all its tickets are done, `À venir` before its first day, else `En cours` (also past its last
day while tickets remain); "today" is the person's day. What waits is one row a ticket with its most urgent reason, a
pull request to review first, then blocked, then a screen drift, then by number; a done ticket never waits. Only the
blocked reason is stored yet: `tickets.sprints` feeds the pull request's review and the screen drift once KO-907 and
KO-908 store them (the domain takes them already). The signature's day comes from `versions.get`, and the people's
names from `ctx.people.names` (a former member's avatar stays blank). `tickets.search` is made with `defineSearch`, so
it is also the module's search ⌘K (results open the sprints until the ticket's page, KO-905); the page lists at most 50
results, with how many were found. The waiting rows and the sprint rows draw their chevron but open nothing until the
ticket's page (KO-905) and the sprint's (KO-904) exist. Board FinTickets is compared on its whole content (the left
part shifted by the one-window rule, what stands against the window's right edge where the board draws it); the demo's
assignees are named so their avatars take the board's tones.

---

### KO-904 · Follow a sprint in columns or as a list, move a ticket, flag it blocked

**Module** `tickets` · **Size** L · **Status** In review · **Depends on** KO-903

**Screens**: `FinTicketsSprint` (columns), `FinTicketsListe` (list), `FinTicketsSombre` (columns, dark).

**Why**: the team sees who builds what in the sprint and moves a ticket when work changes hands.

**To build**

- The sprint's page: the back button, heading "Sprint 2", "Du 18 au 24 févr. · 2 sur 7 terminés", the segment
  "Colonnes" / "Liste" (remembered per person) and "Rechercher".
- "Colonnes": four columns "À faire", "En cours", "À relire", "Terminé", each with its count. A card: number
  ("TK-111"), the robot glyph when an agent works on it, the person's avatar, title, "2 fonctionnalités · S-06 Paiement
  de l’acompte", and when relevant the blocked line "Bloqué : attend la clé Stripe de test" (red, no-entry glyph) or the
  drift line "Écart de 6 px avec l’écran validé" (orange, KO-908). A card opens the ticket.
- "Liste": "N°", "Ticket" (title and "3 fonctionnalités · S-08 Votre rendez-vous"), "Personne" (avatar and first name),
  "Version", "État" chip ("Terminé" green, "À relire" yellow, "En cours" blue, "À faire" grey), 10 rows a page, "1–7
  sur 7".
- Moving a ticket: drag between and inside columns, or the card's menu ("Passer en cours", "Passer à relire", "Passer
  à faire", "Marquer terminé", "Changer de sprint", "Attribuer à…"), keyboard-reachable. "Signaler un blocage…" asks
  the reason (120 characters), "Lever le blocage" clears it. Moving to "Terminé" by hand while a pull request is open
  asks for a confirmation ("La pull request #42 n’est pas fusionnée.").
- Every change emits `tickets.changed` (with KO-1280, only the Tickets queries read again).

**Acceptance criteria**

- Given sprint 2, then the columns hold 3, 1, 1 and 2 tickets and TK-111 shows its blocked reason.
- Given Karim drags TK-113 to "En cours", then it shows there for Awa without reloading, and the log says who moved it.
- Given a blocked ticket moved to another column, then it stays blocked.
- Given a Designer, then no card can be moved (`tickets.manage` refused).
- Given "Liste", then the seven tickets show with their state chip, and the choice is kept on the next opening.

**States to cover**: empty column, empty sprint, loading, error, insufficient permissions, dark, phone (one column at a
time, a column picker).

**Operations**: `tickets.sprint` (read, `tickets.read`), `tickets.move` (write: state, position, sprint),
`tickets.assign` (write), `tickets.block` and `tickets.unblock` (write), all `tickets.manage`.

**Data**: `tickets_tickets` (state, position, sprint, assignee, blocked reason).

**Out of scope**: the pull request's automatic moves (KO-907), custom columns.

**Built** (in review): the moves are pure in the module's domain (`moveTicket`, `changedPlaces`): a ticket takes its
place in the target column (clamped), both columns are renumbered and only the places that changed are written.
`tickets.move` takes a state, a position, a sprint, or several; entering `done` dates the ticket, leaving it clears the
date; a reorder inside a column writes no log line, a move does (`… a passé TK-113 en « En cours »`). `tickets.assign`
accepts only a member of the project (`ctx.people.names`) and its log names no one; `tickets.block` takes a trimmed
reason of 1 to 120 characters (the shared `ReasonDialog` gained a `maxLength`); `tickets.unblock` on a ticket that is
not blocked changes nothing and emits nothing. Every write emits `tickets.changed`; the page reads through
`readOf(host)`, shows each change at once and reads again after it (or puts the ticket back and says why). The people to
give a ticket to come from `team.members`, only for those who may manage. The `Colonnes` / `Liste` choice is kept in
the browser's storage, since Koklo has no per-person store (KO-1284). The robot, the drift line and the pull request are
fields of `tickets.sprint` that stay empty until KO-906 to KO-908 store them; the confirmation before `Terminé` already
reads the pull request. Native drag and drop, plus the card's menu for the keyboard; below 620 px one column with a
picker. Cards and list rows open nothing until the ticket's page (KO-905). The three boards are compared on their whole
content (the one-window rule's shifts as on FinTickets); the avatars are `avatar-tone` drifts (board FinTicketsSprint
paints Karim's green brighter than board FinTickets), and the `Colonnes` / `Liste` switch and the list's left part carry
a region tolerance of 2 %.

---

### KO-905 · Read what a ticket asks, and give its brief to the coding agent

**Module** `tickets`, `design` · **Size** M · **Status** In review · **Depends on** KO-904, KO-1311

**Screens**: `FinTicketsTicket` ("À construire").

**Why**: the person and her agent read the same thing: what to build, how it is tested and when it is done, tied to the
screen Marie validated.

**To build**

- The ticket's page: breadcrumb "Sprint 2 › TK-110", the back button, the title "Payer l’acompte" with its state chip
  ("À relire"), "TK-110 · Sprint 2 · Moussa et son agent", the tabs "À construire", "Session", "Pull request",
  "Historique".
- "À construire": "Fonctionnalités" with "9 critères", one row per feature ("F-016", "Payer un acompte", its group
  "Paiement de l’acompte", "5 critères", opens the feature in the Functional app); "Scénarios de test": "9 scénarios, un
  par critère, étiquetés @TS-016, @TS-017, @TS-011 dans les tests. La CI les rejoue à chaque pull request."; "Fait
  quand" with three checked lines "Chaque critère a son test, et tous passent.", "L’écran construit ne s’écarte pas de
  plus de 4 px de l’écran validé." (the Design's `driftLimit`), "Une personne a relu et fusionné la pull request sur
  GitHub.".
- The side card "Écran validé": the mockup of the main support in its sandboxed frame (KO-802), "S-06 Paiement de
  l’acompte", "Validé par Marie le 8 févr., ordinateur et téléphone", "Comparer avec l’écran construit" (KO-908, shown
  once a screen was pushed); then "Personne": avatar, "Moussa Keita", "avec Claude Code, branché par MCP" (or nothing
  when no agent).
- "Historique": the ticket's entries of the activity log (moves, blocks, assignments, pull request), newest first.
- `tickets.brief` (read): what a coding agent reads to build the ticket, over MCP: number, title, version and its tag
  (`spec-v0.1.0`), the features with each acceptance criterion's full text and its scenario tag (`@TS-016`), the
  "Fait quand" lines, the screen's brief (`design.brief` through `ctx.call`: mockup HTML per support with its `data-k`
  keys, texts, states, data fields, API operations), the branch and pull request conventions (`tk-110-<slug>`, title
  ending with `(TK-110)`), the commands (`koklo tickets screen push TK-110`), and the rule that it never merges. Reading
  it adds the session step "A lu TK-110 : 3 fonctionnalités, 9 critères et l’écran S-06" when the reader is an agent.

**Acceptance criteria**

- Given TK-110 with three features and 9 criteria, then the page lists them with "9 critères", and the scenarios line
  names `@TS-016`, `@TS-017`, `@TS-011`.
- Given Moussa's agent calls `tickets_brief` over MCP, then it gets the criteria's texts and the screen's mockup HTML,
  and the ticket's session shows "A lu TK-110…".
- Given a ticket without screen, then the side card says "Pas d’écran pour ce ticket." and the brief has no screen.

**States to cover**: loading, error, no person, no agent, ticket without screen, dark, phone (the side card under the
content).

**Operations**: `tickets.ticket` (read, `tickets.read`), `tickets.brief` (read, `tickets.read`), `tickets.history`
(read, `tickets.read`).

**Data**: none new.

**Out of scope**: writing the scenarios (the agent does, sprint 10 runs them in the acceptance campaign).

**Built** (in review): the spec is read through the modules that hold it, never imported: the features, their groups
and criteria counts through `functional.list` at the ticket's version (then every feature, for one planned earlier),
the criteria's texts through `functional.get`, the screen's sheet through `design.brief` at the ticket's version (its
main support's mockup, its widths, its `driftLimit`), the client's validation through `mockups.mockup` (none where
Mockups is off). A feature's scenario tag is its number (`F-016` → `@TS-016`), one scenario per criterion; the branch
is `tk-110-` and the title's slug (40 characters at most), the pull request's title ends with `(TK-110)`. The brief's
`doneWhen` and `rules` (never merge; keep the mockup's `data-k` keys) are in the reader's language, the screen's sheet
is `design.brief`'s whole answer. `tickets.history` filters the project's activity log (`activity.list`, through
`ctx.call`) on the Tickets entries naming the ticket, and the creation it was one of; it reads the latest 500 entries and
says when it stopped before the end (KO-1286). Reading the brief adds no session step yet: the sessions' table comes
with KO-906 (KO-1285). The agent and `Comparer avec l’écran construit` are fields (`agent`, `screen.pushed`) that stay
empty until KO-906 and KO-908; `Session` and `Pull request` say that nothing is there yet. The page is
`/ticket/TK-110`; cards, list rows, the waiting rows, the page's search results and search ⌘K open it (a click
anywhere on a card or row, or its title's button from the keyboard); the trail and the sidebar show the ticket's
sprint. The side card shows the mockup in the shared sandbox's rules (`sandbox=""`, the frame's policy), its page laid
out at the support's width and scaled to 270 × 150 px; the validation reads `Validé par Marie le 8 févr., ordinateur
et téléphone`, the main support first. Board FinTicketsTicket is compared on the title, the tabs, the features' left
part, the scenarios' heading and `Fait quand` (shifted by the one-window rule); the page takes the window's width, so
the criteria counts, the scenarios' line (it wraps elsewhere) and the side card (with Moussa's avatar tone) are
`full-width-rule` drifts.

---

### KO-906 · Let an agent take a ticket and report its session

**Module** `tickets` · **Size** M · **Status** In review · **Depends on** KO-905

**Screens**: `FinTicketsSession`.

**Why**: the developer sees what her agent does on the ticket, step by step, without watching its terminal.

**To build**

- `tickets.mine` (read): the tickets of the agent's person in the current sprint, to do first. `tickets.take` (write):
  assigns the ticket to the caller's person if free, opens a session for the agent token (the Koklo agent or a person
  can take too, without session), moves it to "En cours". `tickets.report` (write): adds a step in the agent's words or
  as a known step (`branch`, `tests_written`, `tests_passing`, `pull_request`), 200 characters at most.
  `tickets.endSession` (write).
- Known steps from GitHub too: a push on `tk-110-…` adds "A créé la branche tk-110-acompte" (KO-907's webhooks).
- The "Session" tab: the card "Agent de Moussa · Claude Code, branché par MCP" / "Il agit avec les droits de Moussa
  (Développeur). Il ne fusionne pas." then one row per step with its time ("09:12", "A lu TK-110 : 3 fonctionnalités, 9
  critères et l’écran S-06"; "09:13", "A créé la branche tk-110-acompte"; "09:40", "A écrit 9 tests, un par critère";
  "10:31", "Tous les tests passent sur sa machine"; "10:42", "A ouvert la pull request #42 et demandé une relecture").
  Without a session: "Aucun agent n’a encore pris ce ticket."
- Each step emits `tickets.changed`; the open tab adds the row live.

**Acceptance criteria**

- Given Moussa's agent calls `tickets_take` on TK-110, then TK-110 is "En cours", assigned to Moussa, with the robot
  glyph on its card.
- Given the agent reports `tests_written` with 9, then the Session tab shows "A écrit 9 tests, un par critère".
- Given a ticket taken by another person, then `tickets.take` is refused (`tickets.error.taken`).
- Given a Designer's agent, then `tickets.take` is refused (her role has no `tickets.manage`).

**States to cover**: no session, session ended, agent paused (KO-909), loading, error, dark.

**Operations**: `tickets.mine` (read, `tickets.read`), `tickets.take`, `tickets.report`, `tickets.endSession` (write,
`tickets.manage`), `tickets.session` (read, `tickets.read`).

**Data**: `tickets_sessions`, `tickets_session_steps` (migration).

**Out of scope**: launching the agent from Koklo on a machine (as Mockups does with a drawing, follow-up if asked).

**Built** (in review): an agent is the actor kind `agent` with its personal token's id; the Koklo agent (`koklo`) and
a person take a ticket without a session. `tickets.take` refuses a ticket another person holds, or where another
agent's session is open (`tickets.error.taken`, naming the holder); taking again what the agent holds changes nothing;
it moves the ticket from `À faire` to `En cours` only (a ticket already in review or done keeps its column) and logs
`a pris TK-110`. The session's product (`claude-code`, `codex`, `cursor`, `other`) is read from the token's name when
the session opens (`agents.listTokens`), until KO-909 stores it on the token. `tickets.report` takes a known step
(`branch`, the ticket's own branch by default; `tests_written` with `count`; `tests_passing`; `pull_request` with
`number`) or the agent's own words (200 characters at most), only from the agent holding the open session
(`tickets.error.noSession`); a step leaves no line in the project's log (the take and the end do), it is stored as a
message key and its parameters, rendered in each reader's language. `tickets.mine` reads the sprint being built (else
the next one not done, else the last). KO-1285 is folded in: `tickets.brief` became a write with a read's permission,
its reads in `prepare` (outside the transaction), so the agent holding the ticket's session gets `A lu TK-110 : 3
fonctionnalités, 9 critères et l’écran S-06` (source `koklo`); a person reading it adds nothing and no log line. The
robot on a card, `2 au travail` and `Moussa et son agent` come from the open sessions (the page names the latest
session's agent, open or ended). GitHub's steps are ready (`addStep` with source `github`, `ticketOfBranch`) and wait for
KO-907's webhooks. The `Session` tab reads `tickets.session` when opened and again on `tickets.changed`; it says an
ended session (`Session terminée à 11:02.`), an agent without a known product, a person whose role cannot be read, and
no step yet. Erasing a person deletes her agents' sessions and steps. The paused state waits for KO-909. Board
FinTicketsSession is compared on the agent's card and the five steps (shifted by the one-window rule); the boxes' end
side is a `full-width-rule` drift and Moussa's avatar an `avatar-tone` drift.

---

### KO-907 · Link the ticket's pull request and run its checks, without ever merging

**Module** `tickets`, `connectors/github`, `apps/api` · **Size** L · **Status** In review · **Depends on** KO-906

**Screens**: `FinTicketsPR`, `FinTicketsEcart` (the header and the checks; the comparison is KO-908).

**Why**: the team sees in one place whether the ticket's pull request can be merged, and Koklo guarantees no agent
merges it.

**To build**

- Webhooks: `normalizeWebhook` reduces `pull_request` (number, title, head branch and commit, base, state, merged),
  `pull_request_review` (state, whether the reviewer is a person or a bot/app), `check_run` and `check_suite` (name,
  conclusion, head commit) to the contract's fields, still without personal data beyond the GitHub login. The API's
  `/webhooks/github` routes them to the tickets module (a Kit webhook participation or an internal event).
- Linking: a pull request whose head branch starts with `tk-110` or whose title holds `(TK-110)` is linked to TK-110;
  `tickets.linkPullRequest` (write) lets the agent report it. Opening it moves the ticket to "À relire" and adds the
  session step; merging it moves it to "Terminé"; closing it unmerged moves it back to "En cours".
- The five checks, recomputed on each event and stored: "Tests" ("48 sur 48 passent", from the report the CI pushes with
  `koklo tickets report TK-110 --junit <file>` or `tickets.reportTests`; without a report, the pull request's GitHub
  check runs), "Scénarios du ticket" ("9 sur 9 : @TS-016, @TS-017, @TS-011", the report's tests tagged with the
  ticket's scenario tags, one per criterion), "Écran conforme à l’écran validé" (KO-908: "S-06 · écart maximal 1 px,
  seuil 4 px"), "Version signée" ("Le ticket fait partie de spec-v0.1.0": the ticket's version is signed and its tag
  set), "Relecture humaine" ("Awa ou Karim, sur GitHub" while pending: the team members holding `tickets.manage`; an
  approval by a bot or an app does not count). Glyphs: green check, red cross, clock.
- The "Pull request" tab: the card "#42 · Payer l’acompte (TK-110)" / "Branche tk-110-acompte vers develop · ouverte par
  l’agent de Moussa à 10:42" with "Ouvrir sur GitHub" (or, when a check blocks, "… · un contrôle bloque" and
  "Comparer avec l’écran validé", KO-908); the five checks; the footer "Koklo lance les contrôles et ne fusionne jamais
  : une personne fusionne sur GitHub.". Without a pull request: "Pas encore de pull request." and the conventions.
- The check run `Koklo · écran conforme` published on the head commit through `publishCheck` (see Decisions), updated on
  each screen check.

**Acceptance criteria**

- Given a `pull_request` opened on `tk-110-acompte` titled "Payer l’acompte (TK-110)", then TK-110 is "À relire" and the
  tab shows #42 with its five checks.
- Given a report with 48 tests passing, 9 of them tagged with the ticket's scenarios, then "Tests" and "Scénarios du
  ticket" pass with those counts.
- Given an approval from a GitHub App, then "Relecture humaine" stays pending.
- Given the pull request merged, then TK-110 is "Terminé" and its sprint counts one more done.
- Given any door, then no operation merges a pull request (a test over the registry: no `tickets.*` operation calls the
  connector's `mergePullRequest`).

**States to cover**: no pull request, checks pending, GitHub unreachable (last known checks, dated), repository not
connected, dark.

**Operations**: `tickets.pullRequest` (read, `tickets.read`), `tickets.linkPullRequest`, `tickets.reportTests` (write,
`tickets.manage`).

**Data**: `tickets_pull_requests` (migration); the contract's normalized webhooks for the four events.

**Out of scope**: the screen comparison itself (KO-908), GitLab.

**Built** (in review): the contract gains typed webhooks (`PullRequestWebhook`, `PullRequestReviewWebhook`,
`CheckWebhook`, with the repository's id and full name) and `normalizeWebhook` fills them, keeping no body, email or
commit, only logins (a review left through a GitHub App, or by a `Bot`, is a bot's). `/webhooks/github` hands them, and
pushes, to the tickets module when it is on (`applyGithubEvent`, exported by the module, run as the platform in one
transaction per project with `ctx.emit`, never holding back the spec's sync): the project whose repository it is links
a pull request by its branch or title; the projects of the same installation only update one already linked with that
repository, which is how a pull request of another code repository an agent reported keeps its checks (a project knows
only its spec's repository: KO-1289). Who opened it is the agent whose session is open on the ticket (else the GitHub
login); a pull request linked to one ticket stays with it. The state moves the ticket only when it changes (a person
may move it back by hand while it stays open). The checks are stored with the facts they come from (the CI's report,
the head commit's check runs, the reviewers' standing reviews); a new head commit forgets the report and the runs; a
comment leaves an approval standing, a dismissal removes it. `Version signée` is read again from `versions.get` at
each read of the tab (signed and its tag set; the tag pending waits, unsigned fails) since GitHub's events cannot call
another module. `Relecture humaine` waits naming the team's owners, admins and devs but the pull request's own person
(`Awa ou Karim, sur GitHub`). `Écran conforme` stays waiting (`Pas encore d’écran construit.`) until KO-908;
publishing the check run `Koklo · écran conforme` needs the worker's git port and KO-908's verdict: KO-1287.
`tickets.reportTests` takes the tests as a list (name, outcome, tags, those of the name counting): the JUnit command is
KO-1288. The link's log line is `a relié la pull request #42 à TK-110`; a report and GitHub's events write none. No
operation merges: a test over the module's operations and sources, and the parity test, say so. The tab's states
"repository not connected" and "GitHub unreachable" wait for KO-1289 (the read keeps the last known checks and their
`checkedAt`); dark is KO-913's. Board FinTicketsPR is compared on the card, the checks and the footer (shifted by the
one-window rule; the card and the checks with a 2 % tolerance, their text landing a fraction of a pixel from the
board's); the screen check's row is `pending` for KO-908 and the end side a `full-width-rule` drift.

---

### KO-908 · Block a built screen that drifts from the validated one, and compare them

**Module** `tickets`, `apps/cli`, `mockups` · **Size** L · **Status** In review · **Depends on** KO-907, KO-803

**Screens**: `FinTicketsEcart` (the failed check), `FinTicketsComparer`.

**Why**: what Marie validated is what gets built; a screen that moved by more than 4 px does not reach `develop`
unless the change goes through Mockups and Marie.

**To build**

- `koklo tickets screen push TK-112 --url <built page>` (apps/cli): reads the ticket's brief, opens the mockup and the
  built page in the same headless browser at each validated support's size, measures the box of every `data-k` element
  of the mockup in both (reusing the mockup's measure of KO-803), captures the built page, and sends it all with
  `tickets.pushScreen` (also callable over MCP with the boxes already measured).
- The comparison, pure and tested: for each key, the move and resize of its box relative to the screen's frame; a key
  missing from the built page fails; the drift is the largest, compared with the Design's `driftLimit` (4 px). Stored
  in `tickets_screen_checks` per support with the head commit; updates the pull request's "Écran conforme à l’écran
  validé" check ("S-04 · le bouton « Continuer » est 6 px trop bas, seuil 4 px", the element named by its role and
  text) and the `Koklo · écran conforme` check run; the ticket's card and "À regarder maintenant" show "Écart de 6 px
  avec l’écran validé".
- The comparison page: breadcrumb "Sprint 2 › TK-112 › Comparer", heading "Comparer avec l’écran validé", "TK-112 · S-04
  Choix du créneau · pull request #44", the segments "Côte à côte" / "Superposé" and "Ordinateur" / "Téléphone" (the
  validated supports); left "Écran validé par Marie le 8 févr." (the mockup in its sandboxed frame), right "Écran
  construit · pull request #44" (the capture, framed red when it drifts, each drifting element marked with its drift
  "6 px"); "Superposé" lays the capture over the mockup with a slider. The banner "Le bouton « Continuer » est 6 px plus
  bas que sur l’écran validé" / "Le seuil est de 4 px. Un écart voulu passe par Maquettes, puis par la validation de
  Marie." with "Demander la correction à l’agent".
- `tickets.requestFix` (write): adds to the ticket's session a fix request naming the elements and their drifts, which
  the agent reads in `tickets.mine` and `tickets.brief`; the button then reads "Correction demandée".

**Acceptance criteria**

- Given the built S-04 where the `cta` key sits 6 px lower than on the mockup, when the screen is pushed, then the check
  fails, the check run `Koklo · écran conforme` is red on the head commit and the card shows "Écart de 6 px avec
  l’écran validé".
- Given a drift of 1 px, then the check passes with "écart maximal 1 px, seuil 4 px".
- Given a mockup key missing from the built page, then the check fails naming it.
- Given "Demander la correction à l’agent", then Karim's agent reads the fix request in `tickets_mine`.
- Given "Superposé" and "Téléphone", then the phone capture lays over the phone mockup.

**States to cover**: no screen pushed (the check pending, "Pas encore d’écran construit."), one support pushed out of
two, the capture too large, the mockup changed since (the check compares with the revision validated for the version),
dark, phone (the two screens one under the other).

**Operations**: `tickets.pushScreen` (write, `tickets.manage`), `tickets.screenCheck` (read, `tickets.read`),
`tickets.requestFix` (write, `tickets.manage`).

**Data**: `tickets_screen_checks` (migration).

**Out of scope**: comparing texts and colours (the boxes only), accepting a drift (it goes through Mockups and Marie).

**Built** (in review): the comparison is pure in the module's domain (`compareScreens`): for each key of the mockup its
box's move and resize on the built page (largest of the four, rounded to the pixel, with its way: lower, higher, left,
right, wider, narrower, taller, shorter), a key missing fails, a key drawn twice counts by its first box; it fails past
the Design's `driftLimit` (strictly more than 4 px). `tickets.pushScreen` takes, per validated support, the viewport and
both sets of boxes (key, box, role and text, so the check names `le bouton « Continuer »`) and an optional PNG capture
(2 MB at most, else refused, as a support the screen is not validated on); the supports to push are those the client
validated (`mockups.mockup`), else those drawn. One row per support in `tickets_screen_checks` with the head commit and
the mockup's revision at the ticket's version; the capture is kept apart in `tickets_screen_captures` (the Kit's
`ctx.storage` is not wired in the API yet: KO-1291), so that lists never read it. The open pull request's check follows
the pushes made for its head commit (a new head commit forgets them): it fails on the largest drift or the first key
missing, waits while a validated support is not pushed (`S-01 · pas encore poussé sur téléphone`), passes with the
largest drift; while it fails, `Relecture humaine` reads `Après la correction` and the card's subline says `un contrôle
bloque` in place of who opened it, with `Comparer avec l’écran validé` instead of GitHub (board FinTicketsEcart). A
screen pushed before the pull request opens is stored and drawn on the card, but the check waits for a push made once
it is open (KO-1290). The card's and the Sprints page's drift is the largest of the last failed pushes. The comparison
page is `/ticket/TK-112/compare` (trail `Sprint 2 › TK-112 › Comparer`), read with `tickets.screenCheck` and
`captures: true`: the mockup in the shared sandbox's rules and the capture at the same scale, the built frame red with
`6 px` beside each drifting element, `Superposé` laying the capture over the mockup with a slider for its opacity, the
frames wrapping one under the other in a narrow window; a mockup changed since the push says to push again. `tickets.requestFix` marks the
last failed pushes and adds `Correction demandée sur l’écran S-04 : 1 écart avec l’écran validé` to the open session;
`tickets.mine` and `tickets.brief` give the agent `fix` (each element, its support, way and pixels) until a
push passes; asking again changes nothing. `koklo tickets screen push TK-112 --url <built page> [--head <commit>]` reads
the validated supports and mockups through `tickets.screenCheck`, lays both pages out in Playwright's Chromium (loaded
when the command runs; the repository's CI installs it) at each support's width (height 800, 844 on a phone, 1024 on a
tablet), reads every `data-k` box in the page, captures the built page (sent without it past 2 MB) and exits 2 when it
drifts. Publishing the check run `Koklo · écran conforme` stays KO-1287 (it needs the worker's jobs, not wired for
operations). Boards FinTicketsEcart and FinTicketsComparer are compared (the one-window rule's shifts; on
FinTicketsComparer the two frames share the window's whole width, so they, the segments and the banner are a
`full-width-rule` drift), and FinTicketsPR's screen row now passes with `S-06 · écart maximal 1 px, seuil 4 px`. Dark is
KO-913's.

---

### KO-909 · Open the Agents app: the team's agents, an agent's sheet, pause and unplug

**Module** `agents` (new), `apps/api` (platform `agents.*`), `core/db` · **Size** L · **Status** In review ·
**Depends on** KO-004, KO-906

**Screens**: `FinAgents`, `FinAgentsFiche`, `FinAgentsPause`, `FinAgentsLea`, `FinAgentsSombre`.

**Why**: the team knows which agents act for whom, on which machine, what each is doing now, and can stop one at once.

**To build**

- The module `modules/agents` (Kit module, previewed): its app icon (teal, the robot), catalogs and window. The sidebar:
  "Agents" / "Branchés par MCP" (or "Votre agent, vos droits" for a person who has none), "Agents" with the count, "Ce
  qu’ils ont fait", "Droits", "Brancher un agent", then "Par personne" with each person's first name and agent
  ("Moussa", "Claude Code").
- The list: heading "Agents" ("Agents de l’équipe" for a person without agent), "Les agents de code de l’équipe,
  branchés par MCP. Chacun agit avec les droits de sa personne, sans ouvrir Koklo.", "Brancher un agent"; the table
  "Personne", "Agent", "Poste", "En ce moment", "Dernière action" ("Moussa Keita", "Claude Code", "MacBook Pro de
  Moussa", green dot "TK-110 · attend la relecture", "il y a 2 min"; grey dot "En pause"); "1–3 sur 3"; the footer "Un
  agent fait tout ce que fait Koklo, dans les limites des droits de sa personne. Aucun agent ne fusionne ni ne signe.".
  "En ce moment" reads the agent's open ticket session where the Tickets app is on (`tickets.agentActivity`).
- For a person without agent (`FinAgentsLea`), the card "Vous n’avez pas encore branché d’agent" / "Votre agent pourra
  lire les écrans validés et retoucher une maquette, avec vos droits de Designer. Deux minutes suffisent." (what her
  role allows, KO-911) with "Brancher mon agent".
- The sheet: breadcrumb "Agents › Claude Code · Moussa", the person's avatar, "Claude Code", "Moussa Keita · MacBook
  Pro de Moussa · branché le 10 févr.", "Mettre en pause" and "Débrancher…" (red). The status card: "Au travail ·
  dernière action il y a 2 min", "TK-110 · Rappel par SMS la veille", "Pull request #42 ouverte, elle attend la
  relecture de Karim." with "Ouvrir le ticket"; paused: "En pause · dernière action il y a 2 min" / "En pause, il ne
  prend aucun ticket. Ses droits restent, son historique aussi." and "Reprendre". "Ce qu’il peut faire" (the role's
  rights, KO-911) and "Ce qu’il ne fera jamais" ("Fusionner une pull request", "Figer un livrable ou signer une
  version", "Lire les secrets et les clés"), "Les droits de Moussa : Développeur. Ils changent avec son rôle, dans
  Équipe."; "Dernières actions" with "Tout voir" (KO-911's table, 5 rows).
- Pause: `agents.pause` / `agents.resume` set `paused_at`; the MCP door refuses a paused token with
  `agents.error.paused` ("Cet agent est en pause depuis {date}, mis en pause par {name}. Reprenez-le dans Agents.").
  Unplug: `agents.revokeToken` (made irreversible, with the dialog "Débrancher Claude Code ?"). The person acts on her
  own agent; the Owner and the Admin on any (`agents.manage`).
- `agents.list` gives the team's agents (no longer only the caller's tokens), `agents.get` one agent; this takes the
  Agents-list part of KO-1234.

**Acceptance criteria**

- Given three agents in the organization, when Léa (Designer, no agent) opens Agents, then she sees the three, the card
  "Vous n’avez pas encore branché d’agent" and no token anywhere.
- Given Awa pauses Moussa's agent, then its next MCP call is refused with the paused message in Moussa's language, and
  the list shows "En pause".
- Given "Reprendre", then the next call runs.
- Given Karim (Développeur) on Moussa's agent, then "Mettre en pause" and "Débrancher…" are not offered and
  `agents.pause` is refused.
- Given "Débrancher…" confirmed, then the token is revoked and the agent leaves the list; its actions stay in the log.

**States to cover**: no agent in the team, the person's own agent, paused, unplugged, loading, error, dark, phone.

**Operations**: `agents.list`, `agents.get` (read, member of the organization), `agents.pause`, `agents.resume`
(write), `agents.revokeToken` (irreversible), own agent or `agents.manage`.

**Data**: `core_agent_tokens` + `client`, `machine`, `paused_at`, `paused_by` (migration).

**Out of scope**: connecting (KO-910), the full log and the rights page (KO-911), per-project agents.

**Built** (in review): the previewed module `modules/agents` declares no operation: an agent is a personal token, the
platform's data, so `agents.list`, `agents.get`, `agents.pause`, `agents.resume` and `agents.revokeToken` live in
`apps/api/src/agents/` on the three doors (parity kept). `agents.manage` is a core permission (the Owner and the
Admin), kept out of the spaces' roles; a person pauses, resumes or unplugs her own agent. The token gains `client`
(`claude-code`, `codex`, `cursor`, `other`, backfilled from the name by the migration and read from it when a client
does not say), `machine`, `paused_at` and `paused_by`; `tickets.session` now reads the stored product. A paused token's
tool calls are refused over MCP with `agents.error.paused` (date and who paused it, in the agent's person's language;
the API now loads every installed module's catalog, not only the Kit's) while `tools/list` still answers, and it does
not touch `last used`. `agents.revokeToken` became irreversible: over MCP it waits for the person's confirmation, the
screen asks it in the dialog. The rights are the role's (`framing.read`, `tickets.manage`, `functional.write`,
`design.write`): a developer may also retouch a screen in Mockups, so the sheet shows five rows where the board shows
four. `Dernières actions` is the agent's latest five log lines in the projects of the spaces the caller reaches.
`En ce moment` is read by the window with `tickets.agentActivity` (new, `tickets.read`) in the open project: per agent,
its latest open session's ticket and what it does (fixing a drift, waiting for a review, its pull request, blocked,
working), with the server's own words for a fix. `Brancher un agent`, `Tout voir` and the sidebar's other entries are
shown disabled until KO-910 and KO-911. The sheet takes the window's whole width (rule "full width"). Boards FinAgents,
FinAgentsLea, FinAgentsFiche, FinAgentsPause and FinAgentsSombre are compared in the `/dev/shell` demo: the trail, the
titles, the status and the names are shifted by the one-window rule; the sidebar and lights are `one-window-rule`
drifts, the table's other columns too (the window is 20 px wider), the avatars `avatar-tone` drifts, the buttons and
the actions `full-width-rule` drifts, the connect buttons KO-910 drifts, the rights and the dark board's detail line
KO-909 drifts. The paused state of the Tickets app's Session tab is KO-1292.

---

### KO-910 · Connect an agent without copying a token: command, consent, connected

**Module** `agents`, `apps/api` (MCP authorization), `tickets` · **Size** L · **Status** In review · **Depends on** KO-909

**Screens**: `FinAgentsBrancher`, `FinAgentsAutoriser`, `FinAgentsBranche`, `FinTicketsAgents`.

**Why**: a developer connects Claude Code in two minutes without ever handling a secret, and knows exactly what it will
be allowed to do before saying yes.

**To build**

- The page "Brancher un agent": "Votre agent travaille avec vos droits, depuis votre terminal ou votre éditeur, sans
  ouvrir Koklo."; "1. Votre agent": "Claude Code", "Codex", "Cursor", "Autre agent"; "2. Collez cette commande dans
  votre terminal": the command for that agent with the instance's MCP address (`claude mcp add --transport http koklo
  https://mcp.koklo.atelier-lumiere.fr` for Claude Code) and "Copier"; "3. Autorisez-le": "Au premier appel de votre
  agent, Koklo vous demande de confirmer ici. Rien ne passe sans votre accord." with "C’est collé", which turns into a
  spinner "En attente".
- The MCP authorization (see Decisions): the MCP door answers an unauthenticated call with its protected-resource
  metadata; Koklo's authorization server (dynamic client registration, authorization code with PKCE, and the device
  authorization grant for "Autre agent") records a request in `core_agent_authorizations` with the agent's product and
  machine name, and shows it to the signed-in person: in the open Agents window (pushed by an event) and on the page the
  agent opens in the browser.
- The dialog: "Claude Code veut se brancher à Koklo", "Depuis le MacBook Pro d’Awa · Paris · à l’instant" (the place
  from the request's time zone, never from the address), "Avec vos droits, il pourra" (the rights her role gives,
  KO-911), "Il ne pourra jamais" (the human-only list), "Vous pourrez le mettre en pause ou le débrancher à tout moment,
  dans Agents.", "Refuser" / "Autoriser". "Autoriser" mints the token (`core_agent_tokens`, named after the product and
  the machine) and completes the flow; the token never shows. "Refuser" ends it; an unanswered request expires after 10
  minutes.
- Connected: "Claude Code est branché" / "Sur le MacBook Pro d’Awa, avec vos droits de Propriétaire." with "Voir
  l’agent".
- Client and Suivi are refused ("Votre rôle ne branche pas d’agent.").
- The Tickets app's "Agents" view (`FinTicketsAgents`): "Agents", "Les agents de code de l’équipe, branchés par MCP.
  Chacun agit avec les droits de sa personne.", the table "Personne", "Agent", "Rôle", "En ce moment" ("Léa", "Pas
  d’agent branché", "Designer"); "1–3 sur 3"; the card "Brancher votre agent" / "Claude Code, Codex ou Cursor lisent les
  tickets, ouvrent les pull requests et lancent les contrôles, sans ouvrir Koklo. Aucun agent ne fusionne." with the
  same command as the Agents app (the board's `npx @koklo/mcp` command is a drift: one command for both) and "Copier".

**Acceptance criteria**

- Given Awa chooses "Claude Code", then the command names the instance's MCP address.
- Given the agent's first call, then the dialog shows in Awa's Agents window with the agent and the machine, and
  "Autoriser" gives the agent a working token (the next MCP call runs as Awa's agent).
- Given "Refuser" or 10 minutes without answer, then the agent gets no token.
- Given a client, then the authorization is refused.
- Given the device grant, then the agent polls and gets its token once Awa authorized the displayed code.

**States to cover**: waiting, refused, expired, already connected on this machine (a second token, named "… (2)"),
error, dark, phone.

**Operations**: `agents.authorizations` (read, own), `agents.authorize` and `agents.refuse` (write, person only), the
authorization server's endpoints (outside the registry, like sign-in).

**Data**: `core_agent_authorizations` (migration).

**Out of scope**: agents acting for several organizations with one token, rotating tokens.

**Built** (in review): the MCP authorization follows the specification of 2026-07-28 (checked while building): the
door's 401 names its protected-resource metadata (RFC 9728, `/.well-known/oauth-protected-resource/mcp`), the
authorization server's metadata (RFC 8414) offers the authorization code with PKCE S256, the `resource` parameter
(RFC 8707), `iss` in the answer (RFC 9207), client metadata documents (an `https` client id, fetched once with a public
address only, no redirect, 5 s and 16 KB at most) and dynamic registration (kept for older clients: a signed
`kc_` id, nothing stored), and the device grant (RFC 8628) for `koklo mcp`, which now connects itself and keeps its token
in `~/.config/koklo/tokens/<host>` (0600). Redirects are a loopback address (any port) or a private scheme, never
`https`. `/api/oauth/authorize` records the request in `core_agent_authorizations` (hashed codes, the machine from the
browser, the time zone for the place) and sends the browser to the Agents window's `/authorize/<id>`; once answered
there, `/api/oauth/continue` gives the agent its code, or `access_denied`, only for the person who answered. The
token endpoint mints the token once, in a transaction, re-checking the membership and the role, named after the
product and the machine (`… (2)` for a second one); the token is long-lived and never shown. The connect page asks
`agents.authorizations` every 2 seconds while it is open (the event push is KO-1293): the dialog shows in the window
the person has open and on the page the agent opened; step 3 follows it to `branché`, `refusé` or `expiré`
(`Recommencer`). Client and Suivi read `Votre rôle ne branche pas d’agent.` and only `Refuser`. `Autre agent` gives
`koklo mcp --url <instance>` and a field for the code it shows (the command line is not published yet, nor the Codex
and Cursor commands tried on a real instance: KO-1294). The Tickets app's `Agents` view lists the team's agents with
what they do now, then each Developer and Designer without one, and the same command. Boards FinAgentsBrancher,
FinAgentsBranche and FinTicketsAgents are compared in the `/dev/shell` demo (the one-window rule shifts the content,
the sidebar and lights drift, the Tickets table's columns drift for the window's width and its avatars for
`avatar-tone`; the card's command is a KO-1294 drift; two steps pass at 2 % for the buttons' widths, KO-1295);
FinAgentsAutoriser's dialog is a KO-910 drift: Awa's role gives five rights where the board lists four, so it is
taller (its head matches the board 22 px higher). FinAgents' and FinAgentsLea's connect buttons now open the page;
the list's is a KO-1295 drift. Purging old requests is KO-1296.

---

### KO-911 · See what the agents did and their rights, and keep merge, sign, freeze and secrets human-only

**Module** `agents`, `core/kit`, `apps/api` · **Size** M · **Status** In review · **Depends on** KO-909

**Screens**: `FinAgentsActions`, `FinAgentsDroits`.

**Why**: the agency can answer "which agent did this, for whom" at any time, and knows that some gestures stay human
whatever the role.

**To build**

- "Ce qu’ils ont fait": "Chaque action d’un agent, avec la personne pour qui il agit. Rien ne s’efface.", "Rechercher";
  the table "Quand", "Agent", "Ce qu’il a fait", "Où" ("Aujourd’hui 10 h 42", "Claude Code · Moussa", "Ouvre la pull
  request #42 sur TK-110", "Tickets"), read from the activity log (`core_activity` with actor kind `agent`, the token's
  product and person), the row opens where it happened; 10 rows a page, "1–10 sur 24". A person's entry in "Par
  personne" filters it.
- "Droits": "Un agent n’a pas de droits à lui : il prend ceux de sa personne. Changer le rôle de quelqu’un dans Équipe
  change aussi ce que peut son agent."; the matrix "Ce que l’agent peut faire" by role ("Propriétaire, Admin",
  "Développeur", "Designer": roles with the same answers share a column), rows "Lire le cadrage et les écrans validés",
  "Proposer dans le cadrage", "Prendre un ticket, changer son état", "Ouvrir une pull request, lancer les contrôles",
  "Retoucher un écran dans Maquettes", "Figer un livrable", "Fusionner une pull request", "Signer une version ou un PV",
  each derived from the space's roles and the permission behind it ("Oui", "Non", "Jamais" in red for human-only); the
  footer "Client et Suivi ne branchent pas d’agent. Fusionner et signer restent des gestes humains, sur GitHub et dans
  Koklo." The rows and the sheet's "Ce qu’il peut faire" come from one list (row, permission).
- The Kit: `humanOnly` on `defineOperation`; the invoker refuses an `agent` actor on every door (`kit.error.humanOnly`:
  "Seule une personne peut faire cela, dans Koklo ou sur GitHub. Aucun agent ne le fait."), the MCP door leaves these
  tools out, the parity test accepts only flagged operations missing from MCP. Flag `versions.approve`,
  `framing.freeze`, `framing.reopen`, `agents.createToken`, `agents.authorize`, the confirmations' approval and any
  operation returning a secret's value.
- The matrix follows the roles as they are: where the board differs ("Figer un livrable" drawn "Oui" for the Owner,
  "Retoucher un écran" drawn "Non" for the Developer), the screen says "Jamais" and the roles' truth, and the gap is a
  drift with its reason.

**Acceptance criteria**

- Given an Owner's agent calls `framing_freeze`, then it is refused with `kit.error.humanOnly`, and `tools/list` does
  not offer it.
- Given the registry, then every `humanOnly` operation is refused to an agent actor and allowed to its person (one test
  over all of them).
- Given 24 agent actions, then "Ce qu’ils ont fait" shows 10 a page, newest first, and "TK-110" finds the two about it.
- Given the Designer role without `tickets.manage`, then "Prendre un ticket, changer son état" reads "Non" in her
  column.

**States to cover**: no action yet, search without result, loading, error, dark, phone.

**Operations**: `agents.actions` (read, member), `agents.rights` (read, member); the `humanOnly` flag.

**Data**: none new (the activity log already records the actor kind and the token).

**Out of scope**: exporting the log (Activity log, sprint 11), per-agent rights narrower than the person's.

**Built** (in review): `humanOnly` is a field of `defineOperation` (`core/kit`, with `isHumanOnly` and
`refuseHumanOnly`): the invoker refuses a flagged operation to any `agent` actor on every door, before anything is read
or counted, with `kit.error.humanOnly` ("Seule une personne peut faire cela, dans Koklo ou sur GitHub. Aucun agent ne le
fait."); the MCP door leaves these tools out of `tools/list` (called anyway, they get that refusal), and the parity
check accepts a missing MCP tool only for a flagged operation and refuses one that is there. Flagged:
`versions.approve`, `framing.freeze`, `framing.reopen`, `agents.createToken`, `agents.authorize`, `agents.refuse`,
`agents.approveConfirmation`, `agents.denyConfirmation` (the person's answers to her agent, all already person-only).
No operation returns a secret's value today (the AI keys give their last four characters), so none is flagged for it;
merging has no operation. Koklo's own agent keeps ADR 0005's rule instead of this one: it acts in its person's
conversation and its tools keep these operations, an irreversible one (signing) waiting for her card;
`framing.freeze` asked of Koklo still runs at once (KO-1299). One test runs every
flagged operation of the installed registry as an Owner's agent on the three doors (refused) and as the Owner (past the
rule). `agents.actions` reads the activity log's agent lines joined to the token (product, name, person), unplugged
agents included, in the projects the caller reaches, 10 a page; `query` matches the words the reader sees (rendered in
her language), so it reads the latest 2000 lines and filters them (KO-1298); `personId` keeps one person's agents,
which `Par personne` does while the log is open and the sheet's `Tout voir` opens (`/actions/person/<id>`). A row opens
the app its module owns, in the open project (KO-1297). `agents.rights` derives the matrix from the roles
(`roleGives`): one list of rows with their permission (`AGENT_ROWS`, the sheet's `Ce qu’il peut faire` takes its first
five in the board's order), `never` for the human-only rows, and roles with the same answers share a column. The roles
as they are give the Owner, the Admin and the Developer the same answers (the Developer may retouch a screen in
Mockups, and no role's agent freezes), so the screen shows two columns where the board draws three: that part of
FinAgentsDroits is a KO-911 drift. Boards FinAgentsActions and FinAgentsDroits are compared in the `/dev/shell` demo
(the trail, the titles, the left part of the tables and the range shifted by the one-window rule; the search field and
the matrix's labels at 2 % for half a pixel).

---

### KO-912 · Let Marie follow the construction in "Avancement"

**Module** `tickets` (client app), `functional` · **Size** L · **Status** In review · **Depends on** KO-904

**Screens**: `FinMarieAvancement`, `FinMarieAvancementGroupe`, `FinMarieAvancementFonctionnalite`,
`FinMarieAvancementSombre`.

**Why**: Marie signed; she wants to know what is ready, when she will try it and when it goes live, in her words, not
in tickets.

**To build**

- The client app "Avancement" / "Votre site, pas à pas" (client desktop, appears once her version is broken down),
  sidebar "Vue d’ensemble", then "Ce que fera votre site" with each group and "3 sur 3" (ready out of total).
- "Vue d’ensemble": "Avancement", "Prochaine étape : vos essais, vers le 25 févr. · 17 fonctionnalités prêtes sur 28";
  the steps bar "Votre idée" ("le 2 févr."), "Préparation" ("le 6 févr."), "Votre validation" ("signée le 9 févr."),
  "Construction" ("jusqu’au 24 févr.", current), "Vos essais" ("vers le 25 févr."), "Mise en ligne" ("début mars"), done
  steps green with a check, the current one black, future ones grey; "Ce que fera votre site": "Groupe" (title and
  summary), "Prêtes" ("3 sur 3 prêtes" and its bar), "État" ("Prêt" green, "En construction"); "1–6 sur 6".
- A group: breadcrumb "Avancement › Réservation d’un créneau", "6 sur 12 prêtes · De la semaine affichée au rendez-vous
  confirmé.", "Rechercher"; "Fonctionnalité" (title and summary), "À vérifier" ("3 choses à vérifier"), "État" ("En
  construction", "Prête", "À venir"); 10 a page.
- A feature: "2 sur 12 dans Réservation d’un créneau · En construction" with previous and next, the title, its summary,
  "Ce qui doit marcher" / "Les critères d’acceptation : l’équipe les vérifie, et vous les essaierez avant la mise en
  ligne.", the numbered criteria, "Demander un changement" (the Functional spec's client change request, for a later
  version) and "Un mot pas clair ?" (Koklo explains, as in her other pages).
- `tickets.progress` (read, `tickets.clientRead`): steps with dates, groups and features with readiness, never a ticket,
  a person or an agent. Readiness per Decisions.

**Acceptance criteria**

- Given 17 features ready out of 28, then the overview reads "17 fonctionnalités prêtes sur 28" and "Paiement de
  l’acompte" reads "0 sur 4 prêtes", "En construction".
- Given every ticket carrying F-011 done, then F-011 reads "Prête" in its group.
- Given Marie, then `tickets.sprints` and `tickets.ticket` are refused; given a team member, then `tickets.progress`
  answers only through the client preview.
- Given "Demander un changement" on "Choisir un créneau", then the team receives the request as in the Functional spec.

**States to cover**: not broken down yet (the app hidden), everything ready ("Tout est prêt pour vos essais."),
loading, error, dark, phone.

**Operations**: `tickets.progress` (read, `tickets.clientRead`).

**Data**: none new.

**Out of scope**: her tests (Acceptance, sprint 10), going live (Delivery, sprint 11).

**Built** (in review): the tickets module gives a client view (`client` in its app, permission `tickets.clientRead`,
stage `construction`): before the construction stage her tile keeps the coming-up screen it had, and a version not
broken down yet reads that the construction has not started. The Kit's client view takes `dynamicSidebar`, so the
screen gives "Ce que fera votre site" with its groups. `tickets.progress` reads her followed version
(`ctx.spec.versions()`), its groups and features through the new `functional.signedSpec` (a signed version's spec,
never its review notes), the tickets carrying each feature and the sprints: a feature is ready when every ticket
carrying it is done, building when one started, else coming; the steps come from the idea, the version's submission
and signature, the last sprint's end, trials the day after and going live a week later, said as early, mid or late
month. It never returns a ticket, a person or an agent; team members are refused by `clientOnly`, since no client
preview exists in the code. "Demander un changement" calls `functional.requestChange`, which now accepts her signed
version and records the request for a later version. The client desktop lets a client run `clientRead` operations.
The four boards are compared in the `/dev/shell` demo (`?who=marie&stage=construction&open=tickets`); the table lines,
the range, the position line and the buttons row are KO-1300 drifts, the right part of the group's table a full-width
drift. Follow-up: KO-1300 (addresses of client views, Avancement hidden while a next version is framed, the drifts).

---

### KO-913 · Finish the sprint: dark mode, phone, board comparison, the tickets journey and the agents' guide

**Module** `tickets`, `agents`, `e2e`, docs · **Size** S · **Status** In review · **Depends on** KO-901 to KO-912

**Screens**: all the sprint's boards (`FinTickets*`, `FinAgents*`, `FinMarieAvancement*`).

**Why**: the sprint is done when its 25 boards match or report their gaps, and the whole path runs end to end.

**To build**

- Dark mode and phone audited on every screen of both apps and Marie's; the 25 boards compared (`pnpm e2e:screens`),
  each with its demo state, drifts declared with their reason (the "one window, one block" rule, the Droits matrix's
  roles, the Tickets "Agents" command).
- The tickets-and-agents journey, eighth of `test:journey`: Awa breaks the signed v0.1.0 down and creates the tickets;
  Moussa connects his agent (consent in the Agents window); the agent takes TK-110, reads its brief, reports steps,
  pushes a drifting screen (the check fails, "Demander la correction à l’agent"), pushes it fixed, its pull request's
  webhooks move TK-110 to "À relire" then, merged by a person, to "Terminé"; the agent is refused `framing_freeze`; Awa
  pauses it (its next call refused); Marie reads "Avancement" and sees the feature ready.
- Docs: the modules' READMEs (operations, screens), `docs/guides/agents-over-mcp.md` (connecting, the brief, taking a
  ticket, reporting, `koklo tickets report` and `koklo tickets screen push` in CI, the check run to require in branch
  protection, what an agent never does), the sprint's decisions as built here.
- The modules leave preview only if v0.4.0's other apps do not need them hidden; otherwise they stay previewed until
  v0.4.0 is complete (sprints 10 and 11), and this ticket says so.

**Acceptance criteria**

- Given `pnpm e2e:screens` on the 25 boards, then each is compared or reports its gap with a reason.
- Given `test:journey`, then the tickets-and-agents journey passes eighth, with the default rate limits.

**States to cover**: dark, phone, on every screen of the sprint.

**Operations**: none new.

**Data**: none new.

**Out of scope**: Acceptance (sprint 10), Delivery and the Activity log app (sprint 11).

**Built** (in review): the 25 boards are compared in `pnpm e2e:screens` (27 tests with the setup, all passing), and
every screen of both apps and Marie's is audited in dark (their `…Dark` twins) and at 390 px in
`e2e/a11y/dark.spec.ts`; `Droits` on a phone waits for KO-1313 (its window body scrolls with nothing focusable). The
Tickets "Agents" command and the connection code now wrap instead of scrolling. The CI flake of `FinAgents` and
`FinAgentsLea` (the dock at 1.22 % in CI, 0 % locally) came from the `/dev/shell` demo: the stand-in Agents app stayed
in the dock's catalog until the real one loaded, so the dock re-laid out and Chromium kept a stale subpixel raster of
its icons (reproduced with 8x CPU throttling); the stand-in is hidden while Agents opens and the demo states wait for
the settled dock. The journey, eighth of `test:journey` (`e2e/journey/tickets.spec.ts`), goes from Awa's breakdown of
the signed v0.1.0 to Marie's Avancement, within the default rate limits (Awa reads about 230 calls in her busiest
minute); it picks the first ticket of sprint 2 carrying a screen and features (TK-108 in the simulated spec, as TK-110
carries no feature there), runs the real `koklo mcp` device grant with Moussa's consent, the agent's MCP calls, signed
GitHub webhooks and two real `koklo tickets screen push` runs. Built along the way: the organization desktop lets a
module take the place of its coming-up app (the consent address with no project opened "Bientôt"); the CLI finds
Playwright in the repository; client spaces enable `tickets` (migration 0041 for the existing ones), and
`tickets.progress` reads the project's tickets across spaces, since Marie's spaces do not include the project's (she
was refused, then read nothing). The CI e2e job may take 40 minutes. `docs/guides/agents-over-mcp.md` is the agents'
guide. Both modules stay previewed until v0.4.0 is complete (sprints 10 and 11): the versions and design apps they
build on are still previewed, and Acceptance and Delivery will need them hidden together. Follow-ups: KO-1313 (Droits
on a phone), KO-1314 (an agent's held tickets of a later sprint in `tickets.mine`).
