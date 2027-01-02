# Sprints 5 to 15 · overview

These sprints are broken down into tickets one sprint ahead, from their boards. This file sets their content and
their reference screens.

## v0.2.0 · Frame and get it signed

| Sprint                     | Content                                                                                                                                                                                                                                             | Modules                                         | Reference screens                                                                                                                        |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| 4 · Framing and Functional | Framing folder (free deliverables, "Suggéré ensuite", Freeze, "Pas pour cette version"), Functional spec in groups, features and criteria, list model, search, Planned for                                                                          | `framing`, `functional`                         | `FinCadrage*`                                                                                                                            |
| 5 · Review and validation  | Detailed in [sprint-05-review-and-validation.md](sprint-05-review-and-validation.md): Review app, Koklo beside it, submitting the version, Marie validates group by group, change requests and answers                                              | `review`, `versions`, `functional`              | `FinRelecture*`, `FinKokloACoteRelecture`, `FinVersionsPrete`, `FinVersionsSoumettre`, `FinVersionsChezMarie`, `FinMarie*` (validation)  |
| 6 · Versions               | Detailed in [sprint-06-versions.md](sprint-06-versions.md): list of versions, new version, Later, version selector on the desktop, planned evolutions, Marie signs, `spec-vX.Y.Z` tag, Changes tab, "Ce qui change" for Marie, the versions journey | `versions`, `functional`, `review`, `core/sync` | `FinVersionsSignee`, `FinVersionsSuivante`, `FinPar*`, `FinChangements*`, `FinMarieToutValide`, `FinMarieSigner`, `FinMarieCeQuiChange*` |

## v0.3.0 · Define the interface and the technical base

Everything the coding agent needs is defined in Koklo before the first ticket: screens, data, architecture and stack.

| Sprint                                | Content                                                                                                                                                                                                                                                                                                                                                         | Modules                             | Reference screens                                                                            |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------- | -------------------------------------------------------------------------------------------- |
| 7 · Design                            | Detailed in [sprint-07-design.md](sprint-07-design.md): design system proposed by Koklo, reviewed, validated by Marie, then editable by hand (inspector), supports, screen list proposed then validated, journeys, "Ce que l'agent de code reçoit" sheet                                                                                                        | `design`                            | `FinDesign*`, `FinMarieEcrans`                                                               |
| 8 · Mockups                           | Detailed in [sprint-08-mockups.md](sprint-08-mockups.md): screen-by-screen workshop (Agent, Retouch, Feedback), phone and desktop, local agent (`koklo design push` and `pull`), Koklo's check, validation by Marie                                                                                                                                             | `mockups`                           | `FinMaquettes*`, `FinMarieEcran*`                                                            |
| 13 · Data, Architecture and Technical | Detailed in [sprint-13-data-architecture-technical.md](sprint-13-data-architecture-technical.md): shared deliverable engine (sections, groups, table, sheet, YAML), then Data, Architecture and Technical, each proposed by Koklo, reviewed and validated with the same circuit as the Functional spec (Review, Marie, signature, Changes); summaries for Marie | `data`, `architecture`, `technical` | `FinDonnees*`, `FinTechnique*`, `FinLivrablesSombre`, `FinMarieTechnique`, `FinMarieDonnees` |

Sprint 13 runs right after sprint 8 and before the Tickets (decision of Jo, 30/12/2026): agents must not code without
the data model, the architecture and the stack defined in Koklo. It keeps its number so that existing references stay
true; the order of this file is the order of work.

## v0.4.0 · Build and deliver

| Sprint                   | Content                                                                                                                                                                                                                                                                                                         | Modules               | Reference screens                                                                |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- | -------------------------------------------------------------------------------- |
| 9 · Tickets and Agents   | Detailed in [sprint-09-tickets-and-agents.md](sprint-09-tickets-and-agents.md): breaking a signed version down, sprints, ticket linked to its screen and scenarios, session and pull request, drift from the mockup is blocking, comparison; Agents app (connect, authorize, permissions, pause, what they did) | `tickets`, `agents`   | `FinTickets*`, `FinMarieAvancement*`, `FinAgents*`                               |
| 10 · Acceptance          | Detailed in [sprint-10-acceptance.md](sprint-10-acceptance.md): campaign by groups, automated scenarios and Marie's tests, defects and change requests, acceptance report signed by Marie                                                                                                                       | `acceptance`          | `FinRecette*`, `FinMarieEssai*`, `FinMariePV*`                                   |
| 11 · Delivery and return | Deployment tracking through GitHub, going live, readable failure, history, wiring; Activity log; back to the desktop and next version; "Votre site" for Marie                                                                                                                                                   | `delivery`, `journal` | `FinLivraison*`, `FinMarieSite*`, `FinJournal*`, `FinRetour*`, `FinMarieRetour*` |

When v0.4.0 ships, Koklo's own tracking moves into Koklo: this folder is frozen and points to the Tickets app.

## v0.5.0 · Open to contributors

| Sprint                    | Content                                                                                                                                                                                                                                   | Modules               | Reference screens                                         |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- | --------------------------------------------------------- |
| 12 · Settings             | You (account, notifications, appearance, language and region: language, time zone, formats), Organization (general and brand, connections, MCP, security), System; wallpaper; Marie's view                                                | `settings`            | `FinReglages*`, `FinMarieReglages*`, `FinBureauFondImage` |
| 15 · Security and Quality | Security and Quality on the shared deliverable engine of sprint 13, with the same review and validation circuit; summaries for Marie                                                                                                      | `security`, `quality` | `FinSecurite*`, `FinQualite*`                             |
| 14 · Catalog and opening  | App catalog, `koklo-app.json` standard, `@koklo/app-sdk` and `npm create koklo-app`, isolated frame, `google-analytics` connector and Analytics app, `mcp-remote` connector, hardening of the hosted offer (RLS, per-organization limits) | `catalog`, connectors | `FinCatalogue*`, `FinAnalytics*`, `FinBureauAnalytics`    |

Order of work: 7, 8, 13, 9, 10, 11, 12, 15, 14. Security and Quality were part of sprint 13; they keep their former
place (after Settings, before the catalog opens Koklo to contributors) under the new number 15.

**Ticket numbers** stay tied to the sprint number (`KO-13nn` for sprint 13, `KO-15nn` for sprint 15), whatever the
order of work. The follow-ups below (`KO-1201` and up) keep their numbers; sprint 12's own tickets take the next free
numbers in the `KO-12nn` range.

## Follow-ups

Tickets found while building a sprint (board drifts, decisions to settle), scheduled with Settings or earlier when a
sprint touches the same screens.

### KO-1201 · Edit the organization in Settings, then offer Retour on the onboarding steps

**Module** `settings` · **Size** M · **Status** To do · **Depends on** KO-104

**Screens**: `FinReglages*` (Organization, General and brand), `FinMiseEnRouteIA` and the other onboarding boards
(their Retour button).

**Why**: the onboarding boards have a Retour button, but the organization exists from the organization step on and no
operation edits it, so the steps have none; a person who typed the wrong name has no way to fix it.

**To build**

- An operation that edits the organization's name, address and logo, on the three doors (permission
  `settings.manage`), and its Settings screen.
- Retour on the AI key step (and the language step) goes back to the organization step, which now edits.

**Acceptance criteria**

- Given a created organization, when the Owner edits its name in Settings, then every screen shows the new name.
- Given the AI key step, when the person presses Retour, then the organization step shows her values and saving them
  edits the organization.

**Out of scope**: deleting an organization.

---

### KO-1202 · Settle the boards' gendered sentences and attribute AI usage to projects

**Module** `core/shell`, `apps/web`, `agent` · **Size** S · **Status** To do · **Depends on** KO-105

**Screens**: `FinOrgPremierJour`, `FinOrg`, `FinOrgNotifications`, `FinConnexionRetour`.

**Why**: KO-105 writes the interface in a neutral voice, so a few board sentences and one figure differ on purpose
until the design catches up.

**To build**

- Decide, with Jo, how the interface speaks of a person whose gender it does not know, then update the boards or the
  catalogs to match: role label "Développeuse" (board) against "Développeur·euse" (catalog), "Vous êtes seule pour
  l'instant" against "Vous êtes la seule personne pour l'instant", "Marie est cliente du portail" against "Côté
  client : Marie.".
- Settle two sentences the boards promise before the feature exists: "Vous fixez un plafond dans Réglages" (a
  monthly ceiling the Owner sets in Settings; only the instance sets one today) and the first-steps hint
  "Développeurs, chefs de projet" (there is no project-manager role; the card says "Développement, design").
- Count the tokens Koklo uses per project and set a monthly allowance, so `agent.monthlyUsage` can fill
  `plannedTokens` ("sur 5 M prévus") and `leadingProject` ("Portail de réservation en tête"); until then the widget
  shows the key's provider and the figures without them.

**Acceptance criteria**

- Given the chosen wording, then the boards and the catalogs say the same thing and the drifts of these boards are
  removed from `docs/screens/index.json`.
- Given usage on two projects, when the Owner opens the organization's desktop, then "Koklo ce mois-ci" names the
  project that used most, with its share.

**Out of scope**: a per-project cap on usage.

---

### KO-1203 · Settle the new project window's repository name and no-client sentence

**Module** `apps/web`, `core/platform` · **Size** S · **Status** To do · **Depends on** KO-106

**Screens**: `FinProjetNouveau`, `FinProjetCreation`, `FinProjetPret`, `FinProjetSansClient`.

**Why**: KO-106 builds the new project window from its boards and keeps two board sentences out on purpose.

**To build**

- Decide how a repository is named from a project's name. The boards show `atelier-lumiere/portail-reservation` for
  "Portail de réservation"; the rule built in KO-106 keeps every word (`portail-de-reservation`), the same in the
  window, the API and the worker. Settle the rule (drop small words or not), then change it in all three at once, or
  change the boards.
- The board's no-client sentence names the client ("Marie peut écrire l'idée avec vous dès maintenant"); the page does
  not know her name, so it says "Un client peut écrire l'idée avec vous dès maintenant". Decide with the wording of
  KO-1202 and update the board or the catalog.

**Acceptance criteria**

- Given the chosen rule, then the window, `projects.create` and the worker name the repository the same way, and the
  drifts of these boards are removed from `docs/screens/index.json`.

---

### KO-1204 · Settle the branch a new repository follows

**Module** `apps/web`, `apps/api`, `apps/worker` · **Size** S · **Status** To do · **Depends on** KO-106

**Screens**: `FinProjetCreation`, `FinProjetPret`.

**Why**: the boards show the new repository on the branch `develop`; KO-106 creates it on `main`, the branch GitHub
gives a new repository and the one the API, the worker and the creation window agree on. Nothing in the tickets
decides between the two.

**To build**

- Decide the branch a repository created by Koklo follows (`main`, or `develop` with a `main` for releases), then
  change it in the API's target, the worker and the window at once, or change the boards.

**Acceptance criteria**

- Given the decision, then the creation steps show the same branch as the repository, and the branch drift of
  `FinProjetCreation` and `FinProjetPret` is removed from `docs/screens/index.json`.

---

### KO-1205 · Make Project info usable on a phone

**Module** `core/shell`, `apps/web` · **Size** S · **Status** To do · **Depends on** KO-106

**Why**: on a phone the Project info window does not fit: its left bar and its pages need a layout of their own. It is
a shell problem (how an app's window with a sidebar behaves on a narrow screen), not something the new project
ticket can settle page by page.

**Acceptance criteria**

- Given a phone, when Project info is opened, then its pages are reachable and readable, with the keyboard and a screen
  reader, in light and dark.

---

### KO-1206 · Make the breadcrumb's version badge a version switcher

**Module** `core/shell`, `versions` · **Size** S · **Status** Moved to KO-603 (sprint 6) · **Depends on** KO-107

**Screens**: `FinBureauCadrage`, `FinProjetPersonnes`, `FinProjetSansClient`, `FinProjetSombre`.

**Why**: KO-107 draws the badge as the boards do: the project's name, then the badge "v0.1.0 · en cadrage" with its
arrow inside it. The arrow opens the project menu and lists the organization's projects, the current one selected. A
project has one version until the Versions app exists, so the list of versions cannot be filled yet.

**To build**

- When a project has several versions (ADR 0003), the arrow of the badge also lists the project's open versions, the
  one in progress selected, and picking one moves the desktop and the Versions app to it. The client side still sees
  no version number and keeps the arrow beside the project's name, which lists the projects only.

**Acceptance criteria**

- Given a project with two open versions, then the badge's menu lists the projects and, under them, the two versions.

---

### KO-1207 · Fill the project desktop from the modules

**Module** `core/shell`, each module's `widgets` · **Size** M · **Status** To do · **Depends on** KO-107, sprints 2 to 6

**Screens**: `FinBureauCadrage`.

**Why**: the project desktop (KO-107) is the shell: the journey apps, the line under each tile where the module gives
one and the apps of the project's stage. The lines that say "Après la validation" only appear in the demo (`/dev/shell`)
until the modules declare `availableWhen`: a real project's tiles show no line for a stage not reached. What the board
puts in its widgets and in the lines of the apps that have started ("Publiée", "3 figés sur 6", "3 à relire", "5
personnes", "v0.1.0 en cadrage") is each module's own content, which exists only when the module does.

**To build**

- Each module declares `availableWhen` (so that "Après la validation" and its kin show on the real desktop), and
  brings its widget and its `appStatus` line with its ticket (Idea, Framing, Review, Versions, Team); the
  tokens widget comes with KO-1202. The desktop's widgets then match the board, and the `widgets` and `app grid`
  regions of `FinBureauCadrage` become compared.

**Acceptance criteria**

- Given the modules built, then `FinBureauCadrage` compares its widgets and its app grid with no pending region.

---

### KO-1208 · Settle the dark colours of the project tiles

**Module** `core/shell` · **Size** S · **Status** To do · **Depends on** KO-105

**Screens**: `FinOrgSombre`.

**Why**: the board draws the project monograms in dark mode with the light mode's colours; the violet one reaches 2.5:1
on the dark tile, under the 3:1 that large text needs, so the shell lightens it. One of the two has to change.

**Acceptance criteria**

- Given the choice, then the board or the shell is changed and the drift of `FinOrgSombre` is removed from
  `docs/screens/index.json`.

---

### KO-1209 · Settle the company and the job on the client invitation

**Module** `apps/web`, `apps/api` · **Size** S · **Status** To do · **Depends on** KO-304

**Screens**: `FinProjetInviterClient`, `FinProjetPersonnes`, `FinProjetSombre`.

**Why**: KO-304 needs the client's company (it becomes her Client space), which the board of the invitation window does
not draw, and the boards' client row reads "gérante du Salon Lumière" (her job, then her company), which the invitation
does not record. The form adds a Company field and the row shows the company only.

**To build**

- Decide: draw the Company field on the board, or ask for it another way; and whether the invitation also records
  her job, shown as on the boards ("gérante du Salon Lumière"), or the boards show the company alone.
- The board's Client role text ("Écrit l'idée, commente et valide…") promises a right the Client role does not have: the
  Client space's `client` role holds `*.read`, `*.comment` and `*.validate`, not `idea.write`. Either the role gets the
  right on the idea (a decision for the idea module) or the board's text changes; the window keeps the board's words
  until then.
- The role lives on the Client space, not on the project: a Viewer of company X is a Viewer on every project shared
  with X, and the people already in X's space see each project shared with it from the day she accepts. Decide whether
  the window should say so ("Elle ne voit que ce projet" is the board's promise and holds for the first project only).

**Acceptance criteria**

- Given the decision, then the invitation window and the client row match their boards and the drifts of
  `FinProjetInviterClient`, `FinProjetPersonnes` and `FinProjetSombre` are removed from `docs/screens/index.json`.

---

### KO-1210 · Settle the Functional boards' drifts

**Module** `functional`, `core/ui`, `core/shell` · **Size** S · **Status** To do · **Depends on** KO-403, KO-408

**Screens**: `FinCadrageFonctionnalite`, `FinCadrageRechercheVide`, `FinCadrageEssentiel`, `FinCadrageSombre`, `FinCadrageProposer`.

**Why**: KO-408 compares every Functional board and leaves a few parts as drifts that no earlier ticket fixes.

**To build**

- "Prévu pour" on a feature: the board draws its own menu button, the screen a native select. Build the button or
  change the board.
- The line "Prévu pour", and the history, source and screens under it, sit lower than on the board because the criteria
  end with a row to add one (KO-403). Draw that row on the board.
- A search with no result: the Kit's `SearchNoResults` draws a bordered box without the board's icon, and the board's
  second sentence speaks of the project's idea, which the screen does not read.
- Koklo's panel head: the board draws a round avatar and no line under the head, the shell a square tile and a line.
- "Proposer avec Koklo": the instructions field and the footer differ from the board ("facultatif" weight, field border
  tone, the place of Annuler). Match the board or change it.

**Acceptance criteria**

- Given each choice, then the board or the screen is changed, and the drifts with `KO-1210` in
  `docs/screens/index.json` are removed or left to their other ticket only.

---

### KO-1211 · Settle the Review and validation boards' drifts

**Module** `review`, `versions`, `functional` · **Size** S · **Status** To do · **Depends on** KO-509

**Screens**: `FinRelectureGroupe`, `FinVersionsPrete`, `FinVersionsSoumettre`, `FinVersionsChezMarie`,
`FinVersionsSombre`.

**Why**: KO-509 compares every board of sprint 5 and leaves a few parts as drifts that need a decision or a redrawn
board rather than code.

**To build**

- "Accepter les 7" (`FinRelectureGroupe`): the button lies 44 px left of the board's because the shared search field is
  320 px wide since KO-406; same box, but its label's glyphs fall at another fraction of a pixel (2.04 % with the
  shift, above the 2 % ceiling). Redraw the board with the field's width.
- "Prête pour Marie" (`FinVersionsPrete`): the board lists "À quoi il ressemble" (screens) and "Comment l’agence le
  construit" (summaries); the screen lists only the parts with content (KO-506), so the card is shorter and the
  "Contenu de v0.1.0" table below starts higher. Decide: keep the rule and redraw the board with the Functional spec
  alone, or show the parts to come.
- "Contenu de v0.1.0" (`FinVersionsPrete`, `FinVersionsChezMarie`, `FinVersionsSombre`): the board gives counts for
  Data and Technical and leaves out Architecture set aside; the screen has counts for the Functional spec only (the
  other modules come later) and lists Architecture as "Écarté". Decide whether a deliverable set aside stays in the
  table.
- The word for Marie (`FinVersionsSoumettre`): the board's prefilled text says "votre portail", the screen "votre
  projet" (Koklo does not know what kind of site a project is). Change the board, or add the kind of site to the project.
- "Ce qui se passe ensuite" (`FinVersionsSoumettre`) and the lead of "Chez Marie" (`FinVersionsChezMarie`,
  `FinVersionsSombre`): the board says "elle"; the screen names the client (no pronoun is known), so lines break
  elsewhere. Change the board, or decide how a client's pronoun is known.
- Her change requests in "Chez Marie": the board shows the team's summary, "Awa l’a mis dans v0.2.0" and "Voir v0.2.0",
  and a line for the screens; the screen quotes her words and who answered, until the Changes tab (sprint 6) and the
  Design module (sprints 7 and 8). Redraw the board for sprint 5, or close the drift with those sprints.

**Acceptance criteria**

- Given each choice, then the board or the screen is changed, and the drifts with `KO-1211` in
  `docs/screens/index.json` are removed or left to their other ticket only.

---

### KO-1212 · Merge a lower change into the planned changes above it

**Module** `core/sync`, `functional` · **Size** M · **Status** To do · **Depends on** KO-604

**Why**: KO-604 writes a feature's planned change for a later version as the whole feature (ADR 0003). When the
feature then changes in its own version (a fix before signature), the planned change above keeps its old copy of the
untouched fields, so the fix is lost in the later version. ADR 0003 says Koklo merges field by field and reports a
conflict when the same field changed on both sides.

**To build**

- A write of the base (or of a lower planned change) merges into each higher planned change field by field
  (`merge3`, as sync, ADR 0001), from `base_entity_version`; a field changed on both sides becomes a conflict to settle
  on the sheet, and `base_entity_version` moves on.
- A pushed planned change that conflicts with Koklo's (KO-604 keeps Koklo's value and writes it back) is shown as a
  `sync_conflicts` row like a feature's, to choose from.

**Acceptance criteria**

- Given F-020 planned to change in v0.2.0 (C2), when C1 changes in v0.1.0, then v0.2.0 resolves to the new C1 and its
  own C2.
- Given the same criterion changed in both, then a conflict is shown on the sheet and nothing is lost.
- Given a pushed planned change that conflicts, then a sync conflict is listed with both values.

---

### KO-1213 · Show a version's planned go-live in "Toutes les versions"

**Module** `versions`, `delivery` · **Size** S · **Status** To do · **Depends on** KO-601, the Delivery module (sprint 11)

**Screens**: `FinParToutes`.

**Why**: the board's "Mise en ligne" column says "prévue le 4 mars" for v0.1.0. A version has no planned go-live date
until the Delivery module plans one (sprint 11), so KO-601 says "à prévoir" for every version.

**To build**

- `versions.list` gives each version's planned go-live (and the date it went live), read from the Delivery module
  through a Kit contract; the table says "prévue le 4 mars", "en ligne depuis le 12 mars", or "à prévoir".

**Acceptance criteria**

- Given v0.1.0 planned to go live on 4 March, then its row says "prévue le 4 mars", and the drift with `KO-1213` in
  `docs/screens/index.json` is removed.

---

### KO-1214 · Settle the versioned Functional boards' drifts

**Module** `functional` · **Size** S · **Status** To do · **Depends on** KO-604

**Screens**: `FinParFicheModif`, `FinParFicheV2`, `FinParGroupe`, `FinParFonctionnelToutes`, `FinParFonctionnelV2`.

**Why**: KO-604 compares these boards and leaves parts that need a redrawn board or a decision.

**To build**

- `FinParGroupe`, `FinParFonctionnelToutes`, `FinParFonctionnelV2`: the board sets "Prévu pour" and the table a pixel
  higher or lower than `FinCadrageGroupe` and `FinCadrageEssentiel` set the same parts, which the screen follows; some
  rows' text also falls on half pixels. Redraw on whole pixels, aligned with the FinCadrage boards.
- `FinParFicheV2`: the criteria end with the row that adds one (KO-403), so the lines below sit 48 px lower; "Prévu
  pour" is a native select (as KO-1210 notes) and its sentence names the version where the board says "cette version";
  "Vient de" says "Gardée pour plus tard dans l’idée, le 2 févr.", which Koklo does not record.
- Screens and test scenarios: `FinParFicheModif` says "Validés par Marie, dans Maquettes" and "3 scénarios, dans
  Qualité", `FinParFicheV2` "À dessiner avec le Design" and "À écrire avec la Qualité"; the sheet says "Arrivent avec…"
  until the Design and Quality modules. Settle one sentence, or close with those modules.
- `FinParGroupe`: the search field's placeholder falls half a pixel off.

**Acceptance criteria**

- Given each choice, then the board or the screen is changed, and the drifts with `KO-1214` in
  `docs/screens/index.json` are removed.

---

### KO-1215 · Settle the signature boards' drifts

**Module** `versions`, `functional` · **Size** S · **Status** To do · **Depends on** KO-605

**Screens**: `FinVersionsSignee`, `FinMarieToutValide`, `FinMarieSigner`, `FinParMarieSombre`.

**Why**: KO-605 and KO-609 compare these boards and leave parts that follow a sprint 6 decision or wait for another
module.

**To build**

- `FinVersionsSignee`: the board, drawn after signing, says "en construction" (badge, state, sidebar) and draws
  "Générer les tickets"; until the Tickets app (sprint 9) the screen says "validée" and has no button (sprint 6
  decisions). Redraw the board for the "validée" state, or close with sprint 9. Sprint 9 takes this part: KO-901
  shows "Générer les tickets" and KO-902 puts the version "en construction" once its tickets are created. The tag line
  says "repère en attente" until KO-606 sets the tag. The content table lists the deliverables as the Versions page
  does (KO-506): only the Functional spec has counts this sprint.
- `FinMarieToutValide`, `FinMarieSigner`: the board says "les écrans aussi", "À quoi il ressemble" and "et ses écrans";
  the screens are validated with the Design module (sprint 8). The dialog's next-version line wraps and the dialog sits
  lower than the board's: redraw on the shared dialog's size.
- `FinParMarieSombre` (Marie's group after she signed, KO-609): the board's badge says "v0.1.0 · en construction"; her
  badge names no version once the project is built (KO-506), and a signed version stays "validée" until tickets are
  generated (sprint 9). In the group, each feature's summary sits about 3 px lower and "N choses à vérifier" 16 px
  further right than the board draws them (as in `FinMarieGroupeListe`), and the planned feature under "Prévu plus
  tard" is cut by the window's edge, so its title cannot be read. Redraw the board in the "validée" state with the
  rows' spacing of the shared list, or align the list on the board.

**Acceptance criteria**

- Given each choice, then the board or the screen is changed, and the drifts with `KO-1215` in
  `docs/screens/index.json` are removed.

### KO-1216 · Settle the Changes boards' drifts

**Module** `versions` · **Size** S · **Status** To do · **Depends on** KO-607

**Screens**: `FinChangements`, `FinChangementsF020`, `FinChangementsSombre`.

**Why**: KO-607 compares these boards with the Functional spec alone (sprint 6 decision) and leaves the parts that wait
for the other deliverables' modules.

**To build**

- `FinChangements`: the board lists design, data and QA rows under the Functional ones and its summary counts 8 changes
  in 4 deliverables. Each module gives its part of the diff through the `versionChanges` participation when it is built
  (Design sprint 8, Data and QA later); the rows and the summary then follow by themselves.
- `FinChangementsF020`, `FinChangementsSombre`: the "what the change touches too" block (a screen, a scenario, a
  ticket) is left out until those modules exist. Add it with the first module that links an element to a feature.
- The boards list the rows in their own order; the screen sorts them by deliverable, then by group. Confirm the order or
  redraw.

**Acceptance criteria**

- Given each choice, then the board or the screen is changed, and the drifts with `KO-1216` in
  `docs/screens/index.json` are removed.

### KO-1217 · Settle the "Ce qui change" boards' drifts

**Module** `functional`, `apps/web` · **Size** S · **Status** To do · **Depends on** KO-608

**Screens**: `FinMarieCeQuiChange`, `FinMarieCeQuiChangeBureau`, `FinMarieCeQuiChangeSombre`.

**Why**: KO-608 compares these boards and leaves the parts where the boards disagree with the ticket or wait for
another module.

**To build**

- The boards draw the badge "v0.2.0 · en préparation" and "Préparation" as the current step beside changes that wait
  for Marie. Changes wait for her only once v0.2.0 is submitted: the screen then says "v0.2.0 · à valider par vous" and
  "Votre validation"; "en préparation" shows before the hand-over. Redraw the boards in one state or the other.
- `FinMarieCeQuiChange`: the sidebar lists Rappels as "validé" while its change waits, and leaves out the new Fidélité
  group. A changed feature needs her validation again (ADR 0003), so the screen says "à valider" and lists the group.
  The new group's card says "Voir l’écran": until the Design module (sprint 8) it opens the feature, "Voir dans
  Fidélité".
- `FinMarieCeQuiChangeBureau`: the lead lists the changes in short words ("la fidélité, le prénom dans le SMS et le
  montant de l’acompte") that no feature holds; the screen names the version. "Votre site" and its figures, and the
  lines under Avancement, Vos essais and Votre site, come with Delivery (sprint 11) and the Tickets and Acceptance
  modules.

**Acceptance criteria**

- Given each choice, then the board or the screen is changed, and the drifts with `KO-1217` in
  `docs/screens/index.json` are removed.

---

### KO-1218 · Say a module's refusal in its own words in every window

**Module** `apps/web`, `core/kit` · **Size** S · **Status** To do · **Depends on** KO-405

**Why**: a window turns a refused operation into words with the desktop's `proposalErrorText`, which translates with the
Kit's and the web app's catalogs only. A refusal keyed in another module's catalog then reads "Action dans framing"
(`kit.message.missing`): the versions journey (KO-609) met it when the Functional window's "Figer pour v0.2.0" was
refused with `framing.error.nothingToFreeze`.

**To build**

- The desktop translates a failed call's message with every loaded module's catalog (the workspace's and the preview
  modules').

**Acceptance criteria**

- Given `framing.freeze` refused from the Functional window, then the window says the framing's sentence, not "Action
  dans framing".

---

### KO-1219 · Move a version from the ideas to framing on screen

**Module** `versions` · **Size** S · **Status** To do · **Depends on** KO-602, a board

**Why**: "Nouvelle version" opens a version at the ideas stage ("à cadrer"), and only `versions.update` with `state:
framing` moves it on (KO-602: no board draws it, so Koklo, MCP and a local agent can, the screen cannot). Until then
the version's page has no "Changements depuis" tab (KO-607). The versions journey (KO-609) moves v0.2.0 through the
operation's door.

**To build**

- Decide when a version leaves the ideas: by hand from its page (a board to draw), or by itself when the first element
  is framed or the version becomes the current one once the version below is signed.

**Acceptance criteria**

- Given v0.2.0 opened from "Nouvelle version" and v0.1.0 signed, then the team reaches v0.2.0's Changes tab without
  Koklo or MCP, and `e2e/journey/versions.spec.ts` no longer calls `versions.update` itself.

---

### KO-1220 · Show the client's Design change requests in the Review

**Module** `review`, `design`, `core/kit` · **Size** S · **Status** To do · **Depends on** KO-501, KO-703

**Why**: when Marie asks for a change on "La charte" (KO-703), the team reads it on the Charte page and in the bell,
not in the Review: the Review's contracts count Koklo's proposals, and no contract gathers a client's change requests.
The sprint's decision said "a change request comes back to the team in the Design app and in Review".

**To build**

- A Kit contract for the client's open requests on a deliverable, served by the Design (and, later, the other
  deliverables), and the Review's row for them, opening the Charte page.

**Acceptance criteria**

- Given Marie asked for a change on the charte, then the Review lists it under Design until the team sends the charte
  again.

---

### KO-1221 · Add a screen for a later version once the list is validated

**Module** `design` · **Size** S · **Status** To do · **Depends on** KO-707, KO-708

**Why**: `design.addScreen` is refused once the list of screens is validated (`design.error.listValidated`), so a
screen found later (or one for v0.2.0, board FinDesignV2's S-15) is written only by a seed or a planned evolution. The
list is per version (ADR 0003): adding a screen for a version that is not frozen or signed should stay possible.

**To build**

- "Ajouter un écran" on the Écrans page and in a journey, for the version picked in "Prévu pour", numbered after the
  last screen; it starts "À dessiner" and does not reopen the validated list.

**Acceptance criteria**

- Given the list validated for v0.1.0, when Awa adds "Vos points de fidélité" for v0.2.0, then it is S-15, planned for
  v0.2.0, and v0.1.0's screens do not change.

---

### KO-1222 · Count the screens that use a colour or a component

**Module** `design` · **Size** S · **Status** To do · **Depends on** KO-705, sprint 8 (Mockups)

**Why**: the inspector of "Modifier la charte" says "Utilisée dans N écrans" and that the validated screens that
change go back to Marie at saving (board FinDesignModifier: "Utilisée dans 14 écrans"). Until the screens are drawn,
the count reads the components the screens' sheets name, and nothing lists the screens that change.

**To build**

- Count the screens whose mockup (sprint 8) or sheet uses the colour or the component; at saving, list the validated
  screens that change and send them back to the client with the charte.

**Acceptance criteria**

- Given Prune used by 14 validated screens, then the inspector says "Utilisée dans 14 écrans", and saving lists them
  and puts them back "Chez Marie".

---

### KO-1223 · Read a screen's "Données affichées" from the Data spec

**Module** `design`, `data` · **Size** S · **Status** Done (built with KO-1311: `design.brief` reads the names
through `data.fieldsFor`, `data.from: "data"` with each field typed and the names Data does not hold in `missing`) ·
**Depends on** KO-709, sprint 13 (Data)

**Why**: a screen's sheet lists the data it shows from the screen's own list (`from: "screen"`, KO-709); the board
says they come from the Data spec ("Créneau.début, Employée.prénom"), which sprint 13 builds.

**To build**

- `design.brief` reads the fields from the Data spec when it exists (`from: "data"`), with their entity and type, and
  flags a field the Data spec does not hold.

**Acceptance criteria**

- Given the Data spec holds `Créneau.début`, then S-04's sheet and `koklo design pull S-04` give it from the Data
  spec, typed.

---

### KO-1224 · Let the client validate the list of screens

**Module** `design`, `review` · **Size** S · **Status** To do · **Depends on** KO-707, KO-710

**Why**: step 3 of board FinDesignListe is "Validée par Marie · puis les écrans un par un"; `design.validateScreenList`
is the team's validation (the list moves to `accepted`), and nothing lets Marie validate the list itself: her
"Les écrans" (KO-710) reads it only. The list's `validated` state is reached by a seed.

**To build**

- In her "Les écrans", "Valider la liste" and "Demander un changement", as for the charte (KO-703); the list moves to
  `validated`, step 3 checked.

**Acceptance criteria**

- Given the list validated by the team, when Marie validates it, then FinDesignListe's step 3 says "Validée par Marie
  le …" and the overview's step 2 does too.

---

### KO-1225 · Compare a screen's texts and components between versions

**Module** `design`, `versions` · **Size** S · **Status** To do · **Depends on** KO-708, KO-709

**Why**: `design.diff` (the Design's part of the Changes tab, KO-708) compares a screen's features, purpose, journey,
states, data, notes and title, not its exact texts nor the components it uses (KO-709 added them to the screen), so a
screen whose only change is a text or a component is not listed as modified.

**To build**

- `design.diff` compares `texts` and `components` too, and the Changes tab says what changed in them.

**Acceptance criteria**

- Given S-04's "Continuer" changed to "Réserver" for v0.2.0, then v0.2.0's Changes tab lists S-04 as modified, with
  the text before and after.

---

### KO-1226 · Redraw the Design and Mockups boards in the charte's own fonts

**Module** `docs/screens` · **Size** S · **Status** To do · **Depends on** KO-704, KO-705, KO-802

**Why**: the Design boards (FinDesignProposition, FinDesignPropositionAcceptee, FinDesignCharte, FinDesignModifier*)
draw the charte's Fraunces in Georgia and its Inter in Instrument Sans: the mockups never name the free fonts (KO-711
checked that serving them to the board export changes no capture). The pages draw the real fonts, as the coding agent
receives them, so the Typographie and Composants regions are drifts. The Mockups boards (FinMaquettes,
FinMaquettesOrdinateur, KO-802) do the same with S-05's mockup, which the frame draws in Fraunces and Inter.

**To build**

- The mockups draw the samples in the charte's fonts; the boards are exported again and the drifts with `KO-1226` in
  `docs/screens/index.json` become compared regions.
- FinDesignFiche's phone is redrawn from the Mockups module's own S-04 sample
  (`modules/mockups/src/demo/fin-mockups.ts`, the page FinMarieEcran and FinMaquettesAvis draw): the board draws it with taller rows and larger type (KO-810).

**Acceptance criteria**

- Given the boards exported again, then FinDesignCharte's Typographie and Composants are compared within the tolerance.
- Given the boards exported again, then FinMaquettes' phone frame and FinMaquettesOrdinateur's browser frame are
  compared within the tolerance.

---

### KO-1227 · Keep the design system and the supports per version

**Module** `design`, `core/platform` · **Size** M · **Status** To do · **Depends on** KO-604, KO-711

**Why**: screens follow versions (ADR 0003, KO-708), the design system and the supports do not: a frozen Design refuses
any edit of them (`design.error.frozen`, KO-711), and once the version is signed and the next one opened, an edit
changes what the signed version shows too. The board's rule "edits go to the next version" holds for the screens only.
The Design also offers no "Rouvrir" once frozen (`framing.reopen` on Koklo and MCP only).

**To build**

- `design.system` and `design.supports` become plannable (evolutions for a later version, snapshot at signing), and
  an edit on a frozen version writes the next version's evolution, as `design.updateScreen` does; a "Rouvrir" for the
  frozen Design if a board draws it.

**Acceptance criteria**

- Given the Design frozen for v0.1.0 and v0.2.0 opened, when Léa changes Prune, then v0.1.0's charte keeps #4A2545 and
  v0.2.0's has the new value, listed in its Changes tab.

---

### KO-1228 · Open the Mockups app from Koklo and from the dock

**Module** `mockups`, `core/shell` · **Size** S · **Status** To do · **Depends on** KO-801

**Why**: KO-801 opens Maquettes from the Design sheet's "Ouvrir dans Maquettes", from a link to the app, from search
⌘K and from the dock once minimized. It has no desktop tile (`desktop.page: "hidden"`), because the boards' dock keeps
the project's journey and draws none; and Koklo cannot yet open an app on a screen by name ("ouvre S-06 dans
Maquettes"), which KO-801's ticket asks for.

**To build**

- A way for Koklo's answers to open an app at a path (Maquettes on `/screen/S-06`), on its three doors.
- Where the Mockups app sits on the desktop once a board draws it (a tile, the Framing folder, the dock).

**Acceptance criteria**

- Given Awa asks Koklo to draw S-06, then Koklo's answer opens Maquettes on S-06.

---

### KO-1229 · Say the project's site address once, for every mockup

**Module** `mockups`, `design` · **Size** S · **Status** To do · **Depends on** KO-802

**Why**: the desktop's browser frame writes the page's address ("reserver.salon-lumiere.fr"). No spec file holds the
project's site address, so KO-802 stores it with each mockup (`address` in `design/mockups/S-nn.yaml`, given by
whoever pushes it) and the bar shows none when a revision does not say it.

**To build**

- The project's site address in the Design (its supports, or the project's info), which the brief gives the agent;
  a mockup's `address` then only adds the page's path, and the frame falls back to the project's address.

**Acceptance criteria**

- Given the project's address "reserver.salon-lumiere.fr" and a mockup without one, then the browser frame shows it.

---

### KO-1230 · Serve every face of the charte's fonts to the mockup frame

**Module** `core/ui`, `mockups` · **Size** S · **Status** To do · **Depends on** KO-802

**Why**: the mockup frame loads nothing (KO-802): the window hands it the charte's fonts as `data:` URLs, and only
their latin and latin-ext upright faces, to keep the frame's document light. An italic is synthesized by the browser,
and a page in another script falls back to the system's fonts.

**To build**

- The italic faces when the document uses `font-style: italic`, and the subsets of the scripts its texts hold, read
  from its text; a cache shared by the frames of one window.

**Acceptance criteria**

- Given a mockup with an italic Fraunces title, then the frame draws Fraunces' italic, not a slanted upright.

---

### KO-1231 · Mark a criterion by its own number, and a state by its kind, for Koklo's check

**Module** `design`, `functional`, `mockups` · **Size** S · **Status** To do · **Depends on** KO-803

**Why**: Koklo's check (KO-803) reads `data-criterion="F-007.2"` as the second criterion of F-007, by position,
because `design.brief` gives a feature's criteria count and not their numbers (C1, C2…): deleting a criterion shifts
the ones after it, and a mockup marked before then names the wrong one. And a state to code is a free label: the check
tells a message the screen shows ("Le message « téléphone mal écrit » n'est pas dessiné") from another state only by
the way the label is written (`Message « … »` or in guillemets).

**To build**

- `design.brief` gives each feature's criteria with their numbers and texts; the check accepts
  `data-criterion="F-007.C2"` (and keeps reading positions for the mockups already drawn); the format guide says so.
- The sheet's states with a kind (`message`, `empty`, `loading`, `error`, `other`) and a name, the old labels read as
  `other`; the check and the card word each kind.

**Acceptance criteria**

- Given F-007 whose C2 was deleted and a mockup marking `F-007.C3`, then the check counts C3 as drawn.
- Given a state of kind `empty` not drawn, then the line says "L’état vide « … » n’est pas dessiné".

---

### KO-1232 · Print the measured layout in the push, and keep it with the revision

**Module** `mockups`, `apps/cli` · **Size** M · **Status** To do · **Depends on** KO-804

**Why**: whether a text is cut or overlaps another is measured by the browser that renders the mockup (KO-803): the
canvas adds that line to the card, but the push (`koklo design push`) only prints the stored, static lines, and the
measure is not kept with the revision, so the coding agent and Marie's validation never see it.

**To build**

- The first window that measures a revision writes its layout line back (`mockups.reportLayout`, team only, the
  revision's number as its base: a later revision is never overwritten), shown greyed until then.
- The CLI renders the documents headless (when a browser is available) and prints the measured line with the others.

**Acceptance criteria**

- Given a revision measured once on the canvas, then `mockups.check` returns its layout line and its faults.

---

### KO-1233 · Show the partial drawing while the agent draws

**Module** `mockups`, `apps/cli` · **Size** M · **Status** To do · **Depends on** KO-804

**Why**: board FinMaquettesEnCours shows S-05 half drawn in the phone frame while the agent works. KO-804's agent sends
nothing before its push, so the canvas shows the revision already pushed, else a skeleton of the page.

**To build**

- A draft document per support on the drawing session (`mockups.reportDrawing` takes an optional html, sanitized, not
  a revision, not checked), dropped when the session ends.
- The canvas shows the draft with a "brouillon" mark while the session runs; `koklo design push --draft` sends it.
- Koklo (KO-805) streams its answer and reports each support's draft as it comes.

**Acceptance criteria**

- Given the agent reports a step with the phone's draft, then the canvas shows it without reloading, and no revision is
  saved.

---

### KO-1234 · Launch a drawing on a teammate's local agent

**Module** `mockups`, `agents` · **Size** M · **Status** To do · **Depends on** KO-804, KO-909

The Agents app's list shared with the team is built by KO-909 (sprint 9, `agents.list`); this ticket keeps the Mockups
part: the select and `mockups.startDrawing` on a teammate's agent.

**Why**: KO-804's select lists the person's own agent tokens (`agents.listTokens` gives no one else's), so Awa cannot
launch the drawing on "Claude Code · poste de Léa", as KO-804's first criterion says.

**To build**

- The Agents app's list of the project's agents, shared by their owner with the team (name, owner, last seen), and a
  read the Mockups app's select can use.
- `mockups.startDrawing` accepts a shared token of a teammate; the session says who launched it and whose machine draws.

**Acceptance criteria**

- Given Léa shares her token "Claude Code · poste de Léa", when Awa launches the drawing of S-05, then the session waits
  for that token and says "Sur le poste de Léa".

---

### KO-1235 · Read the Data deliverable's fields in the brief

**Module** `design`, `mockups` · **Size** S · **Status** Done (built with KO-1311: the Agent tab says "les champs du
livrable Données" with the fields typed under it; the board's demo keeps its drift until KO-1312's seeds) · **Depends
on** the Data deliverable

**Why**: board FinMaquettesADessiner says "les champs du livrable Données" under "Les données". The Data deliverable does
not exist yet, so the Agent tab says "les champs de la fiche de l’écran" and the brief gives the sheet's fields.

**To build**

- `design.brief` gives the Data deliverable's fields the screen shows; the Agent tab names them as the board does.

**Acceptance criteria**

- Given a screen whose sheet points to the Data deliverable, then the Agent tab says "les champs du livrable Données" and
  the brief lists those fields.

---

### KO-1236 · Run a nested operation's writes in the caller's transaction

**Module** `core/platform` (kit) · **Size** M · **Status** To do · **Depends on** KO-804

**Why**: `ctx.call` runs the nested operation in its own transaction. A write that calls another module's write after
taking the project's spec lock waits forever (KO-804's push did: `design.markScreenDrawn` after the spec writes), so
the save now marks the screen first and is no longer atomic: a save that fails afterwards leaves the screen "À relire"
without a new revision.

**To build**

- `ctx.call` of a write from a write runs in the caller's transaction (its writes, its events and its log entry
  committed or rolled back with the caller's).
- The mockup's save marks the screen drawn after its spec writes again, in one transaction.

**Acceptance criteria**

- Given a push whose spec write fails after the screen was marked drawn, then the screen keeps its previous state.

---

### KO-1237 · Give the server's translator the modules' catalogs

**Module** `core/platform` (kit) · **Size** S · **Status** To do · **Depends on** KO-805

**Why**: on the server, `ctx.t` holds only the Kit's catalog, so a module's key reads as "Action in mockups". KO-805
builds Koklo's drawing steps with the module's own catalog (`bindMessages`) in the person's language; every module
writing a text for people on the server would have to do the same.

**To build**

- The platform's translator merges each enabled module's catalogs, as the web does; `mockups.draw` uses `ctx.t`.

**Acceptance criteria**

- Given a module's key translated with `ctx.t` in French, then the French text of the module's catalog is returned.

---

### KO-1238 · Say there is no AI key before "Dessiner avec Koklo" is pressed

**Module** `core/shell`, `mockups` · **Size** S · **Status** To do · **Depends on** KO-805

**Why**: a module's window does not know whether the organization has an AI key, so "Dessiner avec Koklo" says why
only after the press (and a drawing session opens and fails at once). Board FinMaquettesADessiner expects the button to
say it beforehand.

**To build**

- The window's host tells a module whether Koklo can answer (key configured, budget left), as the desktop knows it.
- The Agent tab shows the reason and "Ajouter une clé dans les Réglages" under the button before any press.

**Acceptance criteria**

- Given no AI key, when Awa opens S-06, then the Agent tab says Koklo needs a key and links to the Settings, and no
  session is opened.

---

### KO-1239 · Play and retouch a mockup taller than its support's screen

**Module** `mockups` · **Size** S · **Status** To do · **Depends on** KO-806, KO-807

**Why**: "Jouer" (KO-806) lays the window's hit areas over the sandboxed frame from the hidden measuring copy, which
is laid out at the support's screen size. While the journey plays, the window's layer catches every press and the page
cannot scroll (the frame would scroll away from its hit areas and tells the window nothing), so a link below the fold
of a long page cannot be played. The Retouche tab (KO-807) lays the same kind of layer to select an element, so an
element below the fold cannot be selected either.

**To build**

- While playing or retouching, the page scrolls in a container of the window: the frame is laid out at the page's
  whole height as the copy measures it, and the hit areas scroll with it; `100vh` layouts keep the screen's height.

**Acceptance criteria**

- Given S-14 taller than the phone's screen with a `data-goto` link at its foot, when Awa plays it and scrolls, then
  the link opens its screen.
- Given the same page in the Retouche tab, when Awa scrolls and touches the link, then it is selected.

---

### KO-1240 · Keep the Design's state operations for the Mockups module to call

**Module** `core/kit`, `design`, `mockups` · **Size** S · **Status** To do · **Depends on** KO-806, KO-1236

**Why**: `design.markScreenDrawn` (KO-802) and `design.markScreenSent` (KO-806) set a screen's state for the Mockups
module, which calls them with `ctx.call` after its own checks. They are served on the three doors like every
operation, so a local agent could call `design.markScreenSent` directly: the screen would be "Chez Marie" without the
check of its supports, without Marie being told, and without the person's confirmation that
`mockups.sendToClient` (irreversible) asks for.

**To build**

- An operation can be declared internal (reachable only through `ctx.call` from another operation), kept out of the
  doors and of the parity test's list; the Design's two state operations become internal.

**Acceptance criteria**

- Given an agent token, when it calls `design.markScreenSent` over MCP, then the tool does not exist; sending S-05
  through `mockups.sendToClient` still works and asks the person to confirm.

---

### KO-1241 · Redraw board FinMaquettesRetouche with the agent picker and the manual save

**Module** `mockups`, boards · **Size** S · **Status** To do · **Depends on** KO-807

**Why**: the ticket asks for "the agent chosen (local token or Koklo)" and a manual edit that saves a new revision, but
board FinMaquettesRetouche draws neither a picker of the agent nor a button that saves the fields. KO-807 adds a compact
"Agent" select under the note (the person's local agents and Koklo, the one that drew the current revision first) and
an "Enregistrer la retouche" button that appears under the fields once one changed; both are declared as drift.

**To build**

- Redraw the board with the agent picker (or decide where it goes: in the button as a split, or in the Agent tab) and
  the state where a field changed with its save button; compare the regions again.

**Acceptance criteria**

- Given the redrawn board, when the screen comparison runs, then the Retouche tab's regions are all compared.

---

### KO-1242 · Give a local agent its retouch through `koklo design pull`

**Module** `apps/cli`, `mockups` · **Size** S · **Status** To do · **Depends on** KO-807

**Why**: a retouch asked of a local agent (KO-807, `mockups.askRetouch`) is a drawing session whose `retouch` holds the
person's request, the element selected and the revision to start from; an agent reads it over MCP
(`mockups_drawings`), but `koklo design pull S-05` writes only the brief, the instructions and the current documents.

**To build**

- `koklo design pull S-05` writes `retouch.md` beside `brief.md` when a retouch waits for the token (the request, the
  element's `data-k`, the revision), and `koklo design push` says when the pushed revision is not the next one after it.

**Acceptance criteria**

- Given a retouch of S-05 sent to Léa's agent, when it runs `koklo design pull S-05`, then `retouch.md` holds the request
  and the element `cta`.

---

### KO-1243 · Match the support words' text rendering on the FinMarieEcran boards

**Module** `design`, `e2e` · **Size** XS · **Status** To do · **Depends on** KO-808

**Why**: on `FinMarieEcran`, `FinMarieEcranValide` and `FinMarieEcranSombre`, the words "Sur téléphone" and "Sur
ordinateur" stand where the board has them, at its size, extent and colour, but the board draws their strokes a shade
heavier (about 10 % more ink at 14 px); the region stays `pending` since the tolerance is never raised.

**To build**

- Find where the rendering differs (the board's font face or weight for 14 px muted text, or its antialiasing) and draw
  the words the same way, or redraw the three boards with Koklo's own rendering; compare the region again.

**Acceptance criteria**

- Given the three boards, when the screen comparison runs, then the region "Sur téléphone and Sur ordinateur" is
  compared and passes at the board's tolerance.

---

### KO-1244 · Let the Design's client view depend on the Mockups module without naming its operations

**Module** `core/kit`, `design`, `mockups` · **Size** S · **Status** To do · **Depends on** KO-808

**Why**: Marie's screen page lives in the Design's client view ("Les écrans", KO-710) but reads and answers through
`mockups.clientScreen`, `mockups.validate` and `mockups.requestChange` (KO-808). The Design cannot import the Mockups
module (Mockups requires the Design), so the page calls those operations by id: nothing checks the ids at build time,
and a server without the Mockups module gives Marie the generic failure instead of "Cet écran n’est pas encore prêt."

**To build**

- A Kit contract for an optional provider (for example a client page slot the Mockups module fills, or an optional
  dependency whose operation ids are typed), so the Design's client view knows at build time what it calls.

**Acceptance criteria**

- Given a typo in one of those operation ids, when the modules build, then the build fails.
- Given a server without the Mockups module, then Marie's screens list still opens and says the screen is not ready.

---

### KO-1245 · Redraw board FinMaquettesAvis with the resolve action and the thread states

**Module** `mockups`, boards · **Size** S · **Status** To do · **Depends on** KO-809

**Why**: the ticket asks that the team can resolve a thread, but board FinMaquettesAvis draws one open thread and no
action to resolve it. KO-809 adds a quiet "Résoudre" at the end of the thread's name line ("Rouvrir" and "Résolu par
Léa" once resolved), declared as drift, and orders the threads open, resolved, the change requests (KO-808), then
"Sur une version précédente"; none of these states has a board.

**To build**

- Redraw the board with the resolve action (or decide where it goes), and draw the states several pins, a resolved
  thread and a word left on an earlier version; compare the regions again.

**Acceptance criteria**

- Given the redrawn board, when the screen comparison runs, then the Avis tab's regions are all compared.

---

### KO-1246 · Let the client answer in a thread, and let a point follow a new revision

**Module** `mockups`, `design` · **Size** S · **Status** To do · **Depends on** KO-809

**Why**: in KO-809 only the team answers a thread (`mockups.reply`, `design.write`): Marie reads the answers under her
word and pins a new word to say more. A word pinned on a point of the page (no element there) stays on its revision,
since nothing tells where that point went in the next one.

**To build**

- Decide with Jo whether Marie answers in her own thread (a client reply kept in her space, the team told in their
  bell), and whether a point follows a new revision when the page keeps its size (or moves with the nearest element).

**Acceptance criteria**

- Given Léa answered Marie's word, when Marie answers under it, then the team reads her answer in the same thread.
- Given a word on a point and a new revision of the same height, then the thread shows on the current revision.

---

### KO-1247 · Mark what changed in a screen's before and after

**Module** `versions`, `design`, `mockups` · **Size** S · **Status** To do · **Depends on** KO-810

**Why**: board FinChangementsS11 rings the changed bubble in green on the after side, says under the title which
feature change the screen follows ("suit F-020"), draws a shortened phone so both captions show without scrolling, and
captions the after side with the screen's state ("à valider par Marie"). KO-810 shows both mockups side by side in the
shared renderer at their support's full height, captioned with the versions' states, and names no feature.

**To build**

- `mockups.compare` gives the `data-k` keys whose element differs between the two documents (text, or the element
  added); the page rings them on the after side, in the frame's own layer (no script in the frame).
- The Design's diff gives the feature changes of `to` that the screen serves (`follows: ["F-020"]`), shown in the line
  under the title; the after caption says the screen's state in `to`.
- Decide with Jo whether the before/after crops the phone to its first screenful (the board's 250 × 330) or keeps the
  full page with a scroll.

**Acceptance criteria**

- Given S-11's SMS rewritten in v0.2.0, then the after side rings the bubble and the line says "suit F-020".
- Given the page at 1440 × 900, then both captions show without scrolling.

---

### KO-1248 · Keep a screen's later mockups when its versions change

**Module** `mockups`, `design`, `versions` · **Size** S · **Status** To do · **Depends on** KO-810

**Why**: KO-810 keeps a mockup drawn for a later version in that version's folder (`design/mockups/v0.2.0/S-14.yaml`
and its documents), read for that version and the ones after it. Nothing moves it when the version is renumbered or
deleted, and nothing folds it into the screen's own mockup once the version is signed, as the spec's evolutions are.

**To build**

- Renumbering a version moves its mockup folder; deleting one drops its mockups with the screens' evolutions, in the
  same operation (the Versions module asks the Mockups module through an operation, not an import).
- At the signature of a version, decide with Jo whether its mockups stay in their folder (read as today) or replace the
  screens' own, with the history kept.

**Acceptance criteria**

- Given S-14 drawn for v0.2.0, when v0.2.0 becomes v0.3.0, then S-14's mockup reads at v0.3.0 and no longer at v0.2.0.
- Given v0.2.0 deleted, then `design/mockups/v0.2.0/` is gone and S-14 reads its own mockup.

---

### KO-1249 · Draw and validate a screen for a later version from every door

**Module** `mockups`, `design`, `apps/cli` · **Size** M · **Status** To do · **Depends on** KO-810

**Why**: in KO-810 the team's operations take a `versionId` (push, retouch, ask for a retouch, Koklo's drawing, the
check, the send to the client), and a retouch on a locked version goes to the next open one. The client's side
(`mockups.clientScreen`, `mockups.validate`, `mockups.requestChange`, the Avis words), `koklo design push` and
`pull`, and the local drawing sessions still read the screen's own mockup only.

**To build**

- Marie's screen page reads and validates the screen at the version she was sent (`versionId` on the client
  operations, the Design's client view following it).
- `koklo design push --version 0.2.0` and `pull --version 0.2.0`; a drawing session remembers its version.

**Acceptance criteria**

- Given S-06 sent to Marie for v0.2.0, when she validates it, then S-06's change for v0.2.0 is validated and its
  v0.1.0 state unchanged.
- Given `koklo design push S-06 --version 0.2.0`, then the mockup is stored for v0.2.0.

---

### KO-1250 · Say where the list of screens stands once the team validated it

**Module** `design` · **Size** S · **Status** To do · **Depends on** KO-711, KO-811

**Why**: the mockups journey of KO-811 freezes a Design whose list of screens the team validated ("Valider la liste",
KO-707: the list stays `accepted`, as the Framing's freeze allows). The overview's step "Liste des écrans" then still
reads "14 écrans, relue, à envoyer à Marie", even on the frozen Design: nothing asks to send the list to Marie.

**To build**

- The step says who validated the list and when ("validée par l'équipe le 6 févr."), and never asks to send a list the
  team validated; the overview reads that date from the list.

**Acceptance criteria**

- Given a list validated by the team and the Design frozen, then the step says the list is validated, without
  "à envoyer à Marie".

---

### KO-1251 · Tell a feature missing from the Functional spec from criteria that cannot be read

**Module** `design`, `mockups` · **Size** S · **Status** To do · **Depends on** KO-803, KO-811

**Why**: Koklo's check says "Les critères de F-016 n'ont pas pu être lus" both when the Functional module is off and when
the screen names a feature the spec does not hold (the design journey's S-06, proposed by the simulated AI with F-016
and F-011 while no spec exists). KO-811 fixed the case where the feature exists in another version; the two others
still read the same.

**To build**

- `design.brief` tells, for each feature, whether the Functional spec was read and does not hold it; the check and the
  card say "F-016 n'est pas dans la spec fonctionnelle" then, and keep "n'ont pas pu être lus" for a spec that cannot
  be read.

**Acceptance criteria**

- Given S-06 serving F-016 and a Functional spec without F-016, then the check names F-016 as missing from the spec.
- Given the Functional module off, then the line still says the criteria could not be read.

---

The projects' Architecture deliverable has no board in the final mockups: its board is drawn before sprint 13, which
builds it on the shared deliverable engine.

### KO-1252 · Draw the Architecture boards

**Module** `architecture` · **Size** S · **Status** To do · **Depends on** KO-1310

**Screens**: none yet: `FinArchitecture*` to draw (schema, components by layer, a decision, a flow, Marie's summary).

**Why**: the Architecture deliverable was set aside in the demo, so no board draws it; sprint 13 builds it on the
shared engine and checks it by hand.

**To build**

- Draw the boards in the mockups from the built screens, export them into `docs/screens/` and compare them.

**Acceptance criteria**

- Given the boards exported, then every Architecture page is compared or carries a dated drift.

---

### KO-1253 · Import a module's files when it is turned on, without waiting for a push

**Module** `core/sync` · **Size** S · **Status** To do · **Depends on** KO-1301

**Screens**: none.

**Why**: found while building KO-1301. The sync reads git only when the branch's head moved. A module turned on
(`design`, `data`…) while its files are already in the repository does not see them until the next push, and its
first commit may write over a file it never read.

**To build**

- Remember which modules were on at the last import (in `project_sync`); when the set grows, read the head again for
  the new modules' kinds only.

**Acceptance criteria**

- Given `data/tables/creneaux.yaml` in the repository and `data` turned on, then the next sync imports `creneaux`
  without a push.

---

### KO-1254 · Read the other legacy French files of Technical and Architecture

**Module** `core/spec-format` · **Size** S · **Status** To do · **Depends on** KO-1310

**Screens**: none.

**Why**: KO-1301 reads the legacy tables (`TableV2Schema`) and operations (`OperationSchema`) into the new kinds. The
legacy stack choices (`tech/stack/<slug>.yaml`, `StackSchema`), requirements (`nfr/NFR-nnn.yaml`, `NfrSchema`) and
components (`architecture/components/<slug>.yaml`) sit at the same paths and are left alone, as a file that does not
parse; the environments (`tech/environments.yaml`) and the decisions (`ADR-nnn-<slug>.md`) are at other paths.

**To build**

- A `legacy` reader per kind (`defineItemFormat`), as for the tables; the single `tech/environments.yaml` split into one
  file per environment, and `ADR-nnn-<slug>.md` moved to `ADR-nnn.md` (`relocate`, as `S-01.json`).

**Acceptance criteria**

- Given a legacy `tech/stack/base-de-donnees.yaml`, then it is read and rewritten in English at the next commit.

---

### KO-1255 · Count every deliverable's elements in the versions list

**Module** `apps/api`, `modules/versions` · **Size** S · **Status** To do · **Depends on** KO-1302

**Screens**: `FinVersionsListe`.

**Why**: found while building KO-1302. `versions.list` (what each version holds, what waits for "Plus tard") counts the
Functional spec's features only (`FEATURE_KINDS`); the tables, choices and components planned for a version are
listed by `versions.elements` but not counted there.

**To build**

- Count the plannable kinds of the modules that take part in the framing (`framing.items`) with the features, and say
  them by deliverable.

**Acceptance criteria**

- Given 6 tables planned for v0.1.0, then the versions list counts them with the features of v0.1.0.

---

### KO-1256 · Plan a change to an engine deliverable's item for a later version

**Module** `core/shell`, `data` · **Size** S · **Status** To do · **Depends on** KO-1306

**Screens**: none new (the item's page, the before/after page).

**Why**: found while building KO-1302. A feature can be changed for a later version without touching it (ADR 0003,
evolutions). KO-1306 built the Kit part (`<module>.updateItem` with `forVersion`, `<module>.item` with `at`, the diff
reading the evolutions), so a frozen table changes for v0.2.0 on the MCP and agent doors; the screens do not offer it.

**To build**

- The deliverable's window reads `?at=` (the Versions' elements open a changed table there) and shows the item as that
  version holds it; the Data editor saves with `forVersion` when the item's version is frozen or signed and the desktop
  follows a later one.

**Acceptance criteria**

- Given a table of signed v0.1.0 changed for v0.2.0, then v0.1.0 keeps it as signed and the diff says "Modifiée".

---

### KO-1257 · Show an engine deliverable's items planned for another version

**Module** `core/shell`, `core/kit` · **Size** S · **Status** To do · **Depends on** KO-1303

**Screens**: `FinCadrageGroupe` (the "Prévu pour" choice), `FinDonneesGroupe`.

**Why**: found while building KO-1303. The deliverable's window reads the version the desktop follows, as its counts
do, so a table planned for "Plus tard" (or for another version) is listed nowhere in it; the interface rules ask for a
Version column and a "Prévu pour" filter wherever items are versioned, as the Functional spec has them.

**To build**

- In `DeliverableWindow`, the "Prévu pour" choice (this version, later, all) above a group's items, and a Version column
  in the lists; `<module>.items` taking `later` (items planned for no version).

**Acceptance criteria**

- Given a table planned for later, then "Prévu pour · Plus tard" lists it in its group, with no version.

---

### KO-1258 · Check the deliverable's window with axe in the shell's tests

**Module** `core/shell` · **Size** S · **Status** To do · **Depends on** KO-1303

**Screens**: none.

**Why**: found while building KO-1303. `@koklo/shell` has no `axe-core` in its development dependencies, so the
window's tests check its roles and names by hand; its pieces are checked by axe in `@koklo/ui` and on `/dev/ui`, the
window as a whole only by the boards' comparison (KO-1312).

**To build**

- `axe-core` in the shell's development dependencies and an axe test of `DeliverableWindow` on each of its pages, light
  and dark.

**Acceptance criteria**

- Given the window on a group, an item and its YAML, then axe finds no violation.

---

### KO-1259 · Keep the order a person gave a deliverable's items

**Module** `core/kit`, `core/spec-format` · **Size** S · **Status** To do · **Depends on** KO-1304

**Screens**: `FinDonnees`, `FinDonneesGroupe`.

**Why**: found while building KO-1304. The engine lists and the diagram draws a group's items in key order
(`creneaux` before `rendez_vous`, `employees` before `prestations`), where the boards keep the order the team wrote
them; the spec stores no order for items.

**To build**

- An item's position in its group (in `<root>/groups.yaml`, or a `position` in the item), kept by `createItem` and
  `moveItem`, read by `items`, the diagram and the Review.

**Acceptance criteria**

- Given the salon's tables written in the boards' order, then Réservations lists `rendez_vous` then `creneaux`.

---

### KO-1260 · Say a deliverable's message keys in the Review and the Versions diff

**Module** `modules/review`, `modules/versions` · **Size** S · **Status** Done (built with KO-1306: the engine's
`reviewProposal` and `diff` say the module's keys in the reader's language) · **Depends on** KO-1304, KO-1306

**Screens**: `FinRelecture*`, `FinVersionsChangements`.

**Why**: found while building KO-1304. A Data table's sheet carries its types and yes/no as the module's message keys
(`data.type.timestamp`, `data.value.yes`), which the deliverable's window translates; the Review's proposal page and the
Versions diff show a sheet's cells as they come.

**To build**

- Translate a cell or a sheet value that is a key of the deliverable's module with the module's catalog, as
  `shownValue` of `@koklo/shell` does.

**Acceptance criteria**

- Given a table proposed by Koklo, then its Review page says `date et heure`, not `data.type.timestamp`.

---

### KO-1261 · Edit the Data app's domains and sample sets on screen

**Module** `modules/data` · **Size** S · **Status** To do · **Depends on** KO-1304

**Screens**: to design (no board).

**Why**: found while building KO-1304. Tables are edited by hand; the domains (`data.createGroup`, `updateGroup`,
`deleteGroup`) and the sample sets (`data.createItem` in `samples`) are only on the MCP and Koklo's doors. Removing a
table that other tables cite is not refused and says nothing: they are refused at their next save.

**To build**

- Add, rename, describe and remove a domain from the Tables pages; add and edit a sample set; before removing a table,
  name the tables that cite it.

**Acceptance criteria**

- Given `clientes` cited by `rendez_vous`, when a person removes it, then the confirmation names `rendez_vous`.

---

### KO-1262 · Write Koklo's proposal of a deliverable item by item on a queue

**Module** `core/kit`, `apps/worker` · **Size** M · **Status** To do · **Depends on** KO-1305

**Screens**: `FinDonnees` (the sidebar's button).

**Why**: found while building KO-1305. `<module>.propose` asks Koklo in `prepare` and writes every item in one
transaction, so the button's `Koklo propose… n / N` goes from 0 to N at once, and a run whose process dies stays
`writing` until it is read as stopped after 10 minutes.

**To build**

- Run the proposal on the worker's queue (as `functional.propose`), writing and counting item by item, with `Arrêter`;
  mark a run whose job is gone as failed at once.

**Acceptance criteria**

- Given Koklo proposing 6 tables, then the button says `3 / 6` once 3 are written.

---

### KO-1263 · Keep a deliverable's Koklo button on a narrow window

**Module** `core/shell` · **Size** S · **Status** To do · **Depends on** KO-1305

**Screens**: to design (no board for a narrow deliverable window).

**Why**: found while building KO-1305. The one Koklo button sits at the top of the window's sidebar; below 620 px the
shell hides the sidebar's entries, and the button with them: only the empty app's welcome offers the proposal there.

**To build**

- Show the button next to the section picker when the sidebar is hidden.

**Acceptance criteria**

- Given a narrow window on Data with 6 proposals, then `Relire 6 propositions` shows.

---

### KO-1264 · Compare a table's fields as a table in the Versions' before/after

**Module** `modules/versions`, `core/kit` · **Size** S · **Status** To do · **Depends on** KO-1306

**Screens**: `FinChangements*` (a Data variant to draw).

**Why**: found while building KO-1306. An engine item's before/after lists its lines as text, a field's cells joined
(`note_interne · texte · Non`); for a table of 9 fields, a table with the columns Champ, Type, Obligatoire, Note and the
changed rows marked would read faster. No board draws a Data before/after yet.

**To build**

- `<module>.diff` gives the item's table (columns and rows, each marked) beside its lines; the before/after page draws
  it as a table when present.

**Acceptance criteria**

- Given `rendez_vous` with `note_interne` added, then the before/after shows the fields in a table, the new row in bold.

---

### KO-1265 · Gather the agency's deliverables under one header in the client's "Votre projet"

**Module** `core/kit`, `core/shell` · **Size** S · **Status** Done (built with KO-1312: a sidebar section names its
header's message key, `group`; the shell gathers the sections whose headers read the same at the first one's place, in
the deliverables' order, under one header) · **Depends on** KO-1307

**Screens**: `FinMarieDonnees`, `FinMarieTechnique`.

**Why**: found while building KO-1307. Each module joins her "Votre projet" with its own `clientGroup`, and each draws
its header: once Technical (KO-1308), Security and Quality join, "Comment l’agence le construit" would show once per
module, where the boards show one header with `Vos données`, `La technique`, `La sécurité`, `Les essais` under it.

**To build**

- Groups that name the same header share it (the host draws the header once, the modules' entries under it in the
  deliverables' order).

**Acceptance criteria**

- Given Data and Technical handed to Marie, then her sidebar shows "Comment l’agence le construit" once, with both entries.

---

### KO-1266 · Write the client's summary whatever door freezes the deliverable

**Module** `core/kit`, `modules/framing` · **Size** S · **Status** To do · **Depends on** KO-1307

**Screens**: none.

**Why**: found while building KO-1307. Koklo writes the summary right after a freeze made from the deliverable's window
(the window calls `<module>.writeSummary`); a freeze made over MCP or by Koklo's door leaves the summary as it was, so
Marie may read nothing (no summary) or an older one.

**To build**

- Once `framing.freeze` froze an engine deliverable, a job asks Koklo for its summary (unless the team wrote it), with
  the AI wired for jobs, and the window shows it as writing.

**Acceptance criteria**

- Given Data frozen over MCP and no summary, then a summary written by Koklo appears and Marie reads it.

---

### KO-1267 · Keep the summary the client read with the version she signed

**Module** `core/kit`, `core/sync` · **Size** S · **Status** To do · **Depends on** KO-1307

**Screens**: none.

**Why**: found while building KO-1307. `<root>/summary.yaml` is one file per deliverable, not planned by version: once
she signed v0.1.0, a summary rewritten for v0.2.0 replaces what she read for v0.1.0.

**To build**

- The signature keeps the summary in the version's snapshot, and `<module>.clientSummary` reads a signed version's
  summary from it.

**Acceptance criteria**

- Given v0.1.0 signed and the summary rewritten for v0.2.0, then her v0.1.0 page shows the summary she read.

---

### KO-1268 · Record an organization's usual stack for Koklo's technical proposal

**Module** `core/platform`, `modules/technical` · **Size** S · **Status** To do · **Depends on** KO-1308

**Screens**: to draw (Settings › Organization).

**Why**: found while building KO-1308. `technical.propose` reads "the organization's defaults", but an organization
records only its language and time zone: Koklo cannot know that the agency always hosts on its own VPS with Dokploy or
pays with Stripe, so each project's proposal starts from scratch.

**To build**

- The organization's usual choices by role (hosting, payment, e-mail, SMS…), kept in its settings, with a read
  operation on the three doors.
- `technical.propose` reads them as data, and Koklo keeps them unless the project says otherwise.

**Acceptance criteria**

- Given the agency's usual hosting "VPS + Dokploy", then Koklo proposes it with "Le choix habituel de l’agence".

---

### KO-1269 · Refuse a secret value in a file pushed to the spec repository

**Module** `core/sync` · **Size** S · **Status** To do · **Depends on** KO-1308

**Screens**: none.

**Why**: found while building KO-1308. Every write through Koklo (screen, MCP, Koklo's door) now refuses a secret
value anywhere in the spec (`kit.error.secretValue`, `core/spec-format`'s detector), but a file pushed to the
repository by hand (`tech/environments/prod.yaml` holding a live key) is still imported as it is.

**To build**

- The import reads each incoming element through the detector: an element holding a secret is left out and the
  import's report says which file and which field, never the value.

**Acceptance criteria**

- Given a push of `tech/environments/prod.yaml` with a live Stripe key in its notes, then the environment is not
  imported and the report names the file and `notes`.

---

### KO-1270 · Write the technique by hand in its window

**Module** `modules/technical` · **Size** S · **Status** To do · **Depends on** KO-1308

**Screens**: to draw (the Data app's table editor is the model).

**Why**: found while building KO-1308. The Technical app shows the stack, the requirements and the environments, and
Koklo proposes them, but a person adds or changes a choice, a requirement or an environment only over MCP, by Koklo's
door or through the Review's sheet: the window offers no `Nouveau` or `Modifier`, where the Data app has its table
editor.

**To build**

- A form per item kind (a choice with its status and options, a requirement with its target, an environment with its
  secret names, an operation with its call and its fields picked among Data's, KO-1309), opened by the window's
  `onCreate` and `onEdit` as the Data app does.

**Acceptance criteria**

- Given the SMS `À trancher`, when Awa picks Brevo in its form, then the Stack shows Brevo and the options are gone.

---

### KO-1271 · Type enum and limited text fields exactly in an operation's contract

**Module** `modules/data`, `modules/technical` · **Size** S · **Status** To do · **Depends on** KO-1309

**Screens**: none (the operation's `Contrat généré`).

**Why**: found while building KO-1309. `contractOf` types an enum with its values (`z.enum([…])`) and a text with its
length (`z.string().max(n)`), but `data.fieldsFor` gives neither, so `technical.contract` types both `z.string()`.

**To build**

- `data.fieldsFor` gives a field's enum `values` and text `max`; `technical.contract` passes them to `contractOf`.

**Acceptance criteria**

- Given `rendez_vous.statut` an enum of `confirme`, `annule`, then `rdv.get`'s contract types it
  `z.enum(["confirme", "annule"])`.

---

### KO-1272 · Check that the features calling an operation exist

**Module** `modules/technical` · **Size** S · **Status** To do · **Depends on** KO-1309

**Screens**: none (the operation's sheet and its checks).

**Why**: found while building KO-1309. An operation is "called by nobody" when its sheet names no feature; one naming
a feature since removed from the Functional spec, or called only by a screen of the Design, is not told apart.

**To build**

- `technical.contract` reads the Functional spec's features (`functional.list`) and warns of a feature that does not
  exist; a screen's `Données affichées` may count as a caller.

**Acceptance criteria**

- Given `rdv.cancel` calling `F-099`, which the Functional spec does not hold, then the sheet warns and names `F-099`.

---

### KO-1273 · Flag an architecture component or decision whose stack choice changed

**Module** `modules/architecture`, `modules/technical` · **Size** S · **Status** To do · **Depends on** KO-1310

**Screens**: none (the component's and the decision's checks).

**Why**: found while building KO-1310. Koklo writes a component's technology and one decision per settled choice from
the stack, but the spec keeps no link between them: when the team settles the SMS on Twilio in the Technical app, the
component `sms` and the decision on Brevo say nothing.

**To build**

- A component and a decision may name the stack's role they follow (`tech/stack/<id>.yaml`); `architecture.schema`
  reads `technical.items` and flags a technology that is no longer the role's choice, and a settled role that no
  decision names.

**Acceptance criteria**

- Given the decision on Brevo, when the SMS is settled on Twilio, then the decision's page warns and names the role.

---

### KO-1274 · Link a flow to the features it serves and a component to the tables it holds

**Module** `modules/architecture` · **Size** S · **Status** To do · **Depends on** KO-1310

**Screens**: none (the flow's and the component's sheets).

**Why**: found while building KO-1310. The old `rule8-architecture` of `core/spec-format` also checked a flow's
features, a component's tables and the decisions a component cites; the format 6 kinds hold none of these links, so
KO-1310 checks only the layers and the components named by links and steps.

**To build**

- The format gives a flow `features` (`F-nnn`) and a component `tables` (Data's ids); `architecture.schema` checks them
  against `functional.list` and `data.diagram`, as `technical.contract` does for an operation's fields.

**Acceptance criteria**

- Given the flow `annuler` serving `F-099`, which the Functional spec does not hold, then the flow's page warns.

---

### KO-1275 · Write the architecture by hand in its window

**Module** `modules/architecture` · **Size** S · **Status** To do · **Depends on** KO-1310

**Screens**: to draw with the architecture's boards (KO-1252).

**Why**: found while building KO-1310. As for the technique (KO-1270), a person adds or changes a component, a
decision or a flow only over MCP, by Koklo's door or through the Review: the window offers no `Nouveau` or `Modifier`.

**To build**

- A form per item kind (a component with its layer, technology and links picked among the components; a decision with
  its status and paragraphs; a flow with its ordered steps), opened by the window's `onCreate` and `onEdit`.

**Acceptance criteria**

- Given the flow `rappel`, when Awa adds a step from `sms` to `clientes`, then its sequence shows it, and a step to a
  component removed since is refused.

---

### KO-1276 · Read a screen's data and operations as its version has them

**Module** `modules/design`, `modules/data`, `modules/technical` · **Size** S · **Status** To do · **Depends on** KO-1311

**Screens**: `FinDesignFiche` (the `Données affichées` and `Opérations appelées` rows).

**Why**: found while building KO-1311. `design.brief` reads every table of Data and every operation of the API,
whatever version they are planned for: `data.fieldsFor` and `data.diagram` take a `version` that holds only the items
planned for exactly it, not those planned up to it, so a screen of v0.1.0 reads a field added for v0.2.0 as if it were
there.

**To build**

- `data.fieldsFor` and `technical.operationsFor` read the items planned up to a version (a signed one from its
  snapshot); `design.brief` passes the version it reads the screen at.

**Acceptance criteria**

- Given `creneaux.couleur` planned for v0.2.0, then S-04's sheet of v0.1.0 flags `Créneau.couleur` as absent from
  the Data, and the same sheet read at v0.2.0 types it.

---

### KO-1277 · Pick a screen's data among the Data deliverable's fields

**Module** `modules/design` · **Size** S · **Status** To do · **Depends on** KO-1311

**Screens**: to draw (the sheet's `Données affichées` editor).

**Why**: found while building KO-1311. The sheet's data are written by hand, one name a line (`Créneau.début`), and
only read against Data afterwards: a name Data does not hold is flagged, but nothing helps the team write one it holds.

**To build**

- Where Data holds tables, the row's editor suggests its tables and fields as the person types, and says at once a
  name Data does not hold.

**Acceptance criteria**

- Given Awa typing `Cré` in S-04's `Données affichées`, then `creneaux.debut` and `creneaux.fin` are suggested, and
  `Créneau.libre` is flagged before it is saved.

---

### KO-1278 · Search a deliverable from its diagram

**Module** `core/shell` · **Size** S · **Status** To do · **Depends on** KO-1303

**Screens**: `FinDonnees` (the search beside the frozen chip).

**Why**: found while building KO-1312. The engine's window offers its search on a list section only, so the Data's
diagram shows none, where the board draws `Rechercher dans Données` beside the frozen chip (a dated drift of the board).

**To build**

- The diagram section's header holds the deliverable's search, as a list section's does; a result opens the item's
  sheet.

**Acceptance criteria**

- Given the Data's diagram, when Awa types `rendez`, then `rendez_vous` is offered and opens its sheet.

---

### KO-1279 · Name a deliverable with its article in the window's sentences

**Module** `core/shell`, `data`, `technical`, `architecture` · **Size** S · **Status** To do · **Depends on** KO-1306

**Screens**: none (the line under the header after a freeze).

**Why**: found while building KO-1312. The window's sentences take the app's title as it is: after a freeze it says
`Données est figé pour v0.1.0`, `Technique reste tel qu’il était`, where French wants `Les Données sont figées`,
`La Technique reste telle qu’elle était` (the Review already says each deliverable with its article, `review.done.text`).

**To build**

- A deliverable's view gives its name with its article and gender (a select on the deliverable in the shell's
  messages, as `review.done.text` does); the freeze, reopen and proposal sentences use it.

**Acceptance criteria**

- Given the Data frozen from its window, then the line reads `Les Données sont figées pour v0.1.0 : …`.

---

### KO-1280 · Read less often while a person works

**Module** `apps/web`, `core/shell` · **Size** M · **Status** Moved into sprint 9 · **Depends on** KO-1312

Moved into [sprint 9](sprint-09-tickets-and-agents.md#ko-1280--read-less-often-while-a-person-works), as its first
ticket: the Tickets and Agents apps add live module events (an agent's steps, a pull request's checks) that would
multiply the desktop's reads. The text below is kept as it was found; the sprint's ticket is the one to build.

**Screens**: none.

**Why**: found while building KO-1312. The deliverables journey counted about 1,200 reads a minute from one person's
desktop while she reviews and freezes (`framing.overview`, `versions.list`, `versions.get` and `review.overview` read
again after each change, from every open window and the desktop). The organization is allowed 1,200 a minute, so two
people working at once are refused (`RATE_LIMITED`), and a window whose read was refused stays disabled until reloaded
(the Review's sidebar entry). The journey raises the limits.

**To build**

- Reads that several windows make after one change are shared (one `framing.overview` for the desktop, the folder and
  the Review), and a refused read is tried again after the limit's delay.

**Acceptance criteria**

- Given the deliverables journey with the default limits, then no read is refused and it passes.

---

### KO-1281 · Keep a reopened window fresh when no event said what changed

**Module** `apps/web`, `review` · **Size** S · **Status** To do · **Depends on** KO-1280

**Screens**: none.

**Why**: found while building KO-1280. The windows' reads are shared and kept until an event (`entity.changed`,
`framing.changed`, a module's event), a write of the same module or the window's `host.changed()` says they changed. A
read whose answer changes with no such event stays as it was when a window opens again: in a variant of the deliverables
journey that closed the Review instead of reloading the page, the Review opened on the Technical after Koklo proposed it
once showed no group to review. The journey reloads the page there since. Reads that gather other modules' data
(`review.overview`, `versions.get`, `framing.overview`) are not read again on another module's event either (the
sprint's rule: a module's event reads that module's queries only).

**To build**

- Find which change reached the Review without an event, and have it send one (or the reopened window read once).
- Say in `docs/guides` which event each gathering read follows.

**Acceptance criteria**

- Given the Review closed, Koklo proposing the Technical, then the Review opened again without reloading the page, then
  its groups are the ones to review.

---

### KO-1282 · Leave the journeys room under a person's rate limit

**Module** `apps/web`, `apps/api`, `e2e` · **Size** S · **Status** To do · **Depends on** KO-1280

**Screens**: none.

**Why**: found while building KO-1280. With the default limits the deliverables journey now makes 267 calls for Awa
(300 allowed a minute), writes included, where it made 681; one page load alone reads the desktop with ten calls, and the
journey still loads the page for each Review. A slower machine or one more step and it is refused again.

**To build**

- Measure the desktop's first reads (`me.get`, `projects.list`, `projects.get`, `projects.people`, `team.summary`,
  `sync.status`, `notifications.list`, the tiles) and gather what can be; or decide a person's default limit with Jo.
- Have the journey fail with the count when it gets near the limit, not on a refused read.

**Acceptance criteria**

- Given the deliverables journey with the default limits, then Awa's busiest minute stays under 80 % of her limit.

---

### KO-1283 · Plan the sprints in the project's time zone

**Module** `platform`, `tickets` · **Size** S · **Status** To do · **Depends on** KO-902

**Screens**: none.

**Why**: found while building KO-902. The sprint 9 decisions put a sprint's days "in the project's time zone", but a
project has no time zone: `tickets.create` starts the first sprint the day after in the time zone of the person who
creates the tickets, so two people in different zones would plan different days.

**To build**

- A project's time zone (the organization's default until set), read by the operations through the context.
- `tickets.create` and the sprints' pages use it.

**Acceptance criteria**

- Given a project in `Africa/Lome` and Awa in `America/Toronto` creating the tickets at 21:00 her time, then the first
  sprint starts the day after in Lomé.

### KO-1284 · Remember a person's sprint view on every device

**Module** `platform`, `tickets` · **Size** S · **Status** To do · **Depends on** KO-904

**Screens**: `FinTicketsSprint`, `FinTicketsListe` (the `Colonnes` / `Liste` switch).

**Why**: found while building KO-904. The ticket keeps the choice between `Colonnes` and `Liste` "per person", but
Koklo has no store for a person's preferences, so the sprint's page keeps it in the browser: the same person on her
phone or another computer opens the columns again.

**To build**

- A small per-person preference store read and written by the modules through the context (a key, a short value).
- The sprint's page reads and writes its view there, the browser's copy only while it loads.

**Acceptance criteria**

- Given Karim picks `Liste` on his computer, when he opens the same sprint on his phone, then it shows as a list.

### KO-1285 · Note in the ticket's session that its agent read the brief

**Module** `tickets` · **Size** S · **Status** Done (built with KO-906: `tickets.brief` is a write with a read's
permission, its reads in `prepare`, and notes the step for the agent holding the ticket's session) · **Depends on**
KO-905, KO-906

**Screens**: `FinTicketsSession` (the first step, "A lu TK-110 : 3 fonctionnalités, 9 critères et l’écran S-06").

**Why**: found while building KO-905. Reading `tickets.brief` should add the session step "A lu TK-110…" when the
reader is an agent, but the sessions' tables come with KO-906, and `tickets.brief` is a read: a read operation writes
nothing in its transaction.

**To build**

- When an agent reads `tickets.brief` on a ticket whose session it holds, the step `read_brief` (with the features,
  criteria and screen counted) is recorded after the read, the way the platform writes what follows a call (or
  `tickets.brief` becomes a write with a read's permission, if the Kit allows it).
- A person reading the brief adds nothing.

**Acceptance criteria**

- Given Moussa's agent holds TK-110's session and calls `tickets_brief` over MCP, then the Session tab shows "A lu
  TK-110 : 3 fonctionnalités, 9 critères et l’écran S-06".
- Given Awa reads the brief on the screen, then no step is added.

### KO-1286 · Read a ticket's whole history without scanning the project's log

**Module** `platform`, `tickets` · **Size** S · **Status** To do · **Depends on** KO-905

**Screens**: `FinTicketsTicket` (`Historique`).

**Why**: found while building KO-905. The activity log has no subject: `tickets.history` reads the project's latest
500 entries through `activity.list` and keeps those naming the ticket, so an old ticket of a busy project loses its
oldest entries (the tab says so) and every opening reads ten pages.

**To build**

- `activity.list` filters by operation prefix and message parameter (`tickets.*`, `key` = `TK-110`), or the log keeps
  the subject an operation names (an indexed column).
- `tickets.history` reads only the ticket's entries, page by page.

**Acceptance criteria**

- Given TK-101 moved once and 600 entries written since on other tickets, then its history shows its move and its
  creation, and says nothing is missing.

### KO-1287 · Publish the check run `Koklo · écran conforme` on the pull request's head commit

**Module** `tickets`, `apps/worker`, `connectors/github` · **Size** S · **Status** To do · **Depends on** KO-907,
KO-908

**Screens**: none (GitHub's checks of the pull request).

**Why**: found while building KO-907. The API that receives GitHub's webhooks holds no git port for writes: the worker
does (`gitFor`, as the `version-tag` job). The check run's verdict is the screen check's, computed by KO-908, so
KO-907 stores the pull request's head commit and shows the `Écran conforme` row waiting, but publishes nothing yet.

**To build**

- The worker's generic `check-run` job exists since KO-1011: the tickets module only queues its run with
  `ctx.checks.publish` (after a write commits: a pull request opened or moved to a new head commit, a screen pushed), which
  publishes `Koklo · écran conforme` (`koklo/screen`) on the head commit through `publishCheck`:
  `in_progress` until a screen is pushed, `success` or `failure` with the largest drift and the threshold.
- The guide says how to require it, and a human review, in the repository's branch protection.

**Acceptance criteria**

- Given #42 opened on tk-110-acompte, then its head commit carries `Koklo · écran conforme` in progress.
- Given a screen pushed with a 6 px drift, then the check run is red on the head commit; a new push that fixes it turns
  it green.

### KO-1288 · `koklo tickets report TK-110 --junit <file>`

**Module** `apps/cli`, `tickets` · **Size** S · **Status** In review (folded into KO-1003) · **Depends on** KO-907

**Screens**: none (the `Tests` and `Scénarios du ticket` checks of the Pull request tab).

**Why**: found while building KO-907. `tickets.reportTests` takes the tests as a list (name, outcome, tags); the CI
has a JUnit file, and the command the ticket names is not written yet.

**To build**

- `koklo tickets report <TK-nnn> --junit <file> [--project <id or name>] [--sha <commit>]`: parses the JUnit XML
  (test cases, failures, errors, skipped; the `@TS-nnn` tags of their names and properties) and calls
  `tickets.reportTests` with the agent token (same `KOKLO_TOKEN` and `KOKLO_URL` as `koklo mcp`).
- The guide shows the CI step.

**Acceptance criteria**

- Given a JUnit file of 48 passing tests, 9 of them named with the ticket's scenario tags, then the Pull request tab
  shows `48 sur 48 passent` and `9 sur 9 : @TS-016, @TS-017, @TS-011`.

### KO-1289 · Know a project's code repositories, and say when GitHub is silent

**Module** `platform`, `tickets` · **Size** M · **Status** To do · **Depends on** KO-907

**Screens**: `FinTicketsPR` (states "repository not connected" and "GitHub unreachable").

**Why**: found while building KO-907. A project knows one repository, its spec's (`projects.repo_owner`,
`repo_name`): a pull request there is linked by its branch or title, but one in another code repository of the
project is linked only when the agent reports it (`tickets.linkPullRequest`; GitHub's later events then reach it
through the installation). The tab cannot tell a project without a connected repository, nor checks GitHub stopped
sending (the last known ones are kept, `checkedAt`, but not said).

**To build**

- A project's code repositories (several, named in the project's settings or found in the installation), so the
  webhooks link pull requests of each by branch or title.
- The Pull request tab says "Le dépôt du projet n’est pas relié à GitHub" with the way to connect it, and dates the
  checks when none came for a while ("Derniers contrôles connus à 10:58").

**Acceptance criteria**

- Given a project with a second code repository, when a pull request opens there on tk-110-acompte, then TK-110 is "À
  relire" without the agent reporting it.
- Given a project without a connected repository, then the tab says so instead of the conventions alone.

### KO-1290 · Count a screen pushed before its pull request opens

**Module** `tickets` · **Size** S · **Status** To do · **Depends on** KO-908

**Screens**: `FinTicketsPR`, `FinTicketsEcart` (the `Écran conforme` row).

**Why**: found while building KO-908. The pull request's check follows the screens pushed for its head commit while it
is open; a screen pushed earlier (the agent pushes, then opens the pull request) is stored and drawn on the card, but
the check waits for a new push.

**To build**

- When a pull request is linked or opened, take the last screens pushed for its head commit (or without a commit, once)
  into its check.

**Acceptance criteria**

- Given the built S-04 pushed with a 6 px drift on commit abc, when #44 opens on abc, then its `Écran conforme` row fails
  at once.

### KO-1291 · Keep the built screens' captures in the organization's file storage

**Module** `platform`, `tickets` · **Size** S · **Status** To do · **Depends on** KO-908

**Screens**: `FinTicketsComparer`.

**Why**: found while building KO-908. The Kit declares `ctx.storage`, but the API does not wire it yet, so a built
page's capture (a PNG of 2 MB at most) is kept in base64 in `tickets_screen_captures` and `tickets.screenCheck` sends it
as a `data:` address.

**To build**

- Wire `ctx.storage` in the API (local disk for a self-hosted instance, an S3-compatible bucket for the hosted one).
- Store the captures there and give the comparison page a short-lived link instead of the image's bytes; move the
  stored ones.

**Acceptance criteria**

- Given a pushed screen, then its capture is a file of the organization and the comparison page shows it through a
  link that expires.

### KO-1292 · Say a paused agent in the Tickets app

**Module** `tickets` · **Size** S · **Status** To do · **Depends on** KO-909

**Screens**: `FinTicketsSession`, `FinTickets` (the sidebar's `Équipe › Agents`).

**Why**: found while building KO-909. An agent can now be paused (`paused_at` on its token, its MCP calls refused), but
the ticket's Session tab and the Tickets sidebar's `2 au travail` still count its open session as at work (KO-906's
state "agent paused" waited for KO-909).

**To build**

- `tickets.session` and `tickets.agentActivity` say when the session's agent is paused (from `agents.listTokens`).
- The Session tab shows `En pause` on the agent's card with who paused it; the sidebar does not count it at work.

**Acceptance criteria**

- Given Moussa's agent paused while its session on TK-110 is open, then the Session tab says it is paused and the
  sidebar reads `1 au travail`.

### KO-1293 · Push an agent's request to connect to its person's window

**Module** `agents`, `apps/api`, `core/events` · **Size** S · **Status** To do · **Depends on** KO-910

**Screens**: `FinAgentsAutoriser`.

**Why**: found while building KO-910. The connect page asks `agents.authorizations` every 2 seconds while it is open,
so the dialog shows within 2 seconds of the agent's call, but only on that page: an agent calling while its person is
elsewhere in Koklo waits for her to open `Brancher un agent`.

**To build**

- An event `agents.authorizationRequested` to the request's person when an agent calls, and `…Answered` when it is
  answered or lapses; the connect page listens instead of polling.
- Anywhere in Koklo, a notification `Claude Code veut se brancher à Koklo` opens the Agents app on the request.

**Acceptance criteria**

- Given Awa in the Tickets app, when her agent calls, then a notification opens the dialog in the Agents app.
- Given the connect page open, then it makes no request while nothing happens.

### KO-1294 · Publish Koklo's command line and check each agent's command

**Module** `apps/cli`, `agents`, `tickets` · **Size** S · **Status** To do · **Depends on** KO-910

**Screens**: `FinAgentsBrancher` (`Codex`, `Cursor`, `Autre agent`), `FinTicketsAgents` (the card's command).

**Why**: found while building KO-910. `koklo mcp` connects itself with the device grant, but the command line is not
published, so `Autre agent`'s command only works from a clone; the Codex (`codex mcp add koklo --url …`) and Cursor
(`cursor --add-mcp '{…}'`) commands follow their documentation but were not run against a real instance. The Tickets
board's `npx @koklo/mcp` names a package that does not exist (a drift of `FinTicketsAgents`).

**To build**

- Publish the command line (`@koklo/cli` with the `koklo` binary) and give `Autre agent` its `npx` command.
- Run each agent's command against an instance in the e2e journey's notes, and fix the ones that differ.

**Acceptance criteria**

- Given a machine without Koklo's sources, when the person pastes `Autre agent`'s command, then the agent asks its code
  and connects.

### KO-1295 · Line the Agents app's buttons up with the boards' widths

**Module** `agents`, `core/ui` · **Size** XS · **Status** To do · **Depends on** KO-910

**Screens**: `FinAgents` (`Brancher un agent`), `FinAgentsBrancher`, `FinAgentsBranche`.

**Why**: found while building KO-910. Koklo's buttons keep their own inline padding: `Brancher un agent` on the list is
10 px wider than the board's, `C’est collé` and `Voir l’agent` 4 px narrower (their steps' regions pass at a 2 %
tolerance).

**To build**

- Decide with the boards whether the Button's padding or the boards change, and align the Agents app's buttons.

KO-1013 found the same on `FinRecette` and `FinRecetteSombre`: `Voir les retours` has the board's place, size and words,
but the Button sets them a pixel lower and their edges differ (4.5 to 4.8 %, a drift on both boards).

**Acceptance criteria**

- Given boards FinAgents, FinAgentsBrancher and FinAgentsBranche, then their buttons are compared at 1 %.
- Given boards FinRecette and FinRecetteSombre, then `Voir les retours` is compared at 1 %.

### KO-1296 · Forget the answered and lapsed requests to connect an agent

**Module** `apps/api`, `core/db` · **Size** XS · **Status** To do · **Depends on** KO-910

**Screens**: none.

**Why**: found while building KO-910. A request to connect (`core_agent_authorizations`) is kept once answered, lapsed
or redeemed, with its hashed codes; nothing deletes it.

**To build**

- A daily job deletes the requests answered or lapsed more than 30 days ago (the token and the log keep the facts).

**Acceptance criteria**

- Given a request lapsed 31 days ago, when the job runs, then it is gone and the agent's token, if any, still works.

---

### KO-1297 · Open an agent's action where it happened, in its own project

**Module** `agents`, `core/shell` · **Size** S · **Status** To do · **Depends on** KO-911

**Screens**: `FinAgentsActions`.

**Why**: found while building KO-911. A row of "Ce qu’ils ont fait" opens the app its module owns, in the project
open on the desktop; an action of another project, or on one ticket, does not lead to that project or that ticket.

**To build**

- `agents.actions` gives each line the path its module points to (a ticket, a screen), as the bell does for a
  notification; the row switches to the action's project and opens the app on that path.

**Acceptance criteria**

- Given Moussa's agent opened TK-110's pull request in another project, when Awa clicks the row, then that project is
  open and the Tickets app shows TK-110.

---

### KO-1298 · Search the whole agents' log, not only its latest lines

**Module** `apps/api` · **Size** S · **Status** To do · **Depends on** KO-911

**Screens**: none.

**Why**: found while building KO-911. `agents.actions` matches the words the reader sees, rendered from each line's
message key in her language, so it reads the latest 2000 agent lines and filters them in memory; an older action is not
found.

**To build**

- Search the log's parameters, agents and people in the database first, then render and filter what remains, without
  a bound on the log's age.

**Acceptance criteria**

- Given 3000 agent actions, the oldest about TK-101, when "TK-101" is searched, then it is found.

---

### KO-1299 · Decide whether Koklo's own agent asks before freezing a deliverable

**Module** `apps/api` · **Size** XS · **Status** To do · **Depends on** KO-911

**Screens**: none.

**Why**: found while building KO-911. The human-only operations are refused to any agent token, but Koklo's own agent
keeps ADR 0005's rule: signing (irreversible) waits for the person's card, while `framing.freeze` and `framing.reopen`
(writes) run at once when the person asks Koklo in her conversation.

**To build**

- With Jo: either Koklo's door asks the person's card for every human-only operation, or it keeps them as they are;
  the ADR 0005 addendum says which.

**Acceptance criteria**

- Given Awa asks Koklo to freeze the Functional spec, then what happens is the one the decision chose, and a test says
  it.

### KO-1300 · Finish Marie's Avancement: its addresses, its stage after a new version, its drifts

**Module** `tickets`, `apps/web`, `core/kit` · **Size** S · **Status** To do · **Depends on** KO-912

**Screens**: `FinMarieAvancement`, `FinMarieAvancementGroupe`, `FinMarieAvancementFonctionnalite`.

**Why**: found while building KO-912. A client view does not put its window path in the address (no `pathInUrl`), so a
group or a feature of Avancement cannot be linked or reopened, and the demo states click down to them. The client's
stage comes from her current version: once she signed v0.1.0 and the team frames v0.2.0, Avancement goes back to its
coming-up screen although v0.1.0 is being built. A few parts of the boards are drifts.

**To build**

- Client views keep their window path in the address, as the team's apps do; the demo states open a group and a
  feature by address.
- The client's Avancement follows the latest signed version under construction, whatever version is being framed.
- The overview's and the group's table lines (head and rows), the range, the feature's position line and its buttons
  row match the boards; remove their KO-1300 drifts from `docs/screens/index.json`.

**Acceptance criteria**

- Given Marie on a feature of Avancement, when she reloads, then the same feature is open.
- Given v0.1.0 signed and broken down and v0.2.0 in framing, then her Avancement shows v0.1.0's construction.
- Given the three boards, then their regions are compared with no KO-1300 drift.

---

### KO-1313 · The agents' rights on a phone: a scrolling body nothing can focus

**Module** `agents`, `core/shell` · **Size** XS · **Status** To do · **Depends on** KO-913

**Screens**: `FinAgentsDroits`.

**Why**: found while building KO-913. On a phone, the Droits matrix is wider than the window, whose body scrolls with
nothing focusable in it: axe reports `scrollable-region-focusable`, so a keyboard user cannot scroll it. The phone
audit (`e2e/a11y/dark.spec.ts`) leaves `agentsRights` out until this ticket.

**To build**

- On a phone, the matrix either folds into one card per role or its scrolling region takes the focus (`tabIndex=0`,
  a label); the shell's window body does not scroll sideways.
- Add `agentsRights` to the phone list of `e2e/a11y/dark.spec.ts`.

**Acceptance criteria**

- Given the Droits window at 390 px, then axe reports no violation and every right can be read and changed with the
  keyboard.

---

### KO-1314 · An agent's held tickets of a later sprint in `tickets.mine`

**Module** `tickets` · **Size** XS · **Status** To do · **Depends on** KO-913

**Why**: found while building KO-913. `tickets.mine` (MCP `tickets_mine`) reads only the current sprint, so an agent
that took a ticket of the next sprint (the journey takes TK-108 of sprint 2 while sprint 1 runs) does not see it, nor
the correction a person asked on it; the journey reads it through `tickets_brief` instead.

**To build**

- `tickets.mine` also lists the tickets the caller holds in the version's other sprints, after the current sprint's,
  with the pending correction of each.

**Acceptance criteria**

- Given an agent holding TK-108 of sprint 2 while sprint 1 runs, when it calls `tickets_mine`, then TK-108 is listed
  with the correction asked on it.

---

### KO-1050 · A client's job title on the acceptance report

**Module** `platform`, `acceptance` · **Size** XS · **Status** To do · **Depends on** KO-1009

**Screens**: `FinRecettePVPasPret`, `FinRecetteSigne` (the "Signature" row).

**Why**: found while planning sprint 10. The report's board names the signer "Marie Lefèvre, gérante du Salon
Lumière", but a client's profile holds her name and her organization, no job title; the report says "Marie Lefèvre,
Salon Lumière" until then, a KO-1050 drift on both boards.

**To build**

- An optional job title on a client's profile (40 characters), asked when she is invited and editable by her; the report
  names her with it.

**Acceptance criteria**

- Given Marie's title "gérante", then the report's "Signature" row reads "Marie Lefèvre, gérante du Salon Lumière" and
  the KO-1050 drifts leave `docs/screens/index.json`.

---

### KO-1051 · The client told of her acceptance in her own language, with a button to her trials

**Module** `platform`, `projects`, `acceptance` · **Size** S · **Status** To do · **Depends on** KO-1005

**Why**: found in KO-1002. Opening a campaign emails the client's joined people by address, because
`projects.people` gives a module no user id and a module has no public address of the client's app: the email is
written in the organization's language and carries no button, while her bell already opens the app.

**To build**

- A way for a module to email the people holding a permission on the project (`to: { holding }`, like the bell), each
  in her own language and time zone; the notice's action pointing to the client's `Vos essais` (KO-1005).

**Acceptance criteria**

- Given Marie's language English and R-1 opened, then she gets "Your site is ready to try" in English with a button
  that opens `Vos essais`.

---

### KO-1052 · Koklo's recorded trials for the simulated AI

**Module** `llm`, `acceptance` · **Size** XS · **Status** To do · **Depends on** KO-1002

**Why**: found in KO-1002. With `KOKLO_LLM=fake` no answer is recorded for the acceptance trials, so the development
stack and the journeys show the rules' trials (one per group) and the notice "Sans l’IA de Koklo…".

**To build**

- A recorded answer for the trials' instructions in `@koklo/llm/testing` (two trials per group of the salon's signed
  version, in French), chosen by the instructions' text like the Idea's pages.

**Acceptance criteria**

- Given `KOKLO_LLM=fake` and the salon's v0.1.0 built, when the campaign is proposed, then its trials are Koklo's
  ("Payer l’acompte de 10 €") and the page shows no rules' notice.

---

### KO-1053 · A project token for the CI's reports

**Module** `agents`, `platform` · **Size** S · **Status** To do · **Depends on** KO-1003

**Why**: found in KO-1003. The plan lets "an agent token or the CI's token" report the acceptance run, but Koklo has
only personal agent tokens: the CI job that deploys the test environment reports with a person's token, so the run is
hers (`reported_by`) and stops when she leaves the team.

**To build**

- A token of the project for its CI, made by the Owner or the Admin in Agents, holding only
  `tickets.reportTests`, `tickets.pushScreen` and `acceptance.reportRun` (no read of the rest, never `humanOnly`
  operations), shown once, revocable; the runs it reports name "CI" instead of a person.

**Acceptance criteria**

- Given the project's CI token, when `koklo acceptance report --junit` runs, then the run is stored with "CI" as its
  reporter, and any other operation called with that token is refused.

---

### KO-1054 · Withdraw a defect's ticket or a planned change when a return changes class

**Module** `acceptance`, `tickets`, `functional` · **Size** S · **Status** To do · **Depends on** KO-1007

**Why**: found in KO-1007. Once a return became a ticket or a planned change, it keeps that class (only blocking and
minor swap while the ticket is to do): turning a defect into a change request, or the other way round, needs the ticket
removed or the planned feature withdrawn, which no operation does for another module.

**To build**

- `tickets.withdrawDefect` (a defect's ticket still to do leaves the sprint) and `functional.withdrawRequest` (the
  feature a request planned, still unsigned and untouched, is removed and the request reopened); `acceptance.classify`
  calls them before classifying again, and refuses with the reason when they refuse.

**Acceptance criteria**

- Given E-05 planned in v0.2.0 and its feature untouched, when the team classifies it "Anomalie mineure", then the
  feature leaves v0.2.0 and TK-117 is created.

---

### KO-1055 · "Demandée par Marie pendant ses essais" in Versions

**Module** `functional`, `versions` · **Size** XS · **Status** To do · **Depends on** KO-1007

**Why**: found in KO-1007. A change request planned from the acceptance is stored with its origin (`acceptance`), and
Versions lists its feature as asked by Marie, but not that she asked during her trials.

**To build**

- `functional.requested` gives each request's origin; the version's page and the diff say "demandée par Marie pendant
  ses essais" for those of origin `acceptance`.

**Acceptance criteria**

- Given E-05 planned in v0.2.0, then v0.2.0's page reads "Choisir le montant de l’acompte · demandée par Marie pendant
  ses essais".

### KO-1056 · Operations a module calls but no door serves

**Module** `kit`, `apps/api` · **Size** S · **Status** To do · **Depends on** KO-1010

**Why**: found in KO-1010. `versions.markAccepted` is meant for `acceptance.sign` only (through `ctx.call`), but every
operation is served on the screen's door too: Marie, who holds `acceptance.sign`, could mark her version accepted on a
commit of her choosing without signing the report. The kit has no way to say "called by another operation only".

**To build**

- A `calledOnly` flag on `defineOperation`: the doors refuse such an operation unless it is reached through `ctx.call`
  (the invoker already knows a nested call), and MCP and Koklo's door leave it out of their tools.
- `versions.markAccepted` takes it; the parity test lists the called-only operations.

**Acceptance criteria**

- Given Marie calling `versions.markAccepted` on the screen's door, then it is refused (`kit.error.calledOnly`); given
  her signature, then the version is still marked accepted.

### KO-1057 · The signed report in the email copy

**Module** `acceptance`, `core/mail` · **Size** S · **Status** To do · **Depends on** KO-1010

**Why**: found in KO-1010. The copy that leaves by email to Marie and the Owners is a notice: the project, the version,
the decision, the trials played and the commit. The report itself (its rows, the conditions, her reserves) stays in
Koklo.

**To build**

- A `report` mail template that lays out what she signed as the report shows it (and her reserves), in each reader's
  language, with a link to it in Koklo.

**Acceptance criteria**

- Given Marie's signature with two reserves, then the email copy lists the report's rows and her two reserves.

### KO-1058 · `koklo/version` on a short commit, and in order

**Module** `apps/worker`, `acceptance` · **Size** S · **Status** To do · **Depends on** KO-1011

**Why**: found in KO-1011. GitHub takes a check run on a full commit only, and a campaign may be opened or reported with
a short one (`a3f9c21`): the check is then published only when the release pull request's next event gives the full
commit. And the `check-run` queue keeps no singleton (a newer state must never be dropped behind a waiting one), so a
try retried after GitHub came back may land after a newer state of the same check.

**To build**

- The `check-run` job resolves a short commit through the git port (the repository's commits) before publishing.
- Each queued run carries when it was asked; the job skips a run older than the last one published for the same
  repository, commit and check (kept in the job's queue data or a small table).

**Acceptance criteria**

- Given Marie signing a report on `a3f9c21`, then `koklo/version` is green on its full commit without waiting for a push.
- Given `in_progress` retried after `success` was published on the same commit, then the check stays green.

### KO-1059 · Her waiting card through events, not a poll

**Module** `apps/web` · **Size** S · **Status** To do · **Depends on** KO-1012

**Why**: found in KO-1012. Her desktop's card "Ce qui attend votre avis" asks each app's attention read every 30 seconds
and on focus (KO-307), beside the shared reads the rest of her desktop uses; at the acceptance, `acceptance.clientWindow`
is then read by the card on its own key and by the desktop through its shared read, and again every 30 seconds while
nothing changed.

**To build**

- The attention reads go through the shared reads (`sharedQuery`, one key per operation and input) and are read again
  on the module's event (`acceptance.changed`, `idea.changed`…) instead of a timer; the mapper stays the module's.

**Acceptance criteria**

- Given her desktop open at the acceptance, then one `acceptance.changed` reads `acceptance.clientWindow` once, and
  nothing is read while nothing changes.

### KO-1060 · One starting point for the journeys that begin at a signed v0.1.0

**Module** `e2e`, `apps/api` (seed) · **Size** M · **Status** To do · **Depends on** KO-1013

**Why**: found in KO-1013. The tickets and acceptance journeys each drive the same three hundred lines first (the idea,
the Functional spec accepted and frozen, the charte, fourteen screens, Marie's validation and signature, the breakdown)
before what they test, in about a minute. On a fast machine Awa's screen then reads about 257 times in that minute, and
with the journey's own `/rpc` calls she went past the rate limit's 300 a minute once (a 429 in the minute after the
breakdown, before the acceptance journey paused a minute there). A person spreads that over weeks, and the minutes counted
should be those of what the journey tests.

**To build**

- A seed state (`pnpm seed --state signed-v010`, or a shared journey step) that leaves the project with v0.1.0 signed
  by Marie, its validated screens and its tickets created, through the real operations, so that both journeys start
  there; the earlier journeys keep covering the framing on screen.

**Acceptance criteria**

- Given `test:journey`, then the tickets and acceptance journeys start from the shared state, and no person's busiest
  minute of either goes above 240 calls with the pause of KO-1013 removed.

### KO-1061 · The Acceptance window sees the version built when someone else finishes its last ticket

**Module** `apps/web` (events), `acceptance` · **Size** S · **Status** To do · **Depends on** KO-1013

**Why**: found in KO-1013. `acceptance.overview` says whether the version is built from its tickets, but a
`tickets.changed` event reads again only the Tickets' shared reads (KO-1280). When the last ticket is done elsewhere (a
pull request merged by a person on GitHub, an agent, a teammate), the open desktop keeps `La recette commence quand la
version est construite.` and its Recette tile until the page is loaded again. A change made in the same browser reads
everything again, so only the others' changes are missed.

**To build**

- A module's shared reads are read again on the events of the modules it requires (`requires: ["versions",
  "tickets"]`), or Tickets' event names what else it changes; keep one read per burst (the reading budget).

**Acceptance criteria**

- Given the Acceptance window open on a version with one ticket left, when another person moves it to done, then the
  window shows the proposal without a reload, and the burst reads `acceptance.overview` once.

### KO-1062 · The client side mints no agent token

**Module** `apps/api` (agents) · **Size** XS · **Status** To do · **Depends on** KO-909

**Why**: found in KO-1013. The device grant never gives the client side a token (`canConnect`: Owner, Admin, Developer,
Designer), but `agents.createToken` (the platform's own permission, every member on their own rows) lets a Client mint
one over `/rpc`. It holds only her rights and no human-only operation (the acceptance journey checks that her token is
refused `acceptance_sign`), yet "the client side never connects an agent" is not true at that door.

**To build**

- `agents.createToken` refuses the roles `canConnect` refuses, with the same message as the Agents window; the
  acceptance journey's step then checks the refusal instead of the token's.

**Acceptance criteria**

- Given Marie (Client), when she calls `agents.createToken`, then it is refused and no token is stored.

## Spaces on screen

The spaces model is set up in sprint 0 (ADR 0006) and stays invisible as long as a person has a single space. Before
showing it, two screens must be designed: the space switcher and space management (create from a template, lead,
enabled apps, members, teams). They join sprint 12 with Settings, or earlier if an organization needs a third space.

## Outside these versions

Full Project info, Estimates, Time tracking and Client reviews: to be designed before entering a sprint.

Cross-cutting topics deliberately left out of the foundation, to schedule when needed:

- **More interface languages** (Spanish, Portuguese, a right-to-left language): one catalog per module, no code
  change (ADR 0007).
- **Feature flags** to try an app with a few organizations: environment variables are enough until the hosted offer
  has several customers.
- **Notification preferences per channel** (in Koklo, email, later Slack) and quiet hours in the person's time zone:
  with Settings in sprint 12.
- **Product analytics**, opt-in only and self-hostable: after v0.5.0.
- **Offline editing**: not planned; Koklo keeps unsaved input and reconnects (KO-028).
- **Public API stability** for community apps (versioned operations, deprecation policy): with the catalog in sprint
  14.
- **CodeQL and SonarCloud** when the repository goes public: free for public repositories only. Until then, KO-029
  runs gitleaks, OSV-Scanner, Semgrep CE, Trivy and coverage thresholds in CI.
