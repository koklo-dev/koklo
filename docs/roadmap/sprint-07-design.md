# Sprint 7 · Design

**Duration**: one week · **Version**: v0.3.0 · **Goal**: the team defines what the client's product looks like before a
single screen is drawn. Koklo proposes a design system (colours, typography, components) from the idea and the
features; the team reviews it, adjusts it by hand in an inspector and sends it to Marie, who validates it. Koklo then
proposes the list of screens, grouped by journey and linked to their features; the team trims it and validates it.
Each screen has a sheet that says exactly what the coding agent will receive. Drawing the screens one by one is sprint 8
(Mockups).

| Ticket | Title | Size |
| --- | --- | --- |
| KO-701 | Open the Design app and its overview | M |
| KO-702 | Let Koklo propose a design system | L |
| KO-703 | Review the design system and let Marie validate it | M |
| KO-704 | Read the validated design system | M |
| KO-705 | Edit the design system by hand in an inspector | L |
| KO-706 | Choose the supports the screens are drawn and validated on | S |
| KO-707 | Let Koklo propose the list of screens, then validate it | L |
| KO-708 | Browse the screens by journey and by version | M |
| KO-709 | Open a screen's sheet: what the coding agent receives | M |
| KO-710 | Let Marie read the screens, by journey | S |
| KO-711 | Finish the sprint: frozen Design, dark mode, screen comparison and the design journey | S |

Order: KO-701 (the app and its data), KO-702 then KO-703 (the system is proposed then reviewed), KO-704 then KO-705
(read, then edit), KO-706, KO-707 then KO-708 and KO-709 (the screens), KO-710, KO-711 last.

**Decisions taken for this sprint** (reversible, to confirm with Jo):

- **Marie validates the design system on her own**, before the first screen (step 3 of `FinDesignProposition`, "avant
  le premier écran"), not with the version's hand-over: no board draws her side yet, so she gets it in "Votre projet",
  section "À quoi il ressemble", as a page "La charte" with the same validate / ask for a change pattern as a group of
  the Functional spec (KO-505). Her screens list (`FinMarieEcrans`) sits in the same section.
- **The client's logo**: the boards say Koklo proposes "à partir du logo déposé par Marie". The project gets an optional
  logo (same rules as the organization's, KO-012), set from the Design app's empty state or by Marie in "Votre projet";
  Koklo reads its main colour. Without a logo Koklo proposes from the idea alone and says so.
- **Screens are drawn in sprint 8.** Until then a screen's sheet shows a placeholder "Pas encore dessiné" instead of the
  phone, the states "À relire", "Chez Marie" and "Validé par Marie" of a screen are reached through the Mockups app
  (sprint 8), and the overview's banner "L'écran … est dessiné" and "Ouvrir dans Maquettes" stay hidden. The sheet
  already lists everything else the coding agent receives, read from the spec.
- **`koklo design pull`** (CLI) and its MCP tool `design.brief` are built here, since the sheet shows the command: they
  return the sheet's content (and the mockup once sprint 8 stores it). `push` is sprint 8.
- **"Ce qui change" on the Design side**: a change to a validated design system lists the validated screens it touches
  ("Utilisée dans 14 écrans"); they go back to Marie once screens exist (sprint 8). The Changes tab of Versions gets the
  Design rows through the Kit contract (KO-607) for the design system and the screen list.
- The module stays previewed (`KOKLO_PREVIEW_MODULES`), so `develop` stays releasable.

**Data** (spec, written to Git like the Functional spec):

- `design/system.yaml`: the design system, one entity with its own revision number ("version 2 de la charte"): colours
  (name, value, usage), typography (titles and text: font, fallback, weight, size per support, line height), components
  (name, role, the tokens they use, their states), state (`proposed`, `accepted`, `validated`), who and when for each
  step, Koklo's reasons (`why`).
- `design/supports.yaml`: phone, desktop, tablet with priority, width, whether Marie validates on it.
- `design/screens/S-nn.yaml`: a screen (number, title, one-line purpose, journey, features, states to code, data shown,
  per-support notes, `planned_for`, state, dismissed with reason). The old `S-*.json` screens (spec v1) are still read.
- `design/flows/P-<slug>.yaml`: a journey (title, one-line description, order of its screens); the existing flow kind,
  extended.
- Spec format: `spec_version: 4`, with the migration of the existing files.

---

### KO-701 · Open the Design app and its overview

**Module** `design` (new) · **Size** M · **Status** In review · **Depends on** KO-401, KO-604

**Screens**: `FinDesign`.

**Why**: the Design deliverable is a folder of the Framing app today, without content; the team needs its app, with an
overview that says where the design stands.

**To build**
- The module `modules/design` (Kit module, previewed), its app icon (the pink palette), its catalogs (fr, en) and its
  window: the sidebar "Design · Ce que verra la cliente" with Aperçu, Charte, Supports, Écrans (count) and one line per
  journey (count of screens). The Framing folder's Design tile opens it.
- The spec kinds and schemas above (`design/system.yaml`, `supports.yaml`, screens, flows), their parsers, emitters,
  migration to `spec_version: 4` and sync; the read operations `design.overview`, `design.system`, `design.supports`,
  `design.screens`, `design.journeys`.
- The overview (`FinDesign`): title, the line ("Charte validée par Marie · 3 écrans validés sur 14, 1 chez Marie, 1 à
  relire"), the three cards Charte (swatches and line), Écrans ("3 validés sur 14", bar, line), Supports, the steps
  "Comment se fait le Design" (Design system, Liste des écrans, Écrans un par un, Figé avec la version) and the box
  "Ce que l'agent de code reçoit pour chaque écran".
- The empty state before anything exists: one sentence and "Demander à Koklo de proposer" (KO-702), plus the optional
  client logo (decision above).

**Acceptance criteria**
- Given a project without design, when Awa opens Design, then the empty state shows and the sidebar has Aperçu, Charte,
  Supports, Écrans 0.
- Given a design system and 14 screens in the spec, then the overview shows the board's cards and steps with the real
  counts.
- Given a `design/system.yaml` pushed to Git, then sync reads it and the overview shows it.

**States to cover**: empty, loading, error, dark, phone.

**Operations**: `design.overview`, `design.system`, `design.supports`, `design.screens`, `design.journeys` (read,
`design.read`).

**Out of scope**: the banner "L'écran … est dessiné" (sprint 8).

---

### KO-702 · Let Koklo propose a design system

**Module** `design`, `core/agent` · **Size** L · **Status** In review · **Depends on** KO-701

**Screens**: `FinDesignProposition`.

**Why**: nobody starts from a blank page; Koklo proposes a coherent system from what the project already says.

**To build**
- `design.proposeSystem`: Koklo reads the idea, the features of the version, the "Pour qui" page and the client's logo,
  and writes a proposed system (5 colours with usage, a title font and a text font with sizes, the components the
  features need, the supports) with its reasons. Free fonts only (served by the site itself). Proportionate (rule of
  `cadrage-libre`): "L'essentiel" by default.
- `FinDesignProposition`: "Design system proposé par Koklo", the line "À partir de l'idée, du logo déposé par Marie et
  des 28 fonctionnalités. Aucun écran ne l'utilise tant qu'il n'est pas relu et validé.", the three steps (Proposé par
  Koklo with date, Relu par l'équipe "à faire maintenant", Validé par Marie "avant le premier écran"), Couleurs
  (swatch, name, value, usage), Typographie (sample "Choisissez un créneau" with the text sample and font names), "8
  composants par défaut" (chips), the box "Pourquoi Koklo le propose" and "Proposer une autre direction" (asks Koklo for
  another proposal, with an optional sentence). Buttons "Écarter", "Modifier" (KO-705), "Accepter" (KO-703).
- Koklo's run shows progress in the window and in Koklo's panel; a failure says why and keeps the previous proposal.
- The same operation from MCP and from Koklo in conversation ("propose une charte plus sobre").

**Acceptance criteria**
- Given the demo project, when Awa asks Koklo to propose, then a system with 5 colours, 2 fonts and the components
  appears in state "proposé", with its reasons.
- Given "Proposer une autre direction" with "plus sobre", then a new proposal replaces the previous one, which stays in
  the history.
- Given no AI key, then the button says how to add one, as the other Koklo actions do.

**States to cover**: proposing, failed, no key, dark.

**Operations**: `design.proposeSystem` (action, `design.write`), `design.dismissSystem`.

---

### KO-703 · Review the design system and let Marie validate it

**Module** `design`, `review` · **Size** M · **Status** In review · **Depends on** KO-702, KO-505

**Screens**: `FinDesignPropositionAcceptee`, `FinMarieEcrans` (her section).

**Why**: the team owns what Koklo proposes, and Marie validates the look of her product before any screen is drawn.

**To build**
- "Accepter" moves the system to "accepté" (step 2 "accepté par Léa"); the header becomes "Modifier" and "Envoyer à
  Marie" (`FinDesignPropositionAcceptee`).
- "Envoyer à Marie" notifies her; in "Votre projet", section "À quoi il ressemble", a page "La charte" shows the colours,
  typography and components in her words, with "Valider" and "Demander un changement" (same pattern and operations as
  a group of the Functional spec, KO-505). Her validation moves step 3 to "Validé par Marie, le …"; a change request
  comes back to the team in the Design app and in Review.
- Once validated, the system is the one agents use; any later edit makes a new revision that goes back to Marie
  (KO-705).

**Acceptance criteria**
- Given a proposed system, when Léa accepts and sends it, then Marie is notified and sees "La charte" with "Valider".
- Given Marie validates, then the three steps are checked and the Charte page shows "Validée par Marie le …".
- Given Marie asks for a change, then the team sees her request on the Charte page.

**States to cover**: sent, validated, change requested, dark, Marie on phone.

**Operations**: `design.acceptSystem`, `design.sendSystem` (`design.write`), `design.validateSystem`,
`design.requestSystemChange` (client, `design.validate`).

---

### KO-704 · Read the validated design system

**Module** `design` · **Size** M · **Status** In review · **Depends on** KO-703

**Screens**: `FinDesignCharte`.

**Why**: the charte is the reference of every screen; the team and the agents read it in one place.

**To build**
- `FinDesignCharte`: "Charte de Salon Lumière", "Un écran dessiné par un agent n'utilise que ce qui est ici.", the steps
  with their dates, Couleurs (5 large swatches, name, value, usage), Typographie (title and text samples with font,
  fallback, size, line height), Composants (each component rendered live from the tokens: primary and secondary
  buttons, hour buttons with a disabled one, day chips, input field…). "Demander à Koklo" opens Koklo with the charte as
  context; "Modifier" opens the inspector (KO-705).
- The components are rendered from the tokens by a small renderer shared with KO-705 and the sheet (KO-709), so what
  the team sees is what the agent receives.

**Acceptance criteria**
- Given the validated system, then the Charte page shows the board's sections with the real tokens.
- Given a colour changed in the spec, then the components rendered on the page change with it.

**States to cover**: proposed (link to the proposal), loading, error, dark, phone.

**Operations**: `design.system` (read).

---

### KO-705 · Edit the design system by hand in an inspector

**Module** `design` · **Size** L · **Status** In review · **Depends on** KO-704

**Screens**: `FinDesignModifier`, `FinDesignModifierComposant`, `FinDesignModifierTypo`.

**Why**: Jo's rule: hand editing stays simple, but it must exist; touching an element and adjusting it beats a prompt.

**To build**
- "Modifier la charte": "Touchez un élément pour le régler. Enregistrer crée la version 2 de la charte.", "Annuler",
  "Enregistrer". The page shows colours, typography and components; touching one selects it (blue outline) and opens
  the inspector in the window's contextual pane (one window rule).
- Colour (`FinDesignModifier`): Nom, Valeur (swatch + hex), Usage, and the contrast check ("Texte crème dessus :
  11,2:1 · AA"); a value under AA says so.
- Component (`FinDesignModifierComposant`): Fond, Texte (colour, size, weight) chosen from the charte's tokens, Rayon,
  Hauteur, Marge interne, État (Normal, Appuyé, Désactivé) with "Les états suivent la charte : appuyé assombrit de 8 %,
  désactivé à 40 %". "+ Ajouter un composant".
- Typography (`FinDesignModifierTypo`, dark): Police, En secours, Graisse, Taille (per support), Interligne, "Police
  libre, servie par le site lui-même".
- "Utilisée dans 14 écrans · À l'enregistrement, Koklo liste les écrans validés qui changent : ils repassent chez
  Marie." and "Ou demander à Koklo".
- Saving writes revision n+1, logged and synced; a validated system goes back to "accepté" and to Marie.

**Acceptance criteria**
- Given Léa changes Prune to #5A2D55 and saves, then the charte is revision 2, the components use the new value, and
  Marie has it to validate again.
- Given a colour with a 3:1 contrast on its text, then the inspector says it fails AA.
- Given Annuler, then nothing is written.

**States to cover**: nothing selected, colour, component, typography, saving, conflict, dark.

**Operations**: `design.updateSystem` (`design.write`, with `baseRevision`).

---

### KO-706 · Choose the supports the screens are drawn and validated on

**Module** `design` · **Size** S · **Status** In review · **Depends on** KO-701

**Screens**: `FinDesignSupports`.

**Why**: each screen is drawn and validated on the supports the product targets (Jo's rule: phone and desktop, Marie
validates on both).

**To build**
- `FinDesignSupports`: "Supports", the sentence, the table Support / Priorité / Largeur / Marie valide dessus (Téléphone
  d'abord 390 px Oui, Ordinateur ensuite 1440 px Oui, Tablette "Pas pour v0.1.0" 768 px Non, greyed), the closing line
  about "Prévu pour".
- Koklo proposes the supports with the system (KO-702); the team changes them through `design.setSupports` (Koklo and
  MCP too). The board draws no editor: a row opens a small sheet with priority and "Marie valide dessus".

**Acceptance criteria**
- Given the proposed system, then the table lists phone, desktop and tablet as on the board.
- Given tablet is set "Ensuite", then the overview's Supports card says so.

**States to cover**: loading, error, dark.

**Operations**: `design.supports` (read), `design.setSupports` (`design.write`).

---

### KO-707 · Let Koklo propose the list of screens, then validate it

**Module** `design`, `core/agent` · **Size** L · **Status** In review · **Depends on** KO-703

**Screens**: `FinDesignListe`.

**Why**: Jo's rule: never all the screens at once. First list them, then draw one at a time.

**To build**
- `design.proposeScreens`: from the features of the version and the validated system, Koklo proposes the screens (number
  S-nn, title, purpose, journey, features) grouped in journeys.
- `FinDesignListe`: "Liste des écrans proposée", "Koklo propose les écrans à partir des 28 fonctionnalités. On liste
  d'abord, on dessine ensuite, un écran à la fois.", the steps (Proposée par Koklo "15 écrans en 3 parcours", Relue par
  l'équipe "1 écarté, à valider maintenant", Validée par Marie "puis les écrans un par un"), the table N° / Écran /
  Parcours / Fonctionnalités with "Écarter" on each row; a dismissed row is struck through with its reason ("Écarté
  par Léa : pas de compte en v0.1.0.") and "Rétablir". "Ajouter un écran" (title, purpose, journey, features) and
  "Valider la liste".
- A feature of the version covered by no screen is flagged under the table.
- Validating the list numbers the kept screens and opens the Écrans page.

**Acceptance criteria**
- Given the validated system, when Awa asks Koklo, then 15 screens in 3 journeys are proposed, each with features.
- Given Léa dismisses "Compte cliente" with a reason, then it is struck through and not counted.
- Given F-013 covered by no screen, then the page says so before "Valider la liste".

**States to cover**: proposing, failed, empty, dark.

**Operations**: `design.proposeScreens` (action), `design.addScreen`, `design.dismissScreen`, `design.restoreScreen`,
`design.validateScreenList` (`design.write`).

---

### KO-708 · Browse the screens by journey and by version

**Module** `design`, `versions` · **Size** M · **Status** In review · **Depends on** KO-707

**Screens**: `FinDesignEcrans`, `FinDesignParcours`, `FinDesignV2`.

**Why**: screens follow versions like features do; the team finds a screen by its journey and sees what is planned
next.

**To build**
- `FinDesignEcrans`: "Écrans", "Rangés par parcours. Chaque écran est relié à ses fonctionnalités.", the "Prévu pour"
  segments (versions + Toutes), the table Parcours / Écrans / Validés / État ("En cours", "À dessiner") with the shared
  pagination.
- A journey (`FinDesignParcours`): back button, title, line "De l'accueil à la confirmation · 7 écrans", segments, the
  table N° / Écran / Fonctionnalités / Version / État ("Validé par Marie", "Chez Marie", "À relire", "À dessiner");
  `FinDesignV2`: in a later version the Version column says "v0.2.0 · modifié" or "v0.2.0 · nouvel écran".
- Screens get `planned_for` and evolutions (ADR 0003, KO-604) like features; the Changes tab of Versions lists the
  screens added, changed and removed (Kit contract, KO-607).

**Acceptance criteria**
- Given 14 screens in 3 journeys, then the Écrans page lists the journeys with their counts.
- Given S-14 changed for v0.2.0 and S-15 new, when Awa picks v0.2.0, then the journey shows "modifié" and "nouvel
  écran".

**States to cover**: empty journey, loading, error, dark, phone.

**Operations**: `design.screens` (read with `versionId`, `journey`), `design.updateScreen` (with `versionId`).

---

### KO-709 · Open a screen's sheet: what the coding agent receives

**Module** `design`, `apps/cli`, `core/mcp` · **Size** M · **Status** In review · **Depends on** KO-708

**Screens**: `FinDesignFiche`.

**Why**: the reason Koklo exists: the coding agent receives everything it needs to build the screen exactly as thought.

**To build**
- `FinDesignFiche`: "S-04 · Réserver · prévu pour v0.1.0", the state chip, title and purpose, the mockup on the main
  support (placeholder "Pas encore dessiné" until sprint 8), and "Ce que l'agent de code reçoit": Maquette, Composants de
  la charte, Textes exacts, États à coder, Données affichées (from the Data spec when it exists), Fonctionnalités
  (with the count of criteria), Selon le support. Then the command `koklo design pull S-04` "ou par le serveur MCP, avec
  les droits de la personne", and the line about the 4 px drift at the pull request.
- `design.brief` (read): the sheet as structured data, for the CLI (`koklo design pull S-04` writes it in
  `.koklo/screens/S-04/`) and the MCP tool. The team edits the sheet's fields (states, texts, per-support notes)
  inline.

**Acceptance criteria**
- Given S-04 linked to F-004, F-005, F-006, then the sheet lists them with their 8 criteria.
- Given `koklo design pull S-04` with Awa's token, then the brief is written locally; with a token without
  `design.read`, it is refused.

**States to cover**: not drawn, loading, error, dark, phone.

**Operations**: `design.brief` (read), `design.updateScreen`.

**Out of scope**: the mockup and "Ouvrir dans Maquettes" (sprint 8).

---

### KO-710 · Let Marie read the screens, by journey

**Module** `design`, `review` · **Size** S · **Status** In review · **Depends on** KO-708

**Screens**: `FinMarieEcrans`.

**Why**: Marie follows how her product will look, and knows which screens wait for her.

**To build**
- In "Votre projet", section "À quoi il ressemble", "Les écrans" (count): "3 écrans validés sur 14 · 1 attend votre
  avis. Chaque écran se valide sur téléphone et sur ordinateur.", then one card per journey with its screens (title,
  purpose, "Validé", "À valider", "Pas encore prêt"). A screen that is not ready does not open.
- The section shows once the screen list is validated (KO-707); "La charte" (KO-703) sits above it.

**Acceptance criteria**
- Given the validated list, then Marie sees the three journeys and their screens "Pas encore prêt".
- Given no list yet, then the section does not show.

**States to cover**: loading, error, phone.

**Operations**: `design.clientScreens` (read, the client view: `design.screens` stays the team's).

---

### KO-711 · Finish the sprint: frozen Design, dark mode, screen comparison and the design journey

**Module** `e2e`, `design` · **Size** S · **Status** In review · **Depends on** KO-701 to KO-710

**Screens**: `FinDesignFige` and every board of this sprint.

**Why**: a sprint is done when its screens match their boards and its journey runs end to end.

**To build**
- Frozen Design (`FinDesignFige`): when the version is frozen, the overview's green banner "Figé pour v0.1.0. Chaque
  écran validé part dans les tickets avec tout ce qu'il faut pour le coder à l'identique.", the line "Figé pour v0.1.0
  le 6 févr.", every step checked; edits go to the next version.
- Dark mode of every Design screen, demo states and seeds for every board, boards moved from `pending` to `compared`
  (drifts declared with their follow-up), the e2e journey `design.spec.ts` (propose, accept, send, Marie validates,
  edit a colour, propose the screens, dismiss one, validate the list, open a sheet, `koklo design pull`).

**Acceptance criteria**
- Given `pnpm e2e:screens FinDesign*`, then every board is compared or declared.
- Given the journey, then it runs in CI in `test:journey`.

**Built** (decisions to confirm with Jo):
- **When the Design freezes.** The Framing freezes it, as it freezes the Functional spec: `framing.freeze` with
  `deliverable: "design"` (Design module on), refused (`framing.error.designNotReady`, with how many screens wait)
  until the client validated the design system, the list of screens is validated and every screen planned for the
  version is validated by the client: the three first steps of "Comment se fait le Design" ("quand les 14 sont
  validés"). Until sprint 8 validates screens one by one, only a seed or a test reaches it. The overview offers "Figer
  pour v0.1.0" once the three steps are done, to whoever holds `framing.manage`; a refusal is said under the button.
  No board draws a "Rouvrir" in the Design: `framing.reopen` stays on its doors (Koklo, MCP).
- **Frozen.** The overview reads `frozenFor`, `frozenAt` (when the version's `design` deliverable was frozen: the Kit's
  versions now give `deliverablesAt`) and `canFreeze`. It shows the green band with the lock, "Figé pour v0.1.0 le
  6 févr. · 14 écrans validés par Marie" and the four steps checked ("le 6 févr., pour v0.1.0"). The Design follows
  its version (the current one, else the last): it stays frozen once Marie signs v0.1.0 (board FinDesignFige:
  "v0.1.0 · en construction") and opens again with v0.2.0.
- **Edits on a frozen Design** (ADR 0003): a screen changes only as its evolution for a later version
  (`design.updateScreen` with `versionId`, KO-708, `design.error.versionLocked` otherwise). The design system and the
  supports have no per-version copy (KO-1227): `design.updateSystem` and `design.setSupports` are refused
  (`design.error.frozen`), and `design.system` and `design.supports` give `canWrite: false`, so the charte and the
  supports read without their buttons. The list's writes were already refused once it is validated.
- **Dark mode.** Every team page and Marie's pages were captured in the dark theme and audited by axe (no serious
  violation). One fix: a colour swatch's edge was a faint black line, so Encre (#1D1B1F) vanished on the dark window;
  it is light in the dark theme now. The team's states get `…Dark` demo states (`e2e/screens/demo-states.ts`).
- **The journey** (`e2e/journey/design.spec.ts`, `playwright.design.config.ts`, fifth in `test:journey`): see
  e2e/README.md. `koklo design pull S-04` runs for real, with a personal agent token Awa creates over `/rpc`.
- **The boards' fonts** (follow-up `board-export-fonts` of KO-704, KO-705): the mockups never name Fraunces or Inter
  (they draw Georgia and Instrument Sans), so serving the free fonts to the board export changes no capture; the drifts
  now say so, with KO-1226 (redraw the Design boards in the charte's own fonts).
