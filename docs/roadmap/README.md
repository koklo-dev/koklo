# Roadmap

This folder is the development dashboard of Koklo: versions, sprints and tickets. It is the source of truth until
version 0.4.0; after that, Koklo's own tracking moves into Koklo itself (Tickets app).

- Repository layout and the Kit: [ADR 0004](../adr/0004-modules-and-kit.md).
- Parity between the screen, the MCP server and the agent: [ADR 0005](../adr/0005-one-operation-three-doors.md).
- Partitioning into organization, spaces and teams: [ADR 0006](../adr/0006-spaces-and-teams.md).
- Languages, formats and time zones: [ADR 0007](../adr/0007-languages-and-time-zones.md).
- Ticket format: [`ticket-template.md`](ticket-template.md).

## Principles

1. **App by app.** Each sprint ships an app usable end to end, not a technical layer.
2. **Every ticket is linked to its reference screens**, named after their mockup board (`FinIdee`,
   `FinTicketsSprint`…). UX matters as much as features: a screen that drifts from its board is not done.
   Exception: an interface rule decided after the boards wins over them, and the visual check reports the gap. Today
   that is "one window, one block" (22/12/2026, [ux-rules](../guides/ux-rules.md#one-window-one-block)): every
   window holds its sidebar and its contextual pane, its content takes its whole width, and its lights show their
   glyphs, whatever the board draws. Koklo always stays a floating panel.
3. **One operation, three doors.** Every action is a Kit operation, available on screen, over MCP and to the Koklo
   agent, with the person's permissions.
4. **No private links.** Mockups and working documents are never linked from the repository; tickets name the board,
   and the reference capture lives in [`docs/screens/`](../screens/README.md).
5. **English in the repository.** Code, comments, docs, commits and pull requests are in English. The product UI is
   multilingual; French is the language of the mockups, so quoted UI texts in tickets stay in French.

## Koklo versions

| Version | What you can do | Sprints | Status |
| --- | --- | --- | --- |
| v0.1.0 · Organize your ideas | An agency signs up, creates a project, writes the idea with Koklo, invites its team and its client | 0 to 3 | To do |
| v0.2.0 · Frame and get it signed | From the functional spec to a version signed by the client, parallel versions | 4 to 6 | To do |
| v0.3.0 · Define the interface and the technical base | Design system, screen list, validated mockups the coding agent receives as they are; data, architecture and stack defined before the first ticket | 7, 8 and 13 | To do |
| v0.4.0 · Build and deliver | Tickets linked to screens, agents, acceptance, delivery, activity log | 9 to 11 | To do |
| v0.5.0 · Open to contributors | Full settings, security and quality deliverables, app catalog, connectors | 12, 15 and 14 | To do |

Each version ships through release-please (tag `vX.Y.Z` on `main`), which triggers production (see
`.deploy/manifest.yaml`).

## Sprints

A sprint lasts about a week (sprint 0 takes three). Sprints are detailed one sprint ahead.

| Sprint | File | Reference screens | Status |
| --- | --- | --- | --- |
| 0 · Extensible foundation | [sprint-00-foundation.md](sprint-00-foundation.md) | `FinRegles`, `FinBarres`, `FinPleinEcran*`, `FinRecherche`, `FinNotifications`, `FinToast`, `FinMenuBureau`, `FinPagination`, `FinActionsRapides*`, `FinBureauPage2`, `FinIdeeAppAVenir` | In review |
| 1 · Getting into Koklo | [sprint-01-onboarding.md](sprint-01-onboarding.md) | `FinConnexion*`, `FinMiseEnRoute*`, `FinOrg*`, `FinProjet*`, `FinBureauCadrage` | Done |
| 2 · Idea and Koklo | [sprint-02-idea.md](sprint-02-idea.md) | `FinIdee*`, `FinKokloPleinEcran`, `FinKokloPetite*`, `FinKokloACote`, `FinKokloACoteSombre` | Done |
| 3 · Team and client | [sprint-03-team-and-client.md](sprint-03-team-and-client.md) | `FinEquipe*`, `FinInvitation*`, `FinArriveeLea`, `FinMarie*` (access), `FinMarieIdee*`, `FinMarieKokloPetite` | In progress |
| 4 · Framing and Functional | [sprint-04-framing-and-functional.md](sprint-04-framing-and-functional.md) | `FinCadrage*` | Done |
| 5 · Review and validation | [sprint-05-review-and-validation.md](sprint-05-review-and-validation.md) | `FinRelecture*`, `FinKokloACoteRelecture`, `FinVersionsPrete`, `FinVersionsSoumettre`, `FinVersionsChezMarie`, `FinMarieValider*`, `FinMarieGroupeListe`, `FinMarieFonctionnalite`, `FinMarieChangement`, `FinMarieReponse` | Done |
| 6 · Versions | [sprint-06-versions.md](sprint-06-versions.md) | `FinVersionsSignee`, `FinVersionsSuivante`, `FinPar*`, `FinChangements*`, `FinMarieToutValide`, `FinMarieSigner`, `FinMarieCeQuiChange*` | In review |
| 7 · Design | [sprint-07-design.md](sprint-07-design.md) | `FinDesign*`, `FinMarieEcrans` | In review |
| 8 · Mockups | [sprint-08-mockups.md](sprint-08-mockups.md) | `FinMaquettes*`, `FinMarieEcran`, `FinMarieEcranValide`, `FinMarieEcranSombre` | In review |
| 9 · Tickets and Agents | [sprint-09-tickets-and-agents.md](sprint-09-tickets-and-agents.md) | `FinTickets*`, `FinAgents*`, `FinMarieAvancement*` | In review |
| 10 · Acceptance | [sprint-10-acceptance.md](sprint-10-acceptance.md) | `FinRecette*`, `FinMarieEssai*`, `FinMariePV*`, `FinBureauRecette` | In review |
| 13 · Data, Architecture and Technical | [sprint-13-data-architecture-technical.md](sprint-13-data-architecture-technical.md) | `FinDonnees*`, `FinTechnique*`, `FinLivrablesSombre`, `FinMarieDonnees`, `FinMarieTechnique` | In review |
| 11 · Delivery and Journal | [sprint-11-delivery-and-journal.md](sprint-11-delivery-and-journal.md) | `FinLivraison*`, `FinMarieSite*`, `FinRetour*`, `FinBureauEnLigne`, `FinMarieEnLigne`, `FinMarieRetour*`, `FinJournal*` | In progress |
| 12 to 15 | [later-sprints.md](later-sprints.md) | See the file (order of work: 12, 15, 14) | Overview |

## Keeping this up to date

- A ticket goes through four states, noted in its header: **To do**, **In progress**, **In review** (pull request
  open), **Done** (merged and matching its screens).
- A pull request targets `develop` and is merged by rebase (linear history, see
  [`CONTRIBUTING.md`](../../CONTRIBUTING.md#branches-and-history)).
- A pull request names its ticket in its title (`feat(idea): publish the idea (KO-203)`) and updates the ticket's
  state in the same commit.
- A ticket that is too big (more than two days) is split into `KO-203a`, `KO-203b`.
- Something discovered along the way becomes a new ticket, never a silent addition to a ticket in progress.
- The "Status" columns above are updated at the end of each sprint.
