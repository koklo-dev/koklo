# Sprint 4 · Framing and Functional

**Duration**: one week · **Version**: v0.2.0 · **Goal**: the team opens the Framing folder of a version, writes the
Functional spec (groups, features, acceptance criteria) by hand or with Koklo, finds a feature in a long list, then
freezes the Functional spec for the version or sets a deliverable aside with "Pas pour cette version".

| Ticket | Title | Size |
| --- | --- | --- |
| KO-401 | Give each project its versions and plan elements for one of them | M |
| KO-402 | Open the Framing folder of a version | M |
| KO-403 | Write the Functional spec by hand: groups, features, criteria | L |
| KO-404 | Read a group as a paginated list and open a feature | M |
| KO-405 | Let Koklo propose the Functional spec, group by group | L |
| KO-406 | Search the features | S |
| KO-407 | Freeze a deliverable for a version, or set it aside | M |
| KO-408 | Finish the sprint: dark mode, screen comparison and the framing journey | S |

Order: KO-401 first (everything below plans elements for a version), then KO-402 and KO-403, then KO-404, KO-405,
KO-406 in any order, KO-407, and KO-408 last.

**Decisions taken for this sprint** (reversible, to confirm with Jo):

- The Review app comes in sprint 5. Until then a feature that Koklo proposed carries the state "À relire" and its sheet
  offers "Garder" (it becomes a written feature) and "Écarter" (it is removed). The Functional spec can be frozen only
  when nothing is "À relire", as the board `FinCadrageFige` says ("relus par l'équipe").
- Only the Functional deliverable is built in this sprint. The seven other deliverables of the folder (Data,
  Architecture, Technical, Security, Design, Quality, Versions) open an app that says what it will hold and offers
  "Pas pour cette version", as `FinCadrageEcarte` shows for Architecture; their content comes in sprints 6, 7 and 13.
- `develop` must stay releasable as v0.1.0 while this sprint lands. The `framing` and `functional` modules, and the
  versions operations, are therefore off unless the instance turns them on (`KOKLO_PREVIEW_MODULES=framing,functional`,
  set on staging); a v0.1.0 fix merged after sprint 4 code can then be promoted without exposing it. The flag goes
  away when v0.2.0 ships. The migrations of KO-401 run either way, and keep v0.1.0 behaving as it does today.
- The version selector of the top bar and the Versions app are sprint 6 (KO-1206). This sprint works on the project's
  current version (the lowest unsigned one) and on the versions that exist; `versions.create` exists as an operation
  (MCP and Koklo) so that "Prévu pour v0.2.0" can be tried, without a screen yet.

---

### KO-401 · Give each project its versions and plan elements for one of them

**Module** `core/platform`, `core/db`, `core/sync` · **Size** M · **Status** In review · **Depends on** KO-106

**Screens**: none of its own; it feeds the "Prévu pour" control of `FinCadrageEssentiel`, `FinCadrageGroupe` and
`FinCadrageFonctionnalite`.

**Why**: framing happens for a version ("Cadrage de v0.1.0", "Prévu pour v0.1.0"), and ADR 0003 makes versions
parallel baskets; today a project has a version string and no version record.

**To build**
- Table `project_versions` (ADR 0003): number (`major`, `minor`, `patch`, unique per project), `title`, `goal`,
  `state` (`ideas`, `framing`, `with_client`, `changes_requested`, `validated`, `construction`, `acceptance`,
  `delivered`), dates. A project gets v0.1.0 in `framing` when it is created; existing projects get it in a migration.
- Table `version_deliverables`: per version and per deliverable (`functional`, `data`, `architecture`, `technical`,
  `security`, `design`, `quality`, `versions`), a state `open | frozen | dismissed`, who and when, and the reason typed
  when dismissed.
- Columns `planned_version_id` (`null` = "Later") and `retired_in_version_id` on `spec_entities`; changing them is a
  logged change in `spec_changes` like any other.
- `resolveVersion(projectId, versionId)` in `core/platform`: the elements planned for the version or a lower one, not
  retired in it. Evolutions (`spec_evolutions`) are left to sprint 6.
- Plannable kinds are a positive list (`feature`; KO-403 adds its own). Idea pages and idea versions are not planned:
  the idea comes before any version.
- Git, only while `framing` is previewed: `versions.yaml` at the spec root lists the versions (number, title, goal,
  state); each plannable element's file carries `planned_for` (format `spec_version: 3`); a format 2 repository moves
  to 3 with its next commit. A file without `planned_for` is read as planned for the first version. Without the flag,
  what is committed is what v0.1.0 commits.
- The project's `version` and `stage` shown in the top bar ("v0.1.0 · en cadrage") come from the current version
  (lowest unsigned).
- The preview flag `KOKLO_PREVIEW_MODULES` (see the decisions above): the API enables a listed module only when the
  instance lists it, the web desktop shows only enabled modules, and the versions operations are served only when
  `framing` is on.

**Acceptance criteria**
- Given an instance without `KOKLO_PREVIEW_MODULES`, then no Framing tile shows, the temporary Functional operations of
  v0.1.0 stay as they are, no `framing.*` or `versions.*` operation is listed, and the files written to Git are those of
  v0.1.0.
- Given a new project, then it has one version, v0.1.0, in framing; with `framing` previewed, `versions.yaml` lists it
  in its repository.
- Given an element planned for v0.2.0, then `resolveVersion` of v0.1.0 leaves it out and that of v0.2.0 holds it.
- Given an existing project before the migration, then after it the project has v0.1.0 and its elements are planned
  for it.
- Given two versions with the same number in one project, then the database refuses the second.

**Operations**: `versions.list` (read, permission `versions.read`), `versions.create` (write, permission
`versions.manage`; no screen until sprint 6).

**Data**: migrations for `project_versions`, `version_deliverables`, the two `spec_entities` columns; the sync codec of
`versions.yaml`.

**Out of scope**: the Versions app, the version selector (KO-1206), evolutions, submission and signature (sprint 6).

---

### KO-402 · Open the Framing folder of a version

**Module** `framing` · **Size** M · **Status** In review · **Depends on** KO-401, KO-107

**Screens**: `FinCadrageDossier`, `FinCadrageDossierFin`, `FinBureauCadrage` (the Framing tile).

**Why**: the team sees every framing deliverable of the version at a glance and starts with the one it wants.

**To build**
- The Framing tile of the project desktop is a folder (`App.folder`): a click opens it over the blurred desktop,
  titled "Cadrage de v0.1.0", with the eight deliverables in a 4 × 2 grid, each with its icon and colour from the
  board: Fonctionnel, Données, Architecture, Technique, Sécurité, Design, Qualité, Versions.
- The line under each deliverable says its state for the version: "À commencer", "En cours", "Figé", "Pas dans
  v0.1.0"; the Versions line says the version's state ("v0.1.0 en cadrage", "À soumettre" once the Functional spec is
  frozen).
- "Suggéré par Koklo" (in Koklo's purple) under the deliverable to start with: the Functional spec while it is not
  started, then none (later sprints add their rule). Free order: nothing is locked.
- The preview filter applies to the web's production module path (`projectModules` in `apps/web/src/os/web-modules.ts`)
  too, not only to the modules found in development (`enabledWorkspaceModules`): without `framing`, the built app shows
  no Framing tile.
- The sentence under the folder: "Dans l'ordre qui vous va · seul le Fonctionnel figé est exigé pour faire valider
  v0.1.0".
- Escape or a click outside closes the folder; a deliverable opens its app window.
- The desktop's Framing tile line says "3 figés sur 6" style counts ("6 figés" at the end, as on `FinCadrageBureau`).

**Acceptance criteria**
- Given a new project, when Awa opens Framing, then the eight deliverables say "À commencer" and the Functional one
  says "Suggéré par Koklo".
- Given the Functional spec frozen and Architecture set aside, then their lines say "Figé" and "Pas dans v0.1.0".
- Given the folder open, when Awa presses Escape, then it closes and the focus returns to the tile.

**States to cover**: loading, error, a role without `framing.read` (no tile), dark.

**Operations**: `framing.overview` (read, permission `framing.read`): the deliverables of a version and their states.

**Data**: reads `version_deliverables` and each deliverable's elements.

**Out of scope**: the deliverables' own apps beyond Functional (later sprints).

---

### KO-403 · Write the Functional spec by hand: groups, features, criteria

**Module** `functional` · **Size** L · **Status** In review · **Depends on** KO-401, KO-402

**Screens**: `FinCadrageVide`, `FinCadrageFonctionnalite`, `FinCadrageFige` (the groups table).

**Why**: some teams know what the site will do and write it themselves, without Koklo.

**To build**
- The Functional app (blue, icon of a checklist), window "Fonctionnel · Ce que fera le site", with the left bar
  "Groupes fonctionnels" listing the groups and their feature counts, inside the window ("one window, one block").
- Empty state `FinCadrageVide`: icon, "Ce que fera le site", "Les fonctionnalités du site et leurs critères
  d'acceptation, écrits pour que Marie les comprenne.", buttons "Proposer avec Koklo" (KO-405) and "Écrire moi-même",
  the line "Koklo lit l'idée publiée (version 1). Rien n'entre dans le livrable sans votre relecture." and "Pas pour
  cette version" (KO-407).
- "Écrire moi-même" creates a group (title, one-line description) and lets the team add features to it.
- A feature: number `F-001`, `F-002`… unique in the project, title, one-line summary, description, acceptance criteria
  `C1`, `C2`… (one sentence each, editable in place, reorderable), "Prévu pour" (an unsigned version of the project;
  a new feature takes the current version), "Historique" ("Ajoutée en v0.1.0"), "Vient de" (the idea page it comes
  from, "Idée › Le besoin · version 1", when known), "Écrans" ("Arrivent avec le Design") and "Scénarios de test"
  ("Arrivent avec la Qualité").
- Saved as typed, like the Idea pages; every change is a spec change synced to Git: one file per feature
  (`functional/<group>/F-001-<slug>.md`) and one per group.
- The groups table (`FinCadrageFige` layout): Groupe (title and description), Fonctionnalités, Critères, État.
- Moving a feature to another group, deleting a feature or a group (with confirmation), and the criteria inheriting
  the feature's "Prévu pour" (a criterion cannot be planned earlier than its feature).

**Acceptance criteria**
- Given an empty Functional spec, when Awa chooses "Écrire moi-même" and creates the group "Prestations", then it
  appears in the left bar with 0.
- Given a feature F-016 with three criteria, when Awa adds a fourth, then it is numbered C4 and the group's criteria
  count goes up by one.
- Given a feature planned for v0.1.0, when Awa sets "Prévu pour" to v0.2.0, then the list filtered on v0.1.0 no
  longer shows it and Git holds `planned_for: v0.2.0`.
- Given a person with `functional.read` without `functional.write`, then they read the spec without any edit control
  (Designers do write, per the roles board `FinEquipeRoles`).

**States to cover**: empty, loading, saving and save error, insufficient permissions, dark.

**Operations**: `functional.list` (read), `functional.get` (read), `functional.createGroup`, `functional.updateGroup`,
`functional.deleteGroup`, `functional.createFeature`, `functional.updateFeature`, `functional.moveFeature`,
`functional.deleteFeature` (write, permission `functional.write`).

- `modules/functional` replaces the temporary `functional` module of v0.1.0 only when `functional` is previewed.
  Without the flag, the temporary Functional operations of v0.1.0 stay as they are.
- Add `functional.feature` to the plannable kinds (`PLANNABLE_KINDS` and the insert trigger of `spec_entities`).

**Data**: spec element kinds `functional.group` and `functional.feature` (criteria inside the feature), their codecs
in `core/sync`; English field names, independent of the legacy French `FeatureSchema` of `core/spec-format`.

**Out of scope**: Koklo's proposal (KO-405), search (KO-406), review per group (sprint 5), links to screens and test
scenarios (sprints 7 and 13).

---

### KO-404 · Read a group as a paginated list and open a feature

**Module** `functional` · **Size** M · **Status** In review · **Depends on** KO-403

**Screens**: `FinCadrageGroupe`, `FinCadrageGroupePage2`, `FinCadrageFonctionnalite`.

**Why**: a group can hold a dozen features; the team reads them as a list and opens one to read it whole.

**To build**
- The group page: back button, title, "De la semaine affichée au rendez-vous confirmé. · 12 fonctionnalités · 32
  critères", the search field "Rechercher une fonctionnalité" (KO-406), the "Prévu pour" control ("v0.1.0", "v0.2.0",
  "Toutes": the project's unsigned versions, then all), the table N°, Fonctionnalité (title in bold · summary),
  Critères, Version, État ("À relire", "Écrite", "Figée"), and a chevron.
- Pagination by 10 (`principe-listes-longues`): "1–10 sur 12", previous and next, page numbers; the page is in the URL.
- Breadcrumb in the window: "Cadrage › Fonctionnel › Réservation d'un créneau › F-016".
- The feature sheet as on `FinCadrageFonctionnalite`: number, group, state badge ("À relire · proposée par Koklo"),
  title, summary, the criteria list, and the rows "Prévu pour" (with "Modifiable tant que v0.1.0 n'est pas signée."),
  "Historique", "Vient de", "Écrans", "Scénarios de test".
- The groups list of the window home (`FinCadrageEssentiel`): title "Groupes fonctionnels", the counts line, the
  "Prévu pour" control, the table Groupe / Fonctionnalités.

**Acceptance criteria**
- Given a group of 12 features, when Awa opens it, then page 1 shows F-004 to F-013 and "1–10 sur 12", and page 2
  shows the last two.
- Given "Prévu pour" on v0.2.0, then the list shows only the features planned for v0.2.0 and the counts follow.
- Given a feature open, when Awa uses the breadcrumb, then she goes back to its group at the page she left.

**States to cover**: empty group, loading, error, a long title cut with an ellipsis, dark, phone (one column).

**Operations**: `functional.list` with filters (group, version, page).

**Out of scope**: sorting by column.

---

### KO-405 · Let Koklo propose the Functional spec, group by group

**Module** `functional`, `agent` · **Size** L · **Status** In review · **Depends on** KO-403, KO-208

**Screens**: `FinCadrageProposer`, `FinCadrageEcriture`, `FinCadrageEssentiel`, `FinKokloPetite*` (the notification).

**Why**: from the published idea, Koklo writes a first Functional spec in a few minutes and leaves the team in
control of what enters it.

**To build**
- "Proposer avec Koklo" opens the proposal dialog (KO-208), "Fonctionnel · premier jet", with three choices:
  "L'essentiel" ("Recommandé", "≈ 30 fonctionnalités en 6 groupes", "Les fonctionnalités sans lesquelles le site ne
  sert à rien, avec leurs critères. Rien de plus."), "Me poser des questions d'abord" ("Koklo vous pose 2 ou 3
  questions sur ce qui manque, puis propose l'essentiel. Vous répondez à celles que vous voulez.") and "Le cahier
  complet" ("≈ 80 fonctionnalités", "Toutes les fonctionnalités imaginables, les cas limites et les parcours
  secondaires. Plus long à relire."); "Consigne · facultatif"; "Koklo lit l'idée publiée, version 1"; "Koklo propose
  peu, puis vous demande avant d'aller plus loin."; "Annuler", "Lancer". The counts are estimates the agent gives
  from the idea, not fixed numbers.
- The proposal runs in the worker, group by group (agent proportionate, `cadrage-libre`): first the list of groups,
  then each group's features and criteria, each written as soon as ready. The window shows `FinCadrageEcriture`:
  "Koklo écrit l'essentiel · 4 groupes sur 6", "Vous pouvez fermer la fenêtre : Koklo vous prévient quand c'est
  prêt.", "Arrêter", the groups done with a check, the one in progress with a spinner and skeleton lines.
- "Arrêter" keeps what is written and stops the rest. Closing the window does not stop it; a notification says it is
  ready.
- When done: the banner "28 propositions de Koklo à relire · Rien n'est figé tant que l'équipe ne les a pas relues.
  Marie les verra une fois la version soumise.", and Koklo's message in its panel: "C'est fait : 6 groupes, 28
  fonctionnalités et 72 critères, tirés de l'idée publiée. … J'ai laissé de côté …. Je vais plus loin ?" with the
  suggestions "Aller plus loin" and "C'est suffisant".
- Every proposed feature is "À relire · proposée par Koklo"; its sheet offers "Garder" and "Écarter" (see the
  decisions above); "Aller plus loin" proposes the features it left aside, as new proposals.
- "Me poser des questions d'abord": Koklo asks its questions in its panel, then proposes.
- Planned for: the proposals take the current version, editable before or after.
- Costs: the usage is counted like every agent call (KO-206), and a missing key opens the AI key step.

**Acceptance criteria**
- Given a published idea, when Awa launches "L'essentiel", then groups appear one by one with "N groupes sur M", and
  at the end every feature is "À relire".
- Given a proposal running, when Awa presses "Arrêter", then the written groups stay and no other group appears.
- Given a proposal running, when Awa closes the window, then she gets a notification when it is ready.
- Given a proposed feature, when Awa presses "Garder", then it becomes "Écrite"; when she presses "Écarter", then it
  disappears and the counts follow.
- Given no published idea, then "Proposer avec Koklo" says that Koklo needs the published idea, and "Écrire
  moi-même" stays available.
- Given the same operation called over MCP by a local agent, then it runs with the person's permissions and the same
  result (parity).

**States to cover**: no AI key, provider error mid-way (the written groups stay, "Réessayer"), stopped, dark.

**Operations**: `functional.propose` (proposal, permission `functional.write`), `functional.stopProposal`,
`functional.keepProposed`, `functional.dismissProposed` (write).

**Data**: a job table or the existing jobs of the worker for the run and its progress; proposed elements carry
`proposedBy: koklo` and a `toReview` state.

**Out of scope**: the Review app and Koklo beside the review (sprint 5).

---

### KO-406 · Search the features

**Module** `functional` · **Size** S · **Status** In review · **Depends on** KO-404

**Screens**: `FinCadrageRecherche`, `FinCadrageRechercheVide`, `FinCadrageFige` (the field with its `/` key).

**Why**: in 30 to 80 features, the team finds the one it wants by typing a word.

**To build**
- The field "Rechercher une fonctionnalité" in the window header, with the hint key `/` that focuses it.
- Results page "Résultats pour « annul »", "2 fonctionnalités dans 2 groupes", table N°, Fonctionnalité, Groupe,
  Version, État, pagination; the breadcrumb says "Recherche"; the clear button empties the field and goes back.
- Matching ignores case and accents and looks in numbers, titles, summaries and criteria.
- Empty result as on `FinCadrageRechercheVide`.
- The features are also found by the search palette ⌘K (KO-012), with their group.

**Acceptance criteria**
- Given "annul", then F-009 "Annuler depuis l'e-mail" and F-018 "Être remboursée" are found.
- Given "fidélité" with no match, then the empty state shows and offers to clear the search.
- Given the window open, when Awa presses `/`, then the field takes the focus.

**Operations**: `functional.search` (read).

---

### KO-407 · Freeze a deliverable for a version, or set it aside

**Module** `framing`, `functional` · **Size** M · **Status** In review · **Depends on** KO-402, KO-403

**Screens**: `FinCadrageFige`, `FinCadrageEcarte`, `FinCadrageDossierFin`, `FinCadrageBureau`.

**Why**: the team says when a deliverable is done for the version, or that the version does without it.

**To build**
- "Figer pour v0.1.0" in the Functional window, refused while a feature is "À relire" (with a sentence that says how
  many). Frozen: the banner "Le Fonctionnel est figé pour v0.1.0 · Figé le 4 févr. par Awa : 28 fonctionnalités et 72
  critères relus par l'équipe. C'est le seul livrable exigé pour soumettre v0.1.0 à Marie. Une modification passera
  par une nouvelle proposition dans Relecture.", the line "Les autres livrables restent ouverts, dans l'ordre qui vous
  va.", "Rouvrir" and "Voir le cadrage". The groups' state says "Figée" and the edit controls are gone.
- "Rouvrir" (with confirmation) returns the deliverable to open.
- "Pas pour cette version" on any deliverable: a short reason, then `FinCadrageEcarte`: "Pas dans v0.1.0 · Écartée le
  4 févr. par Awa : <reason>. Koklo ne la propose pas pour cette version, et elle ne part pas chez Marie.", "Elle
  pourra revenir dans une version suivante.", "Rétablir" and "Voir le cadrage", and "Elle aurait décrit : …". The left
  bar says "Pas dans v0.1.0".
- The seven deliverables not built yet open a window with "Aperçu": title, what it will describe, and "Pas pour cette
  version".
- The project desktop at the end (`FinCadrageBureau`): the Framing tile says "6 figés", the "À décider" widget lists
  "Soumettre v0.1.0 à Marie" (it opens the Versions app, still to come), the progress strip shows Cadrage with "6
  figés".
- Koklo does not propose a dismissed deliverable for that version, and the frozen Functional spec refuses edits over
  every door (screen, MCP, agent).

**Acceptance criteria**
- Given two features "À relire", when Awa presses "Figer pour v0.1.0", then Koklo refuses with "2 fonctionnalités
  restent à relire".
- Given the Functional spec frozen, when a local agent calls `functional.updateFeature` over MCP, then it is refused
  with the reason.
- Given Architecture set aside with a reason, then the folder says "Pas dans v0.1.0", and "Rétablir" makes it "À
  commencer" again.
- Given the Functional spec frozen, then the folder's Versions line says "À soumettre" and the desktop's "À décider"
  lists "Soumettre v0.1.0 à Marie".

**Operations**: `framing.freeze`, `framing.reopen`, `framing.dismiss`, `framing.restore` (write, permission
`framing.manage`).

**Data**: `version_deliverables`; each change is logged in the activity log.

**Out of scope**: submission to Marie (sprint 6).

---

### KO-408 · Finish the sprint: dark mode, screen comparison and the framing journey

**Module** `e2e`, `framing`, `functional` · **Size** S · **Status** To do · **Depends on** KO-401 to KO-407

**Screens**: `FinCadrageSombre` and every `FinCadrage*` board.

**Why**: the sprint ends with screens that match their boards and a journey that works end to end.

**To build**
- Dark mode of the Functional window with Koklo's panel open (`FinCadrageSombre`).
- Demo states (`e2e/screens/demo-states.ts`) and seed states for every `FinCadrage*` board, and their entries in
  `docs/screens/index.json` moved from `pending` to `compared`, with `drift` regions for the "one window, one block"
  and full-width rules.
- An end-to-end test against the real API: open the folder, write a group and a feature by hand, plan it for v0.2.0,
  search it, freeze the Functional spec, set Architecture aside, back to the desktop.
- Module READMEs list operations and reference screens; roadmap statuses updated.

**Acceptance criteria**
- Given CI, then every `FinCadrage*` board is compared and passes, or reports a declared drift.
- Given CI, then the framing journey passes against the real API.
