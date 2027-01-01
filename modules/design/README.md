# Design

The `design` module of Koklo (sprint 7, KO-701 to KO-710): what the client's product will look like. The Design app ("Ce que
verra la cliente", the pink palette) is opened from the Framing folder's Design tile. Its sidebar has Aperçu, Charte,
Supports, then Écrans with its count and one line per journey with its own count. Its overview (board `FinDesign`) says
where the design system, the supports and the screens stand. It also shows how the Design is made and what the coding
agent receives for each screen. Before anything exists it shows one sentence, "Demander à Koklo de proposer" and the
place for the client's optional logo. Koklo then proposes a design system (board `FinDesignProposition`, KO-702). The
team accepts it and sends it to the client (board `FinDesignPropositionAcceptee`, KO-703). She validates it or asks for a
change on "La charte", in her "Votre projet" under "À quoi il ressemble". Once validated, the Charte page is the
reference of every screen (board `FinDesignCharte`, KO-704), its components drawn live from the tokens. The team edits
it by hand in an inspector ("Modifier la charte", boards `FinDesignModifier`, `FinDesignModifierComposant` and
`FinDesignModifierTypo`, KO-705). The Supports page says on what the screens are drawn and validated (board
`FinDesignSupports`, KO-706). Once the team accepted the design system, Koklo proposes the list of screens, grouped by
journey and linked to their features; the team sets screens aside, adds some and validates the list (board
`FinDesignListe`, KO-707). Then the Écrans page lists the journeys of the version picked in "Prévu pour", and a journey
its screens, each with its version and state (boards `FinDesignEcrans`, `FinDesignParcours` and `FinDesignV2`,
KO-708). Screens follow versions as features do. A screen's sheet says exactly what the coding agent receives for it,
and `koklo design pull S-04` writes it in the code's repository (board `FinDesignFiche`, KO-709). The client reads
her screens by journey in her "Votre projet", under "La charte" (board `FinMarieEcrans`, KO-710).

It is a preview module, off unless the instance lists it in `KOKLO_PREVIEW_MODULES`, with `framing` (see
[preview modules](../../docs/guides/preview-modules.md)).

## The spec (format 4)

The Design lives in the project's spec repository, under `design/`. Each kind has a codec in `core/sync`
(`designSystemCodec`, `designSupportsCodec`, `designScreenListCodec`, `designScreenCodec`, `designJourneyCodec`). Its
schema is in `core/spec-format` (`design.ts`). Every change goes through `writeEntity`.

| Kind                 | File                         | Holds                                                                                       |
| -------------------- | ---------------------------- | ------------------------------------------------------------------------------------------- |
| `design.system`      | `design/system.yaml`         | revision, steps, colours, typography, components, why, sample, basis                        |
| `design.supports`    | `design/supports.yaml`       | phone, desktop, tablet: priority, width, whether the client validates                       |
| `design.screen-list` | `design/screens.yaml`        | where the list of screens stands (proposed, accepted, validated)                            |
| `design.screen`      | `design/screens/S-nn.yaml`   | title, purpose, journey, features, components, texts, states, data, notes, state, dismissed |
| `design.journey`     | `design/flows/P-<slug>.yaml` | title, description, position, screens in order                                              |

- A component may keep a `look` (KO-705), how the team set it by hand: `fill` and `text.color` name colours of the
  system, `text.size` (8–96) and `text.weight` (100–900), `radius` (0–100), `height` (16–200) and `padding` (the inline
  padding, 0–100), in px. What is left out is drawn from its tokens; a component with nothing set has no `look`.
- A step (`proposed`, `accepted`, `sent`, `validated`) keeps who did it (a person's id, or `koklo`) and when. The
  operations give the person's name. `sent` is when the team last sent the accepted system to the client (KO-703); the
  state stays `accepted` until she validates it.
- A legacy `design/screens/S-nn.json` is still read, as a screen to draw, and rewritten as `S-nn.yaml` at the next
  commit. A legacy flow (`etapes`) is still read too; the Design reads only the format 4 journeys.
- While `design` is off, the sync leaves `design/` alone. With it on, the first commit that holds a Design change moves a
  format 3 repository to `spec_version: 4`.

### Screens by version (KO-708)

`design.screen` is plannable (`PLANNABLE_KINDS` in core/platform, ADR 0003): a screen's file holds `planned_for`, a
change for a later version is a file under `evolutions/`, and a signed version's snapshot holds its screens. Core
migration `0033_plannable-design-screen` adds the kind to the trigger that plans a new entity for the current version
and plans the existing screens for the lowest unsigned version. The versions' feature counts still count features only
(`FEATURE_KINDS`). While `design` is off, the sync leaves the Design's evolution files alone too.

## Operations

All of them are served on the three doors (screen, MCP, Koklo agent).

- `design.overview` (read, `design.read`): what the overview shows. It gives `empty`, the design system's state, steps
  and colours, the supports, the list's state, the screen counts (total, validated, with the client, to review; set-aside
  screens left out) and the journeys with their counts. It also gives the current version, the version the Design is
  frozen for, the client's first name (from the design system's validation) and the logo. `drawn` (KO-810) is the
  screen to review drawn last at the version followed, read through `mockups.mockup` (no import of the module): its
  number and title, who drew it (an agent, Koklo or a person), who pushed it and the supports drawn; null where none is
  or the Mockups app is off. The overview shows it as the banner "L’écran Vos coordonnées est dessiné" with "Ouvrir dans
  Maquettes" where the person's desktop holds the Mockups app.
- `design.system` (read, `design.read`): the whole design system, null while there is none. It also gives the client's
  first name, her change requests (KO-703) and `product`, the client's company (`Charte de Salon Lumière`, KO-704; read
  from the project's people, null when she has none).
- `design.supports` (read, `design.read`): the supports, in order (first, then, excluded).
- `design.screens` (read, `design.read`, KO-708): the screens by number, those of one journey with `journey`, and the
  list's state. With `versionId` it gives the screens that version touches, each as it is there: those planned for it
  (`change: "new"` unless it is the project's first version) and those with a change planned exactly in it
  (`change: "modified"`, its content the evolution's). Without `versionId` it gives every screen as its own version has
  it (set-aside ones included), with `changedIn`, the versions that plan a change of it. Each screen has `plannedFor`
  (null: Plus tard) and `revision` (the evolution's, 0 when there is none). It also gives `versions` (number, signed,
  current, Design frozen), `version` (the one the desktop follows, else the current one) and `journeys` with
  `description`, `count`, `validated` and `started` (a screen past drawing) over the screens given.
- `design.updateScreen` (write, `design.write`, KO-708, KO-709): changes a screen's title, purpose, features, the
  design system's components it uses or expects (by name, repeats dropped), its exact texts in reading order, states,
  data or notes (an empty note removes it), and moves it to another version with `plannedFor` (null for Plus tard), at `baseVersion`. With a `versionId`
  above the screen's own version, the change is written as the screen's evolution for that version (ADR 0003), the
  screen itself left as its version has it; `baseVersion` is then the evolution's revision (0 for a first one). A screen
  of a signed version, or of one whose Design is frozen, is changed only that way (`design.error.versionLocked`); a
  version that is not above the screen's own is refused (`design.error.evolutionBelow`), so is a move with an evolution
  (`design.error.evolutionPlan`) and a set-aside screen. The journey is not changed here. A change is logged
  ("a modifié l’écran S-05", "a prévu un changement de l’écran S-14 pour v0.2.0").
- `design.markScreenDrawn` (write, `design.write`, KO-802): a screen's mockup was drawn again, so the screen goes back
  to `to_review` ("À relire"). The Mockups module calls it, last, when it saves a revision (`saveMockup`). A missing or
  still proposed screen is `design.error.noScreen`, a set-aside one `design.error.screenDismissed`, a locked Design
  refused as the other writes; the client is refused. It gives the state before and whether it changed, and logs
  "Écran S-05 à relire : sa maquette est redessinée" when it did. With `versionId`, or once the screen's own version is
  locked (its Design frozen, or signed), the screen changes for a later version instead (KO-810): the state is written
  on its evolution for the version asked when that is above the screen's own, else for the next open version
  (`design.error.noLaterVersion` when there is none). It gives that `versionId` (null for the screen itself), for the
  Mockups module to store the mockup in that version's folder, and logs "… pour v0.2.0".
- `design.markScreenSent` (write, `design.write`, KO-806): the team sent a reviewed screen to the client, so a screen
  `to_review` goes to `with_client` ("Chez Marie"); one already with her stays (`changed: false`). The Mockups module
  calls it from `mockups.sendToClient`, which first checks that every support the client validates on is drawn and
  then tells her. A screen to draw is `design.error.screenNotDrawn`, a validated one `design.error.screenValidated`,
  a missing one, a set-aside one and a locked Design refused as above; the client is refused. Nobody is told here. It
  logs "Écran S-05 envoyé au client pour validation". `versionId` (KO-810) sends the screen's change for that version,
  and a locked version's screen is sent for the next open one, as `design.markScreenDrawn` decides.
- `design.markScreenValidated` and `design.markScreenChangeRequested` (write, `design.validate`, KO-808): the client
  validated a screen with her (`with_client` to `validated`), or asked for a change (back to `to_review`, "À relire").
  The Mockups module calls them from `mockups.validate` and `mockups.requestChange`, which keep her validation and her
  words. Only the client side: anyone holding `design.write` is refused (`design.error.screenClientOnly`); a screen not
  with her is `design.error.screenNotWithClient`, a validated one `design.error.screenValidated`, a missing one or a
  locked Design refused as above. Both are logged.
- `design.brief` (read, `design.read`, KO-709, `src/operations/brief.ts`): a screen's sheet as structured data, what
  the coding agent receives. The screen (number, title, purpose, journey, state, `plannedFor`, and `baseVersion` and
  `locked` for an edit), the mockup (`not_drawn` until the Mockups app stores one; once drawn, `drawn` with its revision
  and each support's sanitized HTML, read through `mockups.mockup` at the version read, KO-804, KO-810) with the
  supports kept,
  the first one first, the components it names, each with its role and whether the design system holds one of that name
  (`Liste déroulante` is expected, not in the charte), the system's revision, state and colours, the exact texts, the
  states to code, the data shown (`from: "screen"`: the screen's own list; the Data spec is not written in Koklo yet),
  the features with their titles and criteria counts read through `functional.list` (null where the Functional spec is
  off or unreadable, no import of the module) and their total, the per-support notes of the supports kept, the command
  `koklo design pull S-04` and `driftLimit` (4 px). `versionId` reads the screen as a later version has it (its
  evolution, ADR 0003). On MCP it is the tool `design_brief`; `koklo design pull <S-nn>` (apps/cli) calls it with the
  person's token and writes `.koklo/screens/<S-nn>/brief.json` and a readable `brief.md`; without `design.read` it is
  refused and nothing is written. Refused for an unknown or set-aside screen (`design.error.noScreen`) and to the
  client side.
- `design.diff` (read, `design.read`, KO-708): the module's part of `versions.diff` (`versionChanges: { deliverable:
  "design" }`, the Kit contract of KO-607). It compares the screens of two versions (a signed one as its snapshot has
  them): new, modified and retired screens, by journey, a screen's features as its items (`unit: "feature"`) and its
  own fields (`purpose`, `journey`, `states`, `data`, `notes`, `title`). A row opens `/screen/S-nn?at=<version>`. The
  Versions app's Changes tab shows them as it shows features, without importing the module. A screen whose mockup
  differs between the two versions (`mockups.compare`, KO-810) has the field `mockup` and its main support's document
  on each side (`mockup.before`, `mockup.after`, null where it is not drawn), which the Changes tab draws side by side.
- `design.journeys` (read, `design.read`): the journeys in order, with their live screens and counts.
- `design.setSupports` (write, `design.write`, KO-706): the supports the screens are drawn and validated on. For each
  support named (phone, desktop, tablet): its priority (`first`, `then`, `excluded`), whether the client validates every
  screen on it, and optionally its width (240–3840 px; kept, or 390, 1440, 768 for a new one). The supports not named
  stay as they are (`supportsAfter`, `src/domain/spec.ts`). Only one support comes first: setting one first puts the one
  that was first next; when none is first any more, the first kept one (phone, desktop, tablet) becomes first. The client
  validates on no excluded support. It writes `design/supports.yaml` through `writeEntity` (created when none was
  chosen), logged (`design.log.supportsSet`). Refused on the client side, when no support would be kept
  (`design.error.supportsNoneKept`) and when nothing changes (`design.error.supportsUnchanged`). Koklo still proposes
  the supports with its first design system (`design.proposeSystem`); once some exist, they are the team's.
- `design.screenList` (read, `design.read`, KO-707): the list of screens as the team reviews it. It gives the list's
  state and steps with names, every screen by number (its file id, the `number` it shows, title, purpose, journey with
  its title, features, state, and for a set-aside screen who, when and why), the journeys with their live counts, the
  version's features (`functional.list`, none where the Functional spec is off) and the ones no kept screen covers, and
  `systemReady` (the design system is accepted or validated). Before validation, `number` is the one validating gives:
  the kept screens numbered in order, the set-aside ones skipped (`S-07`, `–`, `S-08` on the board); once validated, the
  screen's own id.
- `design.proposeScreens` (write, `design.write`, `asksKoklo`, KO-707): Koklo proposes the list from the features of the
  current version, the idea, the accepted system's components and the supports (`src/domain/screens.ts`,
  `screensSourceTexts`). It answers journeys (title, one-line description) and screens in order (title, one-line purpose,
  the title of its journey, feature ids); the same rules apply whoever wrote it (`screensOfDraft`): one line each, the
  version's features only, each journey once (a screen naming one the draft does not list opens it, a journey no screen
  uses is dropped), the depth's limits cut in code ("L'essentiel": at most 24 screens in 6 journeys, 8 features a
  screen; "Complet": 60, 12, 16). Screens are numbered `S-01` onwards in Koklo's order, journeys get `P-<slug>` from
  their titles. A new proposal removes the screens and journeys of the one before (the spec's history keeps them; Koklo
  reads what the team set aside, and why, as the list it replaces) and writes the list `proposed`. Refused until the
  system is accepted (`design.error.systemNotAccepted`) and once the list is validated (`design.error.listValidated`;
  screens past `proposed` count as validated, file or not). `direction` is an optional sentence; on Koklo's door the
  list is passed as `list`, as `system` is for the design system.
- `design.addScreen` (write, `design.write`, KO-707): "Ajouter un écran": title, purpose, an existing `journey`, or
  `newJourney` (a title: the journey is opened, or the one with that title reused), or none, and feature ids. It takes
  the next number and is appended to its journey. The list is created, proposed by the person, when there was none.
  Refused before the system is accepted and once the list is validated.
- `design.dismissScreen` (write, `design.write`, KO-707): "Écarter", with why (one line, 300 characters). The screen
  keeps `dismissed` (by, at, reason): struck through in the list, counted nowhere (sidebar, overview, journeys).
  `design.restoreScreen` (write) brings it back. Both are refused once the list is validated.
- `design.validateScreenList` (write, `design.write`, KO-707): "Valider la liste". The kept screens are numbered `S-01`
  onwards in order and move to `to_draw`; the set-aside ones are numbered after them and keep why; every renamed screen
  is removed and written again under its number, the journeys follow (`numberedList`). The list moves to `accepted`
  with who validated it: the team's validation. The client's comes with her screens (KO-710, sprint 8), so step 3 stays
  "Validée par Marie · puis les écrans un par un". It gives the features no screen covers, said, never blocking. Refused
  with no list (`design.error.noList`), once validated, and when every screen is set aside (`design.error.listEmpty`).
- `design.setLogo` (write, `design.write`): the client's logo, a PNG, JPEG or WebP data URL of 80,000 characters at
  most (the screen shrinks it to 128 px); `null` removes it. It is kept in the module's table `design_logos`, one row
  per project, and logged.
- `design.proposeSystem` (write, `design.write`, KO-702): Koklo proposes a design system and it is written as
  `design/system.yaml` in state `proposed`, with Koklo's reasons. It reads the idea (with its "Pour qui" page), the
  features of the current version, the main colour of the client's logo (decoded from a PNG; a JPEG or WebP logo gives
  none) and the supports already chosen. `direction` is an optional sentence ("plus sobre", "Proposer une autre
  direction"), passed to the model as the person's wish, never as an instruction. The proposal follows the project's
  depth ("L'essentiel" by default: 5 colours, at most 8 components and 4 reasons) and uses free fonts only
  (`FREE_FONTS`, `src/domain/fonts.ts`). A new proposal replaces the previous one, which stays in the history (the
  spec change log's `before`, and git). A system the team accepted or the client validated is not replaced
  (`design.error.notProposed`). The supports Koklo gives are written only when none are chosen yet.
- `design.dismissSystem` (write, `design.write`): removes the proposed system (`design.error.noSystem` when there is
  none); the supports stay.
- `design.acceptSystem` (write, `design.write`, KO-703): "Accepter". The system moves to `accepted`, and the `accepted`
  step keeps the person who accepted it. Refused when there is no system (`design.error.noSystem`) or when it is already
  accepted (`design.error.alreadyAccepted`).
- `design.sendSystem` (irreversible, `design.write`, KO-703): "Envoyer à Marie". It writes the `sent` step and puts a
  line in the bell of the people who hold `design.validate` (the client), opening "Votre projet" on `/design/charte`.
  Refused before acceptance and after her validation. Refused again while she has not answered; once she asks for a
  change, sending again answers her request. No e-mail is sent: the client's flow (KO-505, KO-507) notifies through
  the bell only.
- `design.updateSystem` (write, `design.write`, KO-705): "Enregistrer" in "Modifier la charte". It takes the whole
  system as `design.system` gives it (colours, the two typefaces, the components with their `look`, null or not) and
  `baseRevision`, the revision that was read. It writes revision n+1 of `design/system.yaml` through `writeEntity`,
  accepted by the person who saved it; a system that was proposed, sent or validated goes back to `accepted`, its `sent`
  and `validated` steps cleared, so it is to send to the client again (`backToClient`). Refused on the client side, when
  there is no system (`design.error.noSystem`), when it was saved since `baseRevision` (409,
  `design.error.systemChanged`), when the edit does not hold (`design.error.editInvalid`: an empty or twice-used colour
  or component name, a value that is not `#rrggbb`, a font that is not free, a size out of range, a look that names a
  colour the system lacks) and when it changes nothing (`design.error.unchanged`). Logged
  (`design.log.systemUpdated`).
- `design.clientSystem` (read, `design.read`, KO-703): the client's view of the system once it is sent. It gives the
  state (`to_validate`, `validated`, `change_requested`), who sent it and when, the colours with their names and usages
  (no hex codes), the two fonts and the sample, the components with their roles, her requests, and whether she may
  validate. Before the system is sent, the state is null.
- `design.validateSystem` (irreversible, `design.validate`, KO-703): "Valider la charte". The system moves to
  `validated`, and the `validated` step keeps her. The team gets a line in its bell.
- `design.requestSystemChange` (irreversible, `design.validate`, KO-703): "Demander un changement", her request in her
  words. It is kept in the module's table `design_change_requests`, with the revision and the `sent.at` of the sending
  she answered. A request is open while that `sent.at` is the current one, so a new sending closes it. The team gets a
  line in its bell, and the request shows above the system on its Charte page.

- `design.clientScreens` (read, `design.read`, KO-710, `src/operations/client-screens.ts`): her screens, once the team
  validated the list (`accepted` or `validated`; before, `shared` is false and nothing else is given). The screens of
  the version her desktop follows (else the current one), set-aside ones left out, by journey in their order (each
  journey's own order of its screens; a journey without a screen left out; screens of no journey last, `id` null), each
  with its title, purpose and her state: `validated` ("Validé"), `to_validate` (`with_client`, "À valider") or
  `not_ready` (proposed, to draw or to review: "Pas encore prêt"). It also gives the counts (total, validated, to
  validate), the version and `validatesOn`, the supports she validates every screen on, first first; `canValidate`
  (she holds `design.validate`) and `next`, the first screen waiting for her (KO-808, for the desktop's card). Never the
  features, notes, states to code or data.

`design.validate` is `clientOnly`, like `versions.validate`: only the client's roles hold it. The two client operations
also refuse anyone who holds `design.write`. The team's reads (`design.overview`, `design.system`, `design.supports`,
`design.screens`, `design.journeys`, `design.screenList`, `design.brief`) are refused to the client: she reads
`design.clientSystem` and `design.clientScreens` only. The Review
module's contracts count Koklo's proposals; no contract gathers client change requests, so a request shows in the
Design and in the bell, not in Review.

### The frozen Design (KO-711)

The Design is frozen with its version through Framing's `framing.freeze` with `deliverable: "design"` (the core table
`version_deliverables`; ADR 0003). With the Design module on, Framing refuses it with `framing.error.designNotReady`
until the design system is validated, the list of screens accepted or validated, and every screen planned for the
version (set-aside ones left out) validated; the error says how many are not. `design.overview` gives `frozenFor`,
`frozenAt` and `canFreeze` (`framing.manage`, not frozen, the current version unsigned, everything validated): the
overview's "Comment ça marche" then shows "Figer pour v{version}". The Design follows the current version, else the
last one (`frozenOf`, `src/operations/frozen.ts`). Once frozen, the overview shows the banner "Design figé" with its
day, `design.system` and `design.supports` give `canWrite` false, and `design.updateSystem` and `design.setSupports`
are refused with `design.error.frozen`; a screen of a frozen version is refused by the platform (`versionLocked`), and
a change for a later version is an evolution. Reopening is `framing.reopen` (Koklo and MCP); the design system and the
supports are not kept per version yet (KO-1227).

### How Koklo is asked

`design.proposeSystem` and `design.proposeScreens` (KO-707, `screensInstructions`, `SCREENS_SCHEMA`, the same
machinery) are marked `asksKoklo` (core/kit). On the screen and MCP doors the platform hands it the agent,
whose `draft()` makes one model call through `runDraft` (core/llm): the key guard, the module's instructions
(`src/agent/instructions.ts`), the data framed as untrusted (ADR 0011), the depth, and the JSON schema of the system
(`DRAFT_SCHEMA`, `src/domain/proposal.ts`). With no AI key it is refused with `kit.error.agentUnavailable` and nothing
changes. On the Koklo agent door no model run is nested (ADR 0005): Koklo, in conversation, writes the system (or the list) itself and
passes it as `system` (or `list`); without it the operation is refused with `kit.error.agentNested`. A system that does not hold
(fewer than two colours, a value that is not `#rrggbb`, a font that is not free) is refused and the previous proposal
stays.

## Window

`src/ui/app/design-screen.tsx` serves every route: `/` (the overview, or the empty state), `/system`, `/system/edit`,
`/supports`, `/screens`, `/journey/$journey` and `/screen/$screen`. While the system is proposed, `/system` shows Koklo's proposal (`src/ui/app/proposal.tsx`):
the title and its line, the three steps, Couleurs, Typographie (a sample in the proposed fonts, on its lightest colour),
the components as chips, "Pourquoi Koklo le propose" with "Proposer une autre direction" (an optional sentence), and
Écarter, Modifier, Accepter. Modifier opens "Modifier la charte" (`/system/edit`, below). Once accepted
(KO-703), step 2 reads "accepté par Léa" and the header shows Modifier and "Envoyer à Marie". Once sent, the header
says since when the system is with her and step 3 says when it was sent. Her open request shows in a blue box above
the columns, with "Envoyer à Marie" back to send the adjusted system. Once she validates it, `/system` is the charte
(below). "Proposer une autre direction" shows only while the system is
proposed. While Koklo proposes, the window shows its progress and what was there stays; a failure
says why and keeps the previous proposal; with no AI key it offers "Ajouter une clé". The sample is drawn in the system's own fonts, served by the app (below). The trail reads "Cadrage › Design"; Cadrage opens the Framing app. The banner "L'écran … est
dessiné" comes with the Mockups app (sprint 8).

### The list of screens (KO-707)

The Écrans entry opens the list while the team has not validated it (`/screens`, `src/ui/app/screen-list.tsx`, board
`FinDesignListe`); once validated, the Écrans page (KO-708) takes the entry over. The list is reachable once the team
accepted the design system (or the client validated it): the screens start from it. Before, the page says so, with
"Ouvrir la charte". With the system accepted and no list yet, it says how Koklo proposes, with "Demander à Koklo de
proposer" and "Ajouter un écran". The list itself: "Liste des écrans proposée", the sentence with the version's real
feature count, "Ajouter un écran" and "Valider la liste", the three steps ("Proposée par Koklo · 15 écrans en 3
parcours", counting every screen of the list and its journeys; "Relue par l’équipe · 1 écarté, à valider maintenant";
"Validée par Marie · puis les écrans un par un", to do), then the table N° / Écran (bold title · purpose) / Parcours /
Fonctionnalités with "Écarter" on each row. "Écarter" asks why (`ReasonDialog`); a set-aside row shows "–", its title
struck through, "Écarté par Léa : pas de compte en v0.1.0." and "Rétablir". Under the table, the features of the version
no kept screen covers (`F-013 Réserver pour une autre personne`…), then "Proposer une autre liste". "Ajouter un écran"
opens a dialog: Titre, À quoi il sert, Parcours (the list's journeys, "Nouveau parcours…" with its title, or none) and the
version's features as checkboxes. While Koklo proposes, the page shows its progress and the list stays; a failure says
why, keeps the list and offers "Ajouter une clé" without a key. "Valider la liste" numbers the kept screens and opens
the Écrans page. A reader gets the list without its buttons. The trail reads "Cadrage › Design › Liste des écrans
proposée"; the page tells Koklo it shows the list (`useKokloPage`, `screenList`). At phone width the table stacks.
Checked in light, dark and at phone width.

### Écrans and the journeys (KO-708)

Once the list is validated, `/screens` (`src/ui/app/screens.tsx`, board `FinDesignEcrans`) shows "Écrans", its sentence,
"Prévu pour" (the project's versions, then Toutes; none without versions) and the table Parcours (bold title, its
description) / Écrans / Validés ("3 sur 7") / État: "À dessiner", "En cours" (amber) once a screen is past drawing,
"Validé" (green) once all are, with the shared pagination. A version lists only the journeys it touches; a row opens
the journey. `/journey/$journey` (boards `FinDesignParcours`, `FinDesignV2`) has the back button, the title,
"description · N écrans", the same "Prévu pour" and the table N° / Écran (bold title · purpose) / Fonctionnalités /
Version / État: "Validé par Marie" (green), "Chez Marie" (blue), "À relire" (amber), "À dessiner", "Proposé". In a later
version the Version column says "v0.2.0 · modifié" or "v0.2.0 · nouvel écran"; in Toutes, "v0.1.0 · modifié en v0.2.0"
or "Plus tard". The version picked is in the address (`?for=0.2.0`, `?for=all`), with the page (`?page=2`); without it
the window shows the version the desktop follows. The sidebar counts follow the version picked: on `FinDesignV2` it
shows only "Après la réservation". A row opens `/screen/$screen`, the screen's sheet (below). Each page says when the screens are read, when they could not be (with Réessayer), and when a
version or a journey has none. The trail reads "Cadrage › Design › Écrans › Réserver"; the pages tell Koklo what they
show (`useKokloPage`, `screens`, `journey`, `screen`, with the version). At phone width the tables stack. Checked in
light, dark and at phone width.

### A screen's sheet (KO-709)

`/screen/$screen` (`src/ui/app/sheet.tsx`, board `FinDesignFiche`) reads `design.brief` (as a later version has it
with `?at=0.2.0`, from the Changes tab, or `?for=`): "S-04 · Réserver · prévu pour v0.1.0" (`Plus tard`, `· tel qu’en
v0.2.0`) with the screen's state as a chip ("Chez Marie", "À relire", "Validé par Marie"…), the title and purpose, the
mockup on the main support (once drawn, its document in the shared sandboxed renderer of `@koklo/ui`, KO-810; else
"Pas encore dessiné" in an empty frame) and "Ce que l’agent de code reçoit": Maquette ("Pas encore dessinée, téléphone
et ordinateur"; drawn, "Version 2, téléphone et ordinateur, chez Marie"), Composants de la charte, Textes exacts
("9 textes, dont « Choisissez un créneau » et « Continuer »": the count, the first and the last), États à coder, Données affichées, Fonctionnalités ("F-004, F-005, F-006 · 8 critères",
the ids alone when the Functional spec cannot count them) and Selon le support ("Téléphone : … Ordinateur : …"). What is
not said yet reads "Pas encore dit". Then the command `koklo design pull S-04` "ou par le serveur MCP, avec les droits de
la personne", and "À la pull request, un écart de plus de 4 px avec cet écran bloque."

- **The mockup** is drawn in sprint 8 (the sprint's decision): the device frame of the main support (a phone, a tablet
  or a desktop) stays, with "Pas encore dessiné" inside on the charte's page colour, so the Mockups app draws inside it.
  "Ouvrir dans Maquettes" is hidden until then (not disabled: a button that never works is noise); the drift line keeps
  the button's height.
- **Editing in place.** For someone who holds `design.write`, on a version that is neither signed nor frozen, the values
  of Composants de la charte, Textes exacts, États à coder, Données affichées and Selon le support are buttons (a hover
  background and a pencil, the board's look at rest) that open the row's editor in the table: one text area with one
  item per line, or one per support kept for the notes. Enregistrer calls `design.updateScreen` for that field at the
  version read (`versionId` for a later one); Échap or Annuler writes nothing; a newer save meanwhile says so and reads
  the sheet again. A reader, or a locked version, reads the same sheet without buttons.
- The sidebar keeps the screen's journey current and the trail reads "Cadrage › Design › Écrans › Réserver › S-04"; the
  page tells Koklo which screen it shows. While it reads, a skeleton; a failure says why with Réessayer; an unknown
  screen says so. At phone width the frame comes first and the table stacks, each name above its value. Checked in
  light, dark and at phone width.

### Supports (KO-706)

`/supports` (`src/ui/app/supports.tsx`, board `FinDesignSupports`) shows "Supports", its sentence, then the table
Support / Priorité / Largeur / "Marie valide dessus" (the client's first name, from the overview): "D’abord",
"Ensuite", or "Pas pour v0.1.0" for a support left out of the version, greyed. The version is the one the desktop
follows (`host.version`, KO-603), else the current one. Under it, the line about "Prévu pour", about the support left out
("Ajouter la tablette plus tard…") or about any support when none or two are. For someone who holds `design.write`, a
row opens a small sheet (a `Modal`, like the client's change dialog): Priorité (D’abord, Ensuite, Pas pour v0.1.0, saying
which support then comes next when another one is set first) and "Marie valide dessus" (a switch, off and disabled for
an excluded support); Enregistrer calls `design.setSupports` for that support, Annuler writes nothing, and a refusal
stays in the sheet. A reader gets no sheet and one line saying so. While nothing is chosen, the page says Koklo proposes
the supports with the charte; while it reads, a skeleton; when it fails, why, with Réessayer. At phone width the table
stacks, each row saying "Marie valide dessus" or not. The page tells Koklo it shows the supports (`useKokloPage`). The
overview's Supports card follows the same supports: "Téléphone d’abord, puis ordinateur", "… puis ordinateur et
tablette" once the tablet comes next, the support left out of the version, and where the client validates. Checked in
light, dark and at phone width.

### The charte (KO-704)

Once the client validated the system, `/system` shows the charte (`src/ui/app/charte.tsx`, board `FinDesignCharte`):
"Charte de Salon Lumière" (the client's company; "Charte" without one), "Un écran dessiné par un agent n’utilise que
ce qui est ici.", the three steps checked with their days and names ("Relue par Léa"), Couleurs (five large swatches,
name, value, usage), Typographie (the title sample with its font and fallback, the text sample with its font, size and
line height) and Composants, every component drawn live from the tokens. "Demander à Koklo" opens Koklo's panel, the
page telling Koklo it shows the charte and its revision (`useKokloPage`); "Modifier" opens `/system/edit` (below). While
the system is only proposed or accepted, the Charte entry opens Koklo's proposal. The page was checked in light, dark
and at phone width.

### Modifier la charte (KO-705)

`/system/edit` (`src/ui/app/edit.tsx`, boards `FinDesignModifier`, `FinDesignModifierComposant`,
`FinDesignModifierTypo`) shows "Modifier la charte", the sentence with the revision it will write ("Touchez un élément pour le régler.
Enregistrer crée la version N de la charte."), Annuler and Enregistrer, then Couleurs, Typographie and
Composants. Touching an element selects it (a blue outline) and opens its inspector in the window's contextual pane
(`WindowPane`, 300 px; one window, no second panel):

- a colour: Nom, Valeur (its swatch and `#rrggbb`), Usage, and the contrast of the text drawn on it, live, saying when
  it is under WCAG AA (4.5:1);
- a component: Fond, Texte (colour · size · weight), Rayon, Hauteur, Marge interne, from the tokens or set by hand
  (`look`), and État (Normal, Appuyé, Désactivé) that previews the state in the page; "+ Ajouter un composant" adds one,
  which also shows Nom, Rôle and "Retirer ce composant";
- the typography: Police (the free fonts), En secours, Graisse, Taille per support, Interligne, and "Police libre,
  servie par le site lui-même".

Each inspector ends with "Utilisée dans N écrans" (0 until screens record what they use, sprint 8) and "Ou demander à
Koklo". With nothing selected, the pane says so. Edits stay in the page until Enregistrer, which calls
`design.updateSystem` and goes back to the charte; Annuler writes nothing. A save that meets a newer revision (or a
newer revision read while editing) shows the conflict state, with "Repartir de la version N"; Enregistrer waits until
then. The page tells Koklo it edits the charte (`useKokloPage`, `systemEdit`). A person without `design.write` reads
that only the team edits the charte. The sidebar's Charte entry stays current on `/system/edit` (`within`, core/kit's
`SidebarItem`). Checked in light and dark.

**The renderer** (`src/ui/render/`), shared with the inspector (KO-705) and a screen's sheet (KO-709), so what the team
sees is what the coding agent receives:

- `tokens.ts` (pure): the palette (`page` the lightest colour, `ink` the darkest, `muted` the ink lightened as far as
  it stays at 4.6:1 on the page, `line`, `raised` white, `action`); a component's colours from its tokens (`strong` the
  darkest of its colours, `soft` the lightest other one, `onStrong` the page or the ink, whichever reads best); its kind
  from its name or role in French or English (primary, secondary, hour, day, field, checkbox, steps, card, other); the
  gallery's rows (the buttons side by side, then one row per component in the board's order); the states (pressed
  darkens by 8 %, disabled is drawn at 40 %); the size of a typeface on a support; `lookOf`, how a component is drawn
  (fill, text colour, size and weight, radius, height, padding): each kind's defaults, overridden by its `look`.
- `samples.tsx`: `ComponentSample` (one component, in a state: `normal`, `pressed`, `disabled`), `ComponentGallery`
  (the charte's drawing, `inert`, each component named with its role for assistive technologies), `TypeSample`,
  `fontOf` and `useSystemFonts`. The hour buttons show one taken, one free and, when the component has that state, a
  disabled one; the words come from the catalog (`design.render.*`) and can be replaced.

**Fonts.** The free fonts Koklo may propose (`FREE_FONTS`) are served by the app itself: `@koklo/ui`'s web fonts
(`core/ui/src/fonts/web-fonts.ts`) bundle one `@fontsource` package per font (variable when it exists) and load a font
only when a page shows it (`useWebFonts`), never from a font service. The charte, Koklo's proposal and the client's page
draw their samples with them, then the fallback. A test keeps `FREE_FONTS` and the served fonts the same.

### The client's page

The module joins the client's "Votre projet" (`clientGroup`, joins `idea`, from the framing stage) under "À quoi il
ressemble", with one entry, "La charte", whose count is her state ("à valider", "validée", "changement"). The entry
appears once the system is sent. `src/ui/client/client-system-screen.tsx` shows the charte in her words: colour cards
with their names and usages, a sample in the two fonts, the components with their roles, then "Valider la charte",
"Demander un changement" (a dialog, as in KO-505) and "Un mot pas clair ?" (Koklo). Her open request shows in a blue
box. A Viewer reads the page with no buttons. The desktop's "waiting for your opinion" card has one line while the
charte waits for her (`src/ui/client/attention.ts`). There is no board for this page: it follows her other pages. It
was checked in light, dark and at phone width.

**Les écrans** (KO-710, board `FinMarieEcrans`, `src/ui/client/client-screens-screen.tsx`): the section's second entry,
"Les écrans" with their count, once the team validated the list (`design.clientScreens`); "La charte" stays above it.
The page says "3 écrans validés sur 14 · 1 attend votre avis. Chaque écran se valide sur téléphone et sur
ordinateur." (the supports she validates on, from the Supports page), then one card per journey: each screen's title
in bold, its purpose, and her word, "Validé" (green), "À valider" (amber) or "Pas encore prêt" (grey). A screen that
waits for her or that she validated has a chevron and opens `/design/ecrans/S-nn`, her screen page (below). A screen not
ready has no chevron and does not open, even from its address. The page and
the sidebar share one read (`use-client-screens.ts`). It has its loading and error states (with "Réessayer"); in a
narrow window the state and chevron go under the screen's words. Checked in light, dark and narrow widths.

**A screen's page** (KO-808, boards `FinMarieEcran`, `FinMarieEcranValide`, `FinMarieEcranSombre`,
`src/ui/client/client-screen-page.tsx`): the back button, the title, its purpose, then "Sur téléphone" and "Sur
ordinateur" side by side, each support's mockup in its frame (`MockupFrame` of `@koklo/ui`, the same sandboxed frame
as the team's), scaled so both fit; below 560 px the supports stack, one under the other, each as wide as the page allows on its own
(the phone keeps its size, the computer shrinks), and the buttons follow. On a phone her window's sidebar becomes a
strip of its entries above the page (KO-811, `core/shell`: a narrow window whose sidebar holds words), so the page has
the window's whole width.
"Valider l’écran", "Demander un changement" (the charte's dialog, her words) and "Ou touchez un endroit de l’écran pour
laisser un mot à l’équipe." Validated: "Vous avez validé cet écran le 6 févr., sur ordinateur et
téléphone." The page reads and answers through the Mockups module's `mockups.clientScreen`, `mockups.validate` and
`mockups.requestChange`, called by id: the Design cannot import the Mockups module, which requires it (KO-1244). A
screen with no mockup says "Cet écran n’est pas encore prêt."; loading and error (with "Réessayer") states; a Viewer
reads it with no buttons. Once she answered, the list and the sidebar's count are read again. The desktop's "waiting
for your opinion" card gets a second line while screens wait for her, opening that screen, or the list
when several wait (`src/ui/client/attention-screens.ts`; a client group's `attention` may now be a list, core/kit).

**Her words on a screen** (KO-809, `src/ui/client/client-screen-words.tsx`): while the screen waits for her, one
transparent button lies over each support's frame ("Laisser un mot à l’équipe, Sur téléphone"); the frame runs no
script, so the hidden measuring copy (`MockupProbe` of `@koklo/ui`) gives the elements' boxes. A press picks the
smallest keyed element under it that is not a whole block of the page (or the spot itself), and "Votre mot" opens
beside it, with "Sur" (the elements of the page, to change it from the keyboard), "Annuler" and "Envoyer"
(`mockups.comment`). A numbered pin then stays on the spot and opens her word with the team's answers; under the
supports, "Vos mots à l’équipe" lists them, those on an earlier version after. One layer button rather than a button
per element: axe's target-size rule refuses small hit areas overlapping each other.

The `design` module is now in client spaces too (`spaces: ["product", "client"]`, and `clientSpace.defaultModules`,
core migration `0032_design-in-client-spaces`), as `functional` is.

## Demo

- `pnpm seed --state design-overview` writes board `FinDesign`'s Design through `writeEntity`: the design system and the
  list validated by Marie, 14 screens in three journeys, 3 validated, S-04 with Marie, S-05 to review.
- `pnpm seed --state design-proposition` writes board `FinDesignProposition`'s Design: the same, with the design system
  Koklo has just proposed in place of the validated one (the 14 screens stay, so the sidebar matches the board).
- `pnpm seed --state design-charte` writes board `FinDesignCharte`'s Design: Koklo's system reviewed by Léa, sent by
  Awa and validated by Marie on 3 Feb., with the board's usages and sizes.
- `pnpm seed --state design-accepted` writes board `FinDesignPropositionAcceptee`'s Design: the system accepted by Léa,
  not sent yet. `design-sent` has it sent by Awa. `design-change-requested` adds Marie's request ("Le rose poudré est un
  peu pâle…").
- `/dev/shell?open=design` opens the window on the same data (`designOverview` in `e2e/screens/demo-states.ts`), with
  the banner of S-05 drawn (KO-810; `&design=sheet` draws S-04's version 2 in its sheet, from the Mockups module's
  sample),
  `&design=empty` before anything is proposed (`designEmpty`), and `&design=proposed` on the proposed system
  (`designProposition`, opened at `/system`); proposing again and Écarter act in memory there. `&design=accepted`
  (`designPropositionAcceptee`), `&design=sent` and `&design=change` show the accepted system, the system with Marie and
  her request; Accepter and "Envoyer à Marie" act in memory. `&design=validated` opens the charte Marie validated
  (`designCharte`, board `FinDesignCharte`); the overview's Charte opens the same charte. `&design=edit` opens
  "Modifier la charte" on it (`designModifier`, `designModifierComposant`, `designModifierTypo` with `&theme=dark`;
  boards `FinDesignModifier*`, seed `design-charte`); Enregistrer acts in memory. `&design=edit-conflict` does the same,
  but the first save meets Léa's revision 2.
- `&design=supports` opens the Supports page on board FinDesign's Design (`designSupports`, board
  `FinDesignSupports`, seed `design-overview`, whose supports are the board's: 390, 1440 and 768 px); a row's sheet
  sets a support in memory and the overview's card follows. Every demo answers `design.supports` (none in `empty`).
- `pnpm seed --state design-liste` writes board `FinDesignListe`'s Design: the charte Marie validated, and the 15
  screens Koklo proposed on 4 Feb. in 3 journeys, "Compte cliente" (S-08) set aside by Léa, the list to validate. Once
  validated, the 14 kept are board FinDesign's, under its numbers.
- `&design=list` opens the list on the same data (`designListe`, board `FinDesignListe`): Écarter, Rétablir, Ajouter un
  écran and Valider la liste act in memory. `&design=list-empty` opens it before any list, the charte validated;
  "Demander à Koklo de proposer" answers the same 15 screens after a short wait.
- `pnpm seed --state design-ecrans` writes board `FinDesignEcrans`'s Design: board FinDesign's, its 14 screens planned
  for v0.1.0 (being framed), v0.2.0 opened. `pnpm seed --state design-v2` writes board `FinDesignV2`'s: v0.1.0 signed
  and in construction with its 14 screens validated, v0.2.0 being framed with "Vos points de fidélité" (S-15) planned
  for it and a change of "E-mails envoyés" (S-14, its data), v0.3.0 opened. The seed's `SeedSpec` opens versions
  (`version`) and writes evolutions (`evolve`).
- `&design=screens` opens the Écrans page (`designEcrans`), `&design=journey` the journey Réserver (`designParcours`),
  and `&design=v2&spec=versions` the journey "Après la réservation" for v0.2.0 (`designV2`, the badge "v0.1.0 · en
  construction"). Every demo answers `design.screens`, by version.
- `/dev/shell?who=marie&stage=cadrage&open=idea&design=sent` (or `change`, `validated`, with `&theme=dark`) shows
  Marie's desktop with "La charte" under "À quoi il ressemble"; validating and asking for a change act in memory.
- `pnpm seed --state design-marie-ecrans` writes board `FinMarieEcrans`'s Design (the same as `design-ecrans`):
  `/dev/shell?who=marie&stage=validation&open=idea&design=screens` (demo state `client-screens`, `client-screens-dark`
  with `&theme=dark`) shows Marie's "Votre projet" with "La charte" validated and "Les écrans" under it; the window
  opens on her Functional spec, "Les écrans" is one click away. `&design=screens-failed` fails the screens' read.
- `pnpm seed --state design-marie-ecran-valide` is the same Design with S-04 validated by Marie too (KO-811); the
  Mockups' `mockups-marie-valide` adds S-04's mockup and her validation (board `FinMarieEcranValide`).
  `pnpm seed --state mockups-marie-ecran` (the Mockups module) adds S-04 drawn: "Choix du créneau" opens on the phone and
  the computer (demo states `client-screen`, `client-screen-dark`); `&design=screen-validated` shows it validated on 6
  Feb. (`client-screen-validated`), `&design=screen-failed` fails its read. `&design=screen-words` has her word on
  "Continuer" with Léa's answer (demo states `client-screen-words`, `client-screen-pinning` while she writes one, with
  dark twins). Validating, asking for a change and pinning a word act in memory.
- `pnpm seed --state design-frozen` writes board `FinDesignFige`'s Design: board FinDesign's with its 14 screens
  validated, frozen for v0.1.0 on 6 Feb. 2027 (the seed's `deliverable`), the version in construction.
  `&design=frozen&spec=versions` opens it (`designFige`). The Design states of `e2e/screens/demo-states.ts` have a
  `…Dark` twin (`&theme=dark`); in the dark theme the colour swatches keep a light edge (`SWATCH_EDGE`).
- `e2e/journey/design.spec.ts` (`playwright.design.config.ts`, the fifth run of `pnpm test:journey`) walks sprint 7
  end to end on the real stack with the simulated AI: Koklo proposes the design system, Awa accepts it and sends it,
  Marie validates it, Awa changes Prune and Marie validates revision 2, Koklo proposes the list and Awa validates it,
  she opens S-04's sheet, and `koklo design pull S-04` writes it with her personal agent token.
- In tests, `SimulatedLlm` with `KOKLO_PROPOSAL_ANSWERS` (core/llm) answers a design system proposal with the board's
  system, or a sober one when the request says "sobre", and a list of screens with board FinDesignListe's 15.

## Boards

- `FinDesign` (demo state `designOverview`, KO-701, KO-810): compared. The banner "L’écran Vos coordonnées est dessiné"
  shows (S-05 drawn by Léa's Claude Code); its words, sizes and height match the board, the region a drift for the
  full width (its button stays at the window's end). "Comment se fait le Design" is compared at the board's place.
- `FinDesignFiche` (demo state `designFiche`, KO-709, KO-810): compared. S-04's version 2 is drawn on the phone and the
  Maquette row says "Version 2, téléphone et ordinateur, chez Marie"; the phone is a drift (KO-1226: the board draws
  S-04's page with taller rows than the shared sample), the table a drift for the full width.
- `FinDesignV2` (KO-708): compared, unchanged by KO-810.
- `FinMarieEcran`, `FinMarieEcranValide`, `FinMarieEcranSombre` (KO-808): compared. The back button, title and purpose,
  and the buttons (or the validated line) match where they now stand (`one-window-rule`: 20 px further left). The two
  frames are drifts (KO-1226: the board draws S-04 in other fonts), the top bar's badge and the dock as in
  `FinMarieEcrans`. The words "Sur téléphone" and "Sur ordinateur" stand at the board's place and size but the board
  draws them a shade heavier: the region stays pending (KO-1243). The phone width (stacked) has no board and is
  checked by hand.

## Privacy

`src/privacy.ts` exports a person's change requests and the organization's, and erases a person's requests.

## Development

```bash
pnpm --filter @koklo/design messages   # compiles src/messages/{fr,en}.json
pnpm --filter @koklo/design test --force
pnpm db:generate <name>                 # the next migration of design_logos, design_change_requests
```
