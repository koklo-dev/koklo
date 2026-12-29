# Sprint 6 · Versions

**Duration**: one week · **Version**: v0.2.0 · **Goal**: several versions move forward at the same time. The team lists
them, opens a new one, places elements in it, follows one on the desktop and plans a change for a later version without
touching the current one; Marie signs the version she validated, Koklo tags it on the repository, and everyone reads
what changes from one version to the next.

| Ticket | Title | Size |
| --- | --- | --- |
| KO-601 | List the versions and open a new one | M |
| KO-602 | Open any version, and the ideas without a version | M |
| KO-603 | Choose the version the desktop follows | M |
| KO-604 | Plan a change for a later version without touching the current one | L |
| KO-605 | Let Marie sign the version she validated | L |
| KO-606 | Tag the signed version on the repository | M |
| KO-607 | Read the changes of a version, element by element | L |
| KO-608 | Let Marie read what changes in the next version and validate it | M |
| KO-609 | Finish the sprint: dark mode, screen comparison and the versions journey | S |

Order: KO-601, KO-602, KO-603 (the Versions app grows screen by screen), then KO-604 (evolutions, which KO-605 folds at
signature and KO-607 compares), KO-605 before KO-606, KO-607 before KO-608; KO-609 last.

**Decisions taken for this sprint** (reversible, to confirm with Jo):

- KO-1206 (the version badge as a version switcher) is done here, in KO-603, and the "Versions" card of the project
  desktop (`FinParMenu`, `FinParBureauV2`) with it. The other widgets of the desktop stay in KO-1207.
- Renaming a version, changing its goal and deleting an unsigned one (ADR 0003) are operations on the three doors in
  KO-602, without a screen: no board draws them yet. Koklo and a local agent can do it; the screen comes with a board.
- "Générer les tickets" (`FinVersionsSignee`) belongs to the Tickets app (sprint 9): the signed version's card shows
  its text and the tag line, without the button, until then.
- Marie's signature moves the version to "Validée"; it moves to "En construction" when tickets are generated (sprint
  9). The boards drawn after signing show "en construction": until sprint 9 the screens say "validée".
- What a change "touches too" (`FinChangementsF020`: screen, scenario, ticket) and the screens' changes
  (`FinChangementsS11`, Design and Data rows of `FinChangements`) need the Design, Data, Quality and Tickets modules:
  the Changes tab lists the Functional spec only, and each other deliverable joins it through the same Kit contract
  when it exists. `FinChangementsS11` stays pending until sprint 8.
- An answer to Marie's change request can now plan the change: "Mettre dans v0.2.0" writes the evolution of the
  feature for the chosen version (KO-607), and the answer says so.
- The modules stay previewed (`KOKLO_PREVIEW_MODULES`), so `develop` stays releasable as v0.1.0.

---

### KO-601 · List the versions and open a new one

**Module** `versions` · **Size** M · **Status** In review · **Depends on** KO-506

**Screens**: `FinParToutes`, `FinParNouvelle`.

**Why**: a team parks ideas for V2 while V1 is built; it needs to see every version of the project and open one when
it wants, without stopping the others.

**To build**
- The Versions app's sidebar becomes the board's: "Toutes les versions" (icon), then "Versions" with one line per
  version (number, state in words: "en cadrage", "à cadrer" for the ideas state, "chez Marie", "validée", "en
  construction"…), then "Plus tard" with the count of elements without a version ("1 idée", "3 idées"). Every line
  opens (KO-602 builds the pages of the other versions and of "Plus tard").
- "Toutes les versions" (`FinParToutes`): the title, the sentence "Chaque version avance à son rythme. On peut cadrer
  v0.2.0 avant d'avoir fini v0.1.0.", the button "Nouvelle version", and the table Version / Contenu / État / Mise en
  ligne with one row per version and a last row "Plus tard". Contenu says what the version holds ("28 fonctionnalités ·
  6 livrables" once framed, "2 éléments prévus" otherwise, "1 idée sans version" for Plus tard); Mise en ligne says "à
  prévoir" until a date exists. The shared pagination below ("1–4 sur 4"), then the three explanations "Prévu pour",
  "Figer, signer", "Après la signature" with the board's texts.
- "Nouvelle version" opens the dialog of `FinParNouvelle`: "Nouvelle version", "Elle s'ouvre à côté des autres, sans
  rien arrêter", "Numéro" prefilled with Koklo's proposal (the minor after the highest version, "Proposé par Koklo : la
  suite de la dernière version ouverte."), "En une phrase · facultatif" (placeholder "Ce que cette version doit
  apporter"), the note "Ensuite, placez-y des éléments…", "Annuler", "Créer la version". A number already taken or not
  semver says so under the field. Creating opens the new version's page and notifies the team.

**Acceptance criteria**
- Given v0.1.0 and v0.2.0, when Awa opens "Toutes les versions", then the table lists both, then "Plus tard", and the
  dialog proposes v0.3.0.
- Given Awa types "v0.2.0" again, then "Créer la version" is refused with the message under the field.
- Given a Developer (no `versions.manage`), then "Nouvelle version" does not show.

**States to cover**: loading, error, one version only, creating, number taken, dark.

**Operations**: `versions.list` (read; adds the content counts and the Later count), `versions.create` (exists;
`versions.manage`, write), `versions.proposeNumber` or the proposal inside `versions.list`.

**Out of scope**: a planned go-live date (Delivery, sprint 11).

---

### KO-602 · Open any version, and the ideas without a version

**Module** `versions`, `functional` · **Size** M · **Status** In review · **Depends on** KO-601

**Screens**: `FinParV3`, `FinVersionsSuivante`, `FinParPlusTard`.

**Why**: each version is its own basket; the team opens it to see what it holds and where each element comes from.

**To build**
- The page of a version that is not the one handed to Marie (`FinParV3`, `FinVersionsSuivante`): the number as title,
  its state as a chip ("à cadrer", "en cadrage"), the line "Ouverte le 20 février, en même temps que v0.1.0 et v0.2.0.
  Elle part de ce que contiendra v0.2.0." (the goal, when given, takes the line), the card "Elle avance à côté de v0.1.0"
  with "Cadrez ses éléments quand vous voulez…" and "Suivre v0.3.0 sur le bureau" (KO-603), then the table N° /
  Fonctionnalité / Changement / D'où elle vient / État of the elements planned for it: "Nouvelle" or "Modifiée" (an
  evolution, KO-604), where it comes from ("Notée par Awa le 20 févr.", "Gardée pour plus tard dans l'idée…",
  "Demandée par Marie le 8 févr."), its state ("À cadrer", "Figée"). The tabs "Contenu" and "Changements depuis v0.1.0"
  show once a lower version exists (KO-607 fills the second). The closing line "Pour ajouter un élément, ouvrez sa fiche
  et choisissez la version dans « Prévu pour »…".
- The current version's page (KO-506) keeps its card and steps, and gets the same tabs.
- "Plus tard" (`FinParPlusTard`): title, chip "sans version", "Ce qui n'a pas encore de version. Rien ne se perd…", the
  same table with "Sans version" as state.
- A row opens the feature's sheet in the Functional app.
- Operations without a screen (no board yet): `versions.update` (number, title, goal, move from ideas to framing; refused
  once signed) and `versions.delete` (unsigned only; `moveTo` a version or Later; the elements planned for it move in one
  logged transaction).

**Acceptance criteria**
- Given F-031 planned for v0.3.0, when Awa opens v0.3.0, then the table lists F-031 "Nouvelle", "À cadrer".
- Given F-032 without a version, then "Plus tard" lists it and the sidebar says "1 idée".
- Given v0.3.0 deleted with `moveTo` Later, then F-031 is in "Plus tard" and the change is logged.

**States to cover**: empty version, loading, error, dark.

**Operations**: `versions.get` (read, any version), `versions.elements` (read: a version's elements or Later's, with
change kind and origin), `versions.update`, `versions.delete` (`versions.manage`; delete is irreversible).

**Out of scope**: elements of other deliverables (they join with their modules).

---

### KO-603 · Choose the version the desktop follows

**Module** `core/shell`, `versions` · **Size** M · **Status** In review · **Depends on** KO-602 (absorbs KO-1206)

**Screens**: `FinParMenu`, `FinParBureauV2`, `FinParSombre`.

**Why**: several versions move at once, and each person picks the one they work on; the desktop, its apps and new
elements follow it.

**To build**
- The breadcrumb's badge ("v0.1.0 · en construction") opens the menu of `FinParMenu`: "Plusieurs versions avancent en
  même temps. Choisissez celle que suit le bureau.", one line per open version (number, a second line "2 éléments
  prévus" or the planned go-live, its state; a check on the followed one), then "Toutes les versions" and "Nouvelle
  version" (with `versions.manage`).
- Picking a version moves the desktop to it (`FinParBureauV2`): the badge, the project card ("Portail de réservation ·
  v0.2.0", "2 éléments à cadrer", the version's steps, "part de v0.1.0"), "À décider" for that version, the Versions
  tile's line ("v0.2.0 en cadrage"). The choice is per person and per project, kept across sessions.
- The project card's "Versions" box lists the open versions (followed one highlighted) and "Toutes" opens the Versions
  app.
- A new element takes the followed version by default (ADR 0003); "Suivre vX sur le bureau" (KO-602) sets it too.
- Marie's badge never shows a number in a menu: it stays as KO-507 built it.

**Acceptance criteria**
- Given v0.1.0 and v0.2.0 open, when Awa picks v0.2.0 in the badge menu, then the desktop says "2 éléments à cadrer" and
  a feature created next is planned for v0.2.0.
- Given Awa reloads, then the desktop still follows v0.2.0.
- Given Moussa, then his desktop still follows the current version.

**States to cover**: one version (menu without choice), loading, dark (`FinParSombre`).

**Operations**: `versions.follow` (write, `versions.read`: the person's followed version for a project), read in the
desktop's context.

**Out of scope**: the other desktop widgets (KO-1207).

---

### KO-604 · Plan a change for a later version without touching the current one

**Module** `core/db`, `core/platform`, `core/sync`, `functional` · **Size** L · **Status** In review · **Depends on** KO-602

**Screens**: `FinParFicheModif`, `FinParFicheV2`, `FinParGroupe`, `FinParFonctionnelToutes`, `FinParFonctionnelV2`.

**Why**: a signed version never changes; Marie's "le SMS commence par le prénom" must go into v0.2.0 while v0.1.0 stays
as she signed it.

**To build**
- Evolutions (ADR 0003): table `spec_evolutions` (`entity_id`, `version_id`, `data`, `version`, `base_entity_version`,
  `deleted_at`, `updated_at`, `updated_by`, unique `(entity_id, version_id)`), `spec_changes.target_version_id`, and
  `resolveVersion` applying the evolution of the highest version not above V. Written to Git under
  `versions/vX.Y.Z/evolutions/<path>`, read back by sync.
- Writing a feature "for v0.2.0" when it belongs to a lower version writes its evolution; a feature planned for v0.2.0
  itself is written in place. A feature of a signed version can only change through an evolution (the error
  `functional.error.signed` stays for a direct write).
- The feature sheet (`FinParFicheModif`): for a signed version, "Prévu pour" shows the lock and "v0.1.0 est signée : une
  modification part dans une version suivante."; the row "Modification prévue" ("v0.2.0 · Le SMS commence par le prénom
  de la cliente." and "Voir v0.2.0"); "Historique" ("Ajoutée en v0.1.0, modification prévue en v0.2.0"). A button
  "Prévoir une modification" (version picker on the unsigned versions above) opens the sheet in that version, where
  edits write the evolution. `FinParFicheV2` keeps its select for an unsigned version.
- The Functional app read "for a version" (its "Prévu pour" segments, `FinParFonctionnelV2`) shows the resolved content
  of that version (evolutions applied); "Toutes" (`FinParFonctionnelToutes`) shows each feature as its base, and the
  group table's Version column (`FinParGroupe`) says "v0.3.0 · nouvelle" or "v0.1.0 · modifiée en v0.2.0".
- An evolution is logged, synced, and counted in the version's elements (KO-602, "Modifiée").

**Acceptance criteria**
- Given F-020 in signed v0.1.0, when Awa plans its modification in v0.2.0 and edits C2, then v0.1.0 resolves to the old
  C2, v0.2.0 to the new one, and the sheet shows "Modification prévue".
- Given an evolution, then sync writes `versions/v0.2.0/evolutions/…` and a push of that file reads back the same.
- Given a direct write on F-020 (signed), then it is refused.

**States to cover**: loading, error, conflict (two edits of the same evolution), dark.

**Operations**: `functional.writeFeature`/`functional.updateFeature` gain `versionId`; `spec.plan` (exists); a read of
an element at a version (`at`).

**Data**: migration `spec_evolutions`, `spec_changes.target_version_id`, spec format `spec_version: 3`.

**Out of scope**: merging a lower change into higher evolutions with conflict detection (follow-up KO-1212).

---

### KO-605 · Let Marie sign the version she validated

**Module** `versions`, `functional`, `core/platform` · **Size** L · **Status** In review · **Depends on** KO-604, KO-507

**Screens**: `FinMarieToutValide`, `FinMarieSigner`, `FinVersionsSignee`.

**Why**: Marie's signature is the contract: once every group is validated she signs, and the version's content no
longer moves.

**To build**
- When every part Marie receives is validated, her "Ce que fera votre site" shows the green banner of
  `FinMarieToutValide`: "Tout est validé" (", les écrans aussi" only once screens exist), "Signez la version 0.1.0 :
  l'équipe pourra commencer la construction.", and "Signer la version".
- The dialog `FinMarieSigner`: "Signer la version 0.1.0", "Portail de réservation · avec Atelier Lumière", the summary
  table ("Ce que fera votre site · 6 groupes validés, 28 fonctionnalités"; "À quoi il ressemble" only with screens;
  "Pour la version suivante" with what is planned next, left out when nothing is), the checkbox "J'ai lu ce que fera mon
  site et ses écrans. Je valide la version 0.1.0." (without "et ses écrans" until screens exist), the note "Votre
  signature lance la construction…", "Pas encore", "Signer la version" (disabled until the box is checked).
- `versions.approve` (client only, irreversible): refused unless every part is validated and every lower version is
  signed or deleted (`isSignable`). It snapshots the resolved content (`version_entities`) with its fingerprint, moves
  the version to `validated`, folds the next version's evolutions into the working copy for the elements whose base was
  this version (one logged transaction), notifies the team and logs who signed, when and the fingerprint. Then it
  queues the tag (KO-606).
- The team's version page after signing (`FinVersionsSignee`): steps with "signée le 9 févr.", the card "Signée par Marie
  le 9 févr.", "Le contenu de v0.1.0 ne bouge plus. Tout changement passera dans v0.2.0." (the next version's number, or
  "dans une version suivante"), the tag line (KO-606), and "Contenu de v0.1.0" frozen.
- After signing, writing an element of the version is refused (direct), and planning into or out of it too.

**Acceptance criteria**
- Given every group validated, when Marie checks the box and signs, then the version is `validated`, its snapshot and
  fingerprint are stored, and Awa is notified.
- Given v0.2.0 validated while v0.1.0 is not signed, then signing v0.2.0 is refused.
- Given F-020's evolution in v0.2.0, when v0.1.0 is signed, then the working copy of F-020 holds the v0.2.0 content and
  v0.1.0 still resolves to its snapshot.
- Given a team member, then `versions.approve` is refused.

**States to cover**: signing, error, already signed, a group still to validate (no banner), dark.

**Operations**: `versions.approve` (client role, irreversible), `versions.get` (signed state, signer, date).

**Data**: `version_entities` (snapshot), signature columns on `project_versions` or `version_signatures`.

**Out of scope**: generating tickets (sprint 9), withdrawing a signature.

---

### KO-606 · Tag the signed version on the repository

**Module** `apps/worker`, `core/sync`, `versions` · **Size** M · **Status** In review · **Depends on** KO-605

**Screens**: `FinVersionsSignee` (the tag line).

**Why**: the repository keeps the proof of what Marie signed, and the coding agent will build from that exact commit.

**To build**
- A worker job `version-tag` (ADR 0002): wait until sync has committed every change up to the signature, write
  `versions/vX.Y.Z/content.yaml` (kind, id, fingerprint of each element, global fingerprint, signer, date) and update
  `versions.yaml`, then set the annotated tag `spec-vX.Y.Z` and publish a GitHub release with the client summary.
  Idempotent; retried with backoff.
- The version page's line: "Version signée : Koklo a posé le repère `spec-v0.1.0` sur le dépôt. Les tickets seront reliés
  à ce contenu." once set; "Version signée · repère en attente" while GitHub is unreachable.
- A `spec-v*` tag set by hand is reported in the version page, never imported.

**Acceptance criteria**
- Given a signed version and a reachable GitHub (fake in tests), then the job writes `content.yaml`, sets `spec-v0.1.0`
  on the commit that holds it and the page shows the line.
- Given GitHub down, then the page says the tag is pending and the job retries.

**States to cover**: pending, set, failed after retries.

**Operations**: `versions.get` (tag state); no new door (Koklo only sets a tag).

**Out of scope**: code-side tags (release-please, sprint 11).

---

### KO-607 · Read the changes of a version, element by element

**Module** `versions`, `functional`, `core/kit` · **Size** L · **Status** In review · **Depends on** KO-604, KO-602

**Screens**: `FinChangements`, `FinChangementsF020`.

**Why**: before submitting v0.2.0, the team reads exactly what changes from v0.1.0, and Marie's requests become planned
changes.

**To build**
- `versions.diff({ from, to })`: the diff of two resolved versions (new, modified with the fields and criteria that
  changed, retired), signed (snapshot) or not. A Kit contract by which a deliverable module gives its part of the diff;
  only Functional takes part in this sprint.
- The tab "Changements depuis v0.1.0" (`FinChangements`): the summary "8 changements dans 4 livrables : 4 nouveaux, 4
  modifiés, aucun retiré. v0.1.0 reste en ligne telle quelle." (the last sentence by the lower version's state), the
  table Livrable › groupe / N° / Élément / Changement / Ce qui change ("3 critères", "1 critère sur 3"), "Nouveau"
  green, "Modifié" orange, "Retiré"; pagination.
- A row opens the before/after (`FinChangementsF020`): back button, "F-020 · Recevoir un rappel par SMS la veille",
  "Fonctionnel › Rappels · demandée par Marie le 8 févr.", "Modifié"; two columns "Dans v0.1.0 · en ligne" and "Dans
  v0.2.0 · en cadrage" with the criteria, the removed line struck on red, the new one bold on green; "Ce que ce
  changement touche aussi" lists only what exists (none in this sprint: the block is left out).
- Marie's change request answered from "Chez Marie" (KO-508) offers "Mettre dans v0.2.0" (the unsigned versions above,
  or "Nouvelle version"): it writes an evolution of the group's feature, or a new feature, for that version, links it to
  the request ("demandée par Marie le 8 févr."), and the answer says "On l'ajoute à la version suivante…".

**Acceptance criteria**
- Given F-029 new and F-020's C2 changed in v0.2.0, then the tab lists 2 changes, "1 nouveau, 1 modifié", and F-020's
  page strikes the old C2 and shows the new one.
- Given a request on "Rappels", when Awa answers with "Mettre dans v0.2.0", then v0.2.0 lists the change "Demandée par
  Marie le 8 févr.".
- Given v0.1.0 alone, then the tab does not show.

**States to cover**: no change, loading, error, dark.

**Operations**: `versions.diff` (read, `versions.read`; MCP and Koklo), `functional.answerChange` gains `planIn`.

**Out of scope**: the other deliverables' changes and `FinChangementsS11` (they join with their modules).

---

### KO-608 · Let Marie read what changes in the next version and validate it

**Module** `functional`, `versions` · **Size** M · **Status** In review · **Depends on** KO-607

**Screens**: `FinMarieCeQuiChange`, `FinMarieCeQuiChangeBureau`.

**Why**: once her site is live, Marie validates only what changes in the next version, in her words, not the whole
spec again.

**To build**
- When a version is handed to Marie after a signed one, her project window gets "Ce qui change" (count of what waits
  for her) above her groups: "3 changements dans la prochaine version. 1 validé, 2 attendent votre avis.", the reassurance
  "Votre site en ligne ne bouge pas…", and one card per change: "Nouveau" / "Modifié", a title and a sentence in her
  words (the feature's title and summary; a modification shows the new text), where it is ("Votre demande du 8 févr. ·
  dans Rappels", "Un nouveau groupe"), a link "Voir dans Rappels", and its state "À valider" / "Validé". She validates
  a change or asks for one, as for a group (KO-507, KO-508).
- Her desktop (`FinMarieCeQuiChangeBureau`): the lead "Votre site est en ligne. La version 0.2.0 se prépare : …", the
  steps "Votre idée · version 0.1.0 en ligne", "Préparation · de la version 0.2.0", and "Ce qui attend votre avis" with
  "Ce qui change dans la prochaine version · 2 changements attendent votre avis" and "Voir". Her badge says "v0.2.0 · en
  préparation" before submission. "Votre site" and its figures stay for sprint 11.
- Element validations carry over: an element validated in v0.1.0 and unchanged stays validated (ADR 0003).

**Acceptance criteria**
- Given v0.1.0 signed and v0.2.0 submitted with 3 changes, then Marie's window lists 3 cards and the unchanged groups
  stay "validé".
- Given she validates the 2 waiting changes, then the signing banner of KO-605 shows for v0.2.0.

**States to cover**: none waiting, loading, error, dark (`FinMarieCeQuiChangeSombre`).

**Operations**: `functional.clientChanges` (read, client), validation reuses `functional.validate` on a feature.

**Out of scope**: "Votre site" (sprint 11).

---

### KO-609 · Finish the sprint: dark mode, screen comparison and the versions journey

**Module** `e2e`, `versions`, `functional`, `review` · **Size** S · **Status** To do · **Depends on** KO-601 to KO-608

**Screens**: every board of this sprint, plus `FinParRelecture`, `FinParMarieGroupe` and `FinParMarieSombre` (built in
sprint 5, compared here).

**Why**: the sprint ends with screens that match their boards and a journey that works end to end.

**To build**
- Every board of this sprint compared by CI (`docs/screens/index.json`), with a demo state each; the remaining
  differences are drifts with a follow-up ticket.
- An end-to-end journey against the real API: Awa opens v0.2.0, plans F-020's modification in it, Marie signs v0.1.0,
  the tag job runs on a fake GitHub, the Changes tab lists F-020, v0.2.0 is submitted and Marie validates its change.
- The roadmap's states updated.

**Acceptance criteria**
- Given CI, then every board of the sprint is compared or declared as a drift with its ticket, and the journey passes.
