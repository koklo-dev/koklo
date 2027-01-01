# Sprint 8 · Mockups

**Duration**: one week · **Version**: v0.3.0 · **Goal**: every screen of the validated list is drawn, one at a time, on
the supports the team kept, checked by Koklo, reviewed by the team and validated by Marie on her phone and her
computer. A local agent (Claude Code on Léa's machine) or Koklo itself draws the screen from its sheet (KO-709); the
team plays it, retouches it by hand or by asking the agent, and sends it to Marie, who validates it or leaves a word
pinned on the spot she means. When every screen of the version is validated, the Design can be frozen (KO-711) and
each screen goes to the tickets with its mockup: the coding agent builds exactly what was thought.

| Ticket | Title | Size |
| --- | --- | --- |
| KO-801 | Open the Mockups app and its screens by journey | M |
| KO-802 | Store a mockup and render it safely on each support | L |
| KO-803 | Let Koklo check a mockup | M |
| KO-804 | Draw a screen with a local agent: brief, launch, progress, `koklo design push` | L |
| KO-805 | Draw a screen with Koklo | M |
| KO-806 | Review a drawn screen, on each support, and play the journey | M |
| KO-807 | Retouch a screen by hand or by asking the agent | L |
| KO-808 | Let Marie validate a screen on her phone and her computer, or ask for a change | M |
| KO-809 | Pin a word on a screen and answer it (Avis) | M |
| KO-810 | Show the mockup in the Design and follow it across versions | M |
| KO-811 | Finish the sprint: dark mode, phone, screen comparison and the mockups journey | S |

Order: KO-801 (the app), KO-802 then KO-803 (the mockup and its check: everything else stores or reads one), KO-804
then KO-805 (who draws), KO-806 then KO-807 (the team), KO-808 then KO-809 (Marie), KO-810, KO-811 last.

**Decisions taken for this sprint** (reversible, to confirm with Jo):

- **A mockup is a plain HTML document per support**, written by the agent with the charte's tokens, stored in the
  spec beside the screen (`design/mockups/S-05/phone.html`, `desktop.html`, `tablet.html`) and described by
  `design/mockups/S-05.yaml`. HTML, not an image: the coding agent reads the exact structure, texts and tokens, the
  team retouches an element, Marie pins a word on an element, and the screen comparison of sprint 9 renders it. The
  document is sanitized on every write (no script, no event attribute, no external URL; only the charte's fonts,
  which Koklo serves) and always rendered in a sandboxed frame without scripts or same origin.
- **Elements are addressed by `data-k`** (a key the agent gives each meaningful element: `cta`, `field-phone`…), used
  by the Retouche inspector, by Marie's pinned words and by Koklo's check (`data-criterion="F-007.2"` links an element
  to an acceptance criterion, `data-state="error"` marks a drawn state, `data-goto="S-06"` is a link played by Jouer).
- **A mockup has revisions** ("version 2"): every push, every drawing by Koklo and every retouch makes a new revision
  of the screen's mockup. The screen goes back to "À relire"; a screen Marie had validated goes back to her.
- **Screen states** stay those of sprint 7 (`to_draw`, `to_review`, `with_client`, `validated`): "L'agent dessine" is a
  drawing session (table `mockups_drawings`), not a state of the spec, so a failed or abandoned session leaves the
  screen as it was.
- **Local agents are the person's agent tokens** (KO-709's personal agent tokens, named after the machine: "Claude
  Code · poste de Léa"). "Lancer le dessin" opens a drawing session for that token; the agent finds it over MCP
  (`mockups.drawings`), reports its steps (`mockups.reportDrawing`) and pushes (`koklo design push S-05` or
  `mockups.push`). The Agents app (sprint 9) will list, pause and audit them; until then the select lists the person's
  tokens.
- **Koklo's check is computed on every new revision** and stored with it: the colours and fonts used are the charte's,
  the sheet's exact texts are all there, each acceptance criterion of the screen's features has its element, each
  state to code is drawn. "Aucun texte coupé ni chevauché" is measured by the browser that renders the mockup (the
  frame reports overflowing or overlapping elements); the push reports the static part and the canvas adds the
  measured part.
- **Marie validates a screen once for all its validated supports** ("sur ordinateur et téléphone"), from "Votre
  projet" › "Les écrans"; her change request and her pinned words reach the team in the Avis tab. The Review app's
  Design requests stay KO-1220.
- The module stays previewed (`KOKLO_PREVIEW_MODULES`), so `develop` stays releasable.

**Data**:

- Spec (written to Git like the rest of the Design): `design/mockups/S-nn.yaml` (screen, revision, supports drawn,
  `drawn_by` with kind `agent` | `koklo` | `person` and name, `pushed_by`, `at`, the check's result, `planned_for` and
  evolutions like screens), and one `design/mockups/S-nn/<support>.html` per support drawn. `spec_version: 5`, with
  its migration (nothing to move: the kind is new).
- Tables: `mockups_drawings` (session: screen, agent token or Koklo, steps, state `running` | `pushed` | `failed` |
  `abandoned`, started, ended), `mockups_comments` (screen, revision, support, element key or point, author, text,
  parent, resolved).

---

### KO-801 · Open the Mockups app and its screens by journey

**Module** `mockups` (new) · **Size** M · **Status** In review · **Depends on** KO-707, KO-708

**Screens**: `FinMaquettesADessiner` (frame, sidebar, empty canvas).

**Why**: the screens are drawn one by one in their own app, next to the Design that lists them (Jo's rule: Design
frames, Mockups draws).

**To build**
- The module `modules/mockups` (Kit module, previewed), its app icon (dark slate with the pen), its catalogs (fr, en)
  and its window, following "one window, one block": the sidebar "Maquettes · Écran par écran" lists the journeys of
  the validated screen list and their screens in order, each with its state ("validé", "chez Marie", "à relire", "en
  cours", "à dessiner"), the selected one highlighted; long titles end with an ellipsis.
- The screen's bar: breadcrumb "Maquettes › S-06 · Paiement de l'acompte", then "S-06", title, state chip ("À
  dessiner", "L'agent dessine", "À relire", "Chez Marie", "Validé"), the supports segment ("Téléphone", "Ordinateur",
  "Tablette": the supports kept, main first) and "Jouer".
- The dotted canvas, the empty frame of the main support with "Pas encore dessiné" / "Lancez un agent local, ou
  demandez à Koklo.", and the right pane with its tabs "Agent", "Retouche", "Avis" (filled by the next tickets).
- The window opens on the first screen to draw (else the first to review); it opens from the dock, from Koklo and from
  the Design sheet's "Ouvrir dans Maquettes" (shown from this ticket on). Before the screen list is validated, the
  window says "La liste des écrans n'est pas encore validée." with "Ouvrir le Design".
- Read operation `mockups.screens` (journeys, screens, state, whether a mockup exists, the supports kept).

**Acceptance criteria**
- Given a validated list of 14 screens in 3 journeys, when Awa opens Maquettes, then the sidebar shows the three
  journeys and the window opens on S-06, the first screen to draw.
- Given no validated list, then the window says so and offers to open the Design.
- Given a client, then `mockups.screens` is refused (the client reads her screens in "Votre projet").

**States to cover**: loading, error, no list, insufficient permissions, dark, narrow window (sidebar collapses).

**Operations**: `mockups.screens` (read, permission `design.read`).

**Data**: the module's tables above (migration), the spec kind `mockup` and its codec in `core/sync`.

**Out of scope**: drawing (KO-804, KO-805), rendering a mockup (KO-802).

**Built** (decisions to confirm with Jo):
- **The module.** `modules/mockups` (`requires: ["design"]`, previewed: `KOKLO_PREVIEW_MODULES` refuses `mockups`
  without `design`, whose screens it draws). It declares no permission of its own: reading is `design.read`, as the
  Design. Icon `draw` on dark slate (`#1e293b`). Tables `mockups_drawings` (who draws a screen, its steps, its state)
  and `mockups_comments` (a comment on a revision, a support, a point or an element, its replies, resolved or not),
  one migration; erasing a person deletes her comments and forgets her as the one who resolved a comment or launched
  a drawing.
- **The spec kind.** `mockups.mockup`, a design spec (`design/mockups/S-nn.yaml`, synced while the Design is previewed)
  with a stub schema (screen, revision, supports, who drew it, when); its key must match the file's name. KO-802 owns
  the format and the HTML beside it.
- **`mockups.screens`** reads the followed version's screens through `design.screens`, `design.journeys` and
  `design.supports` (`ctx.call`), the stored mockups and the running drawings. It leaves out screens set aside or
  still proposed, keeps the journeys' order and puts screens of no journey last. A screen's state is the Design's
  (`to_draw`, `to_review`, `with_client`, `validated`), or `drawing` while a drawing runs on a screen not yet
  validated. It opens on the first screen to draw, else the first to review, else the first. The client is refused
  (`Forbidden`, `mockups.error.teamOnly`: she reads her screens in "Votre projet").
- **Where it opens.** No desktop tile, as the Design (`desktop.page: "hidden"`): the board's dock keeps the project's
  journey. It opens from the Design sheet's "Ouvrir dans Maquettes" (shown only where the Mockups app is on), from a
  link to the app (`/screen/S-06`), from search ⌘K and from the dock once minimized. Koklo opening it on a screen,
  and a place on the desktop, are KO-1228.
- **The window.** The sidebar lists the journeys and their screens with their state; the screen's bar holds the id,
  the title, the state chip, the supports (only when more than one is kept) and "Jouer", which for now only toggles
  (KO-806 plays the journey). Below 620 px the sidebar gives way to a screen picker in the bar; where the window is
  too narrow for the pane (less than 520 px beside it), the pane comes under the canvas. The Agent tab lists what the
  agent reads; its brief and buttons, and the Retouche and Avis tabs, are the next tickets'.
- **`.ko-segmented--bar`** in `@koklo/ui`: the pill segment of a tool bar (the supports, the pane's tabs).
- **Boards.** `FinMaquettesADessiner` compared (sidebar and lights as `one-window-rule` drift; the Agent brief's
  details and bottom pending KO-804). `FinDesignFiche`'s "Ouvrir dans Maquettes" is now compared.

---

### KO-802 · Store a mockup and render it safely on each support

**Module** `mockups`, `design`, `core/sync` · **Size** L · **Status** In review · **Depends on** KO-801

**Screens**: `FinMaquettes` (phone frame), `FinMaquettesOrdinateur` (browser frame).

**Why**: a mockup is what the coding agent reproduces; it must be stored in the spec like the rest, and no mockup may
run code in the team's or Marie's browser.

**To build**
- The mockup format (see Decisions), its schema, parser, emitter and migration to `spec_version: 5`; a guide
  `docs/guides/mockup-format.md` (allowed tags and CSS, `data-k`, `data-criterion`, `data-state`, `data-goto`, the
  charte's tokens as CSS variables, size per support).
- The sanitizer (`core` or the module's domain, pure and tested): keeps the document's structure and inline CSS,
  drops scripts, event attributes, `javascript:` and external URLs, iframes, forms' actions; refuses a document above
  512 KB per support; reports what it removed.
- `mockups.save` (internal to the module, used by KO-804, KO-805, KO-807): writes a new revision (yaml + one html per
  support) in one spec transaction, sets the screen `to_review`, emits `mockups.revised`.
- The renderer (`@koklo/ui` or the module's UI): a sandboxed `iframe` (`sandbox` without `allow-scripts` nor
  `allow-same-origin`, `srcdoc`, CSP `default-src 'none'; style-src 'unsafe-inline'; font-src <Koklo fonts>;
  img-src data:`) inside the support's frame: phone (390 px, rounded dark frame), desktop (browser bar with the three
  dots and the site's address, 1280 px scaled to the canvas), tablet; scaled to fit the canvas, never cropped.
- The charte's fonts are served to the frame (the free fonts of KO-705, `@fontsource`).

**Acceptance criteria**
- Given a mockup with a `<script>` and an `onclick`, when it is saved, then both are removed and the revision says so.
- Given S-05 drawn on phone and desktop, when Awa switches "Ordinateur", then the desktop document shows in the browser
  frame, scaled, with the address of the project's site.
- Given a mockup, then the frame cannot run script nor reach Koklo's origin (test on the iframe's attributes and CSP).
- Given a spec at version 4, when it syncs, then it migrates to 5 without change.

**States to cover**: not drawn, one support drawn out of two ("Pas encore dessiné sur ordinateur"), too large, dark
(the frame keeps the mockup's own colours).

**Operations**: `mockups.mockup` (read: revision, supports, html per support, `drawn_by`, check; `design.read`).

**Data**: spec kind `mockup` (`design/mockups/S-nn.yaml` + `S-nn/<support>.html`), `spec_version: 5`.

**Out of scope**: the check (KO-803), comparing revisions (KO-810).

**Built** (decisions to confirm with Jo):
- **The format.** Two spec kinds: `mockups.mockup` (`design/mockups/S-05.yaml`: screen, revision, supports, `drawn_by`,
  `pushed_by`, `at`, `address`, `removed` per support, `check`) and `mockups.document` (`design/mockups/S-05/phone.html`,
  512 KB at most), so one entity stays one file. `spec_version: 5` is format 4 plus these files: a commit holding a
  mockup raises a format 4 repository to 5 changing only `koklo.yaml` (and a format 3 one straight to 5). The guide is
  `docs/guides/mockup-format.md`. A revision that redraws one support keeps the others' documents.
- **The site's address** is stored with each mockup (`address`, without its scheme), given by whoever pushes it: no
  spec file holds the project's site address yet (KO-1229).
- **The sanitizer** lives in the module's domain (`sanitizeDocument`, parse5: the spec format package may only depend
  on zod and yaml). Allow lists of elements, attributes and CSS; unknown elements are unwrapped; `href` only to an
  anchor (`data-goto` links screens); images only as `data:`. It runs on every save and again on every read, since a
  document pushed through git is read as it is. Idempotent.
- **Saving** is `saveMockup` (exported for KO-804, KO-805, KO-807, not an operation): it writes in the caller's spec
  transaction, emits `mockups.revised` and calls, last, a new operation `design.markScreenDrawn` (`design.write`,
  three doors, the client refused) which sets the screen `to_review`: the Design stays the owner of screen states. A
  screen Marie had validated goes back to "À relire" too; sending it back to her is KO-808's.
- **`mockups.mockup`** reads the current revision with each support's HTML (or `tooLarge` and its size). Team only,
  like `mockups.screens`: Marie's read is KO-808's.
- **The frame.** `sandbox=""` and `srcdoc`, and first in the head the policy `default-src 'none'; style-src
  'unsafe-inline'; font-src data:; img-src data:; form-action 'none'; base-uri 'none'`. The charte's fonts are not
  served from Koklo's origin to the frame, as the ticket said, but read by the window and handed over as `data:` URLs
  (`webFontFaces` in `@koklo/ui`: latin and latin-ext, upright), so the frame reaches nothing at all. A document is laid
  out at the width of its support in `design.supports` (desktop 1440 px, not the ticket's 1280) and scaled to the
  canvas; the browser bar shrinks its margins in a narrow window. The mockup keeps its own colours in the dark theme.
- **Demo and seed.** S-05 on phone and desktop in the salon's charte (`src/demo/fin-mockups.ts`), seed state
  `mockups-relire`, demo states `mockupsRelire`, `mockupsOrdinateur` and `mockupsUnSupport`.
- **Boards.** `FinMaquettes` and `FinMaquettesOrdinateur` compared for the canvas; the frame's region is a drift
  (KO-1226: the board draws S-05 in Georgia, the frame in Fraunces and Inter). "Dessiné par…" and the buttons are
  pending (KO-806), "Contrôle de Koklo" pending (KO-803).
- **Follow-ups**: KO-1229 (the project's site address), KO-1230 (italic and other scripts' font faces in the frame);
  KO-1226 now covers the Mockups boards.

---

### KO-803 · Let Koklo check a mockup

**Module** `mockups` · **Size** M · **Status** In review · **Depends on** KO-802

**Screens**: `FinMaquettes` (card "Contrôle de Koklo").

**Why**: the team should not review by eye what a machine can check: the charte, the exact texts, the criteria and the
layout.

**To build**
- The check, pure and tested, run by `mockups.save` and stored with the revision: "Couleurs et textes de la charte,
  rien d'autre" (every colour is a charte colour or derived from one, every font a charte font), "Les 4 critères de
  F-007 ont leur élément" (one line per feature: each criterion has an element with `data-criterion`), "Tous les
  textes de la fiche sont là" (else the missing ones), "Les états à coder sont dessinés" (else the missing ones, e.g.
  "Le message « téléphone mal écrit » n'est pas dessiné").
- The layout check: the renderer measures, in the frame, the elements whose text overflows or that overlap another, on
  each support, and reports "Aucun texte coupé ni chevauché, sur les deux supports" or the elements at fault (outlined
  on the canvas when the line is hovered).
- The card "Contrôle de Koklo" in the Agent tab: a green check per passed line, an orange mark per warning; a warning
  never blocks "Valider, envoyer à Marie".

**Acceptance criteria**
- Given a mockup using `#ff0000` outside the charte, then the check says which colour and where.
- Given F-007 with 4 criteria and 3 elements marked, then the line says "3 critères sur 4" and names the missing one.
- Given a state "téléphone mal écrit" not drawn, then the line is a warning with its name.
- Given a text that overflows its box on the phone, then the measured line names it.

**States to cover**: all passed, warnings, check unavailable (old revision without check), dark.

**Operations**: `mockups.check` (read: the stored check of a revision; `design.read`).

**Out of scope**: comparing the built screen with its mockup (sprint 9).

**Built** (decisions to confirm with Jo):
- **The static check** is `checkMockup` (`modules/mockups/src/domain/check.ts`, pure, parse5 and a small CSS reader),
  run by `saveMockup` on every support of the new revision (the kept ones too) and stored in the yaml's `check`. It
  reads the charte through `design.system` and the sheet through `design.brief` (texts, states, criteria counts);
  what cannot be read is left out, the save never fails on it (`nocharte` when there is no charte). Lines: `charte`,
  `criteria:F-007` per feature, `texts` (only when the sheet lists texts), `states` (only when it lists states). The
  stored line gained `count` and `items` (value, kind, support, selector) beside `detail` (English, for the agents):
  the card words them from the catalog.
- **"Derived from a charte colour"**: the same hue within 30° in OKLCH and no more chroma than the charte colour (plus
  0.02), or a grey (chroma below 0.025, white and black included). The salon's `#6b5f68` and `#eadfd9` pass, a pure
  red does not. Fonts: every named family must be a charte font or its fallback; generic families are free.
- **Criteria are marked by position** (`F-007.2` is F-007's second criterion) since `design.brief` gives counts, not
  the criteria's numbers; a criterion marked on any support counts (the desktop of S-05 has no SMS reminder). Texts
  and states also count on any support. A state is drawn when an element's `data-state` is its name or its slug
  (`telephone-mal-ecrit`). A state written `Message « … »` (or in guillemets) is a message: "Le message « … » n’est
  pas dessiné", any other "L’état « … » n’est pas dessiné". The demo's S-05 state is "Message « téléphone mal écrit »"
  (added to board FinDesign's Design), so the demo gives exactly the board's four lines. Follow-up KO-1231 (criteria by
  their own number, states with a kind).
- **The layout check is measured in a hidden copy, not in the frame.** The frame (`sandbox=""`) has an opaque origin,
  so the window can read nothing from it and it can send nothing. The canvas renders, for each support drawn, a second
  `iframe` with the same `srcdoc`, the same policy and `sandbox="allow-same-origin"` only (`PROBE_SANDBOX`), off-screen,
  `inert`, `aria-hidden`: no script can run in it (no `allow-scripts`: no inline script, handler or `javascript:`
  URL), it fetches nothing, nobody can reach it, so the origin gives the document nothing; it only lets the window
  read its layout once its fonts are ready. Measured (`ui/render/layout.ts`): a text cut by a box that clips it or the
  page's width, two texts covering each other by more than 3 px. The line is added by the card ("Aucun texte coupé ni
  chevauché, sur les deux supports" or the elements at fault) and not stored: the push prints the static part
  (follow-up KO-1232 to keep the measure and print it in the CLI).
- **The card** "Contrôle de Koklo" replaces, for a drawn screen, what the agent reads in the Agent tab: green check,
  orange mark (Koklo's `--ko-green` and `--ko-amber-text`, as the boards draw them), the measured line before the states;
  hovering or focusing a line outlines its elements on the canvas (measured faults, the selectors of colours outside
  the charte), from the hidden copy's layout. "Koklo n’a pas contrôlé cette version" for a revision without check. No
  button in it: a warning never blocks.
- **`mockups.check`** (read, `design.read`, three doors): the check stored with the current revision, `null` for one
  saved before; an earlier revision is refused (it is in the spec's history), a screen not drawn too, the client too.
- **Demo.** `S05_CHECK` is computed by the module from its sample; `&mockups=faults` (`mockupsAlertes`) and
  `&mockups=unchecked` (`mockupsSansControle`), with their dark twins; the seed stores the check.
- **Boards.** The card matches FinMaquettes and FinMaquettesSombre (lines, wraps, icons, colours, spacing, checked side
  by side) but stands 48 px higher until KO-806 puts "Dessiné par…" above it, so its region stays pending for KO-806.
- **Follow-ups**: KO-1231, KO-1232.

---

### KO-804 · Draw a screen with a local agent: brief, launch, progress, `koklo design push`

**Module** `mockups`, `apps/cli`, `core/mcp` · **Size** L · **Status** In review · **Depends on** KO-803

**Screens**: `FinMaquettesADessiner`, `FinMaquettesEnCours`.

**Why**: Jo's rule: a local agent draws the mockup on the developer's machine and sends it to Koklo; the team follows it
step by step.

**To build**
- Agent tab of a screen to draw (`FinMaquettesADessiner`): "Attaquer cet écran", "L'agent lit avant de dessiner :", "La
  charte" (validated by Marie on …), "Les fonctionnalités" (F-016, F-011 et leurs critères), "Les données" (the screen's
  data, or "les champs du livrable Données" once it exists), "Les écrans voisins" ("pour garder le même parcours");
  then "Agent local" with the select of the person's agent tokens, "Lancer le dessin" and "Dessiner avec Koklo"
  (KO-805). Without a token, the select says "Aucun agent branché" with how to create one.
- "Lancer le dessin" opens a drawing session for the token (`mockups.startDrawing`); the chip becomes "L'agent
  dessine", the sidebar "en cours". The Agent tab (`FinMaquettesEnCours`): "Claude Code dessine", "Sur le poste de
  Léa, depuis 3 min", the steps reported by the agent ("A lu la charte validée", "A lu F-007 et 4 critères", "A lu les
  champs du livrable Données", "Dessine sur téléphone", "Puis sur ordinateur"), "Rien à faire : l'écran s'affiche ici
  dès que l'agent l'envoie." and the command `koklo design push S-05`. The canvas shows what is already pushed, else a
  skeleton. The page updates live (the session's events).
- For the agent: `mockups.drawings` (the sessions waiting for this token), `mockups.reportDrawing` (a step),
  `mockups.push` (the html per support; ends the session, saves a revision drawn by the agent, runs the check); `design.brief`
  now returns the mockup (revision and html) and the drawing instructions (the format guide, in English). The MCP
  server and Koklo's agent expose them (parity).
- CLI: `koklo design push S-05 [--phone file] [--desktop file] [--tablet file]` (defaults: the files `koklo design
  pull` left in `.koklo/screens/S-05/`, now also `instructions.md`), printing the check; `koklo design pull` writes the
  current mockup's html when there is one.
- A session with no step for 30 min is shown "L'agent ne répond plus" with "Relancer" and "Abandonner".

**Acceptance criteria**
- Given Léa's token "Claude Code · poste de Léa", when Awa launches the drawing of S-05, then the session waits for that
  token and the sidebar says "en cours".
- Given the agent reports two steps, then the Agent tab shows them checked without reloading.
- Given `koklo design push S-05` with two files, then a revision is saved, the screen is "À relire" and the CLI prints
  the check.
- Given a token without `design.write`, then the push is refused.

**States to cover**: no agent, session running, silent agent, push refused, dark.

**Operations**: `mockups.startDrawing`, `mockups.abandonDrawing`, `mockups.reportDrawing`, `mockups.push` (permission
`design.write`), `mockups.drawings` (read).

**Out of scope**: listing, pausing and auditing agents (Agents app, sprint 9).

**Built** (decisions to confirm with Jo):
- **Only the person's own tokens.** The select lists `agents.listTokens`, which gives a person her own tokens only, and
  `mockups.startDrawing` refuses a token that is not the caller's or is revoked (`mockups.error.noToken`). So the first
  criterion holds for Léa launching on her own machine, not for Awa launching on Léa's: a teammate's agents need the
  Agents app (sprint 9), follow-up KO-1234. "Sur le poste de Léa" is the first name of who launched the session;
  "Claude Code dessine" is the token's name before " · ". The name is kept on the session (`agent_name`, migration
  `0001`) so a revoked token still reads.
- **One session per screen.** Launching again (or "Relancer") abandons the running session of the screen and opens a
  new one. The agent sees only its token's sessions (`mockups.drawings`), abandons or reports only its own
  (`mockups.error.otherAgent`); the team sees them all. A session ended refuses reports (`mockups.error.drawingEnded`).
- **Steps are the agent's whole list.** `mockups.reportDrawing` takes the list of steps (at most 20), each `done`,
  `current` or `next`, and replaces the session's list, keeping a step's time when it did not change: the agent says
  "Puis sur ordinateur" before drawing it, as the board shows. Silent after 30 min without a report (from the start
  when there is none), computed when read; "Relancer" opens a new session on the same token, "Abandonner" ends it.
- **`mockups.push`** (`design.write`, three doors) takes one html per support, saves through `saveMockup` (sanitized,
  checked, a new revision, the screen back to "À relire") and ends the agent's running session as `pushed`. A push
  without a session is allowed (a person or an agent pushing a file it drew apart): `drawn_by` is then the person
  (kind `person`) or the token's agent. It returns the revision, what the sanitizer removed and the check.
- **Instructions.** `mockups.instructions` (read) writes the drawing guide in English from the kept supports (widths,
  document rules, `data-k` and the check's keys, reporting steps, pushing), and `design.brief` now returns it with the
  current mockup (`not_drawn` or `drawn`, revision, the html of each support; a document too large is left out) and
  who validated the charte and when (`system.validated`). `koklo design pull` writes `instructions.md` and each
  support's html beside `brief.md`; `koklo design push S-05` sends the files it finds there, or `--phone`, `--desktop`,
  `--tablet`, and prints the version, what was removed and Koklo's check.
- **A fix in the save.** `ctx.call` runs a nested operation in its own transaction, so `design.markScreenDrawn` called
  after the spec writes waited forever on the project's spec lock (found by the push's integration test). It is now
  called before them: a save that fails afterwards leaves the screen "À relire" without a new revision. Follow-up
  KO-1236 (nested writes in the caller's transaction).
- **Live updates.** Module events now reach the web (`module.event` on `/events`, relayed as `framing.changed` was):
  the desktop tells every module window that the project changed (debounced), and the Mockups window reads its
  screens and the session again. `mockups.drawingChanged` is emitted on start, report, abandon and push.
- **The canvas while drawing** shows the revision already pushed, else a static skeleton of the support in the frame
  ("L’agent dessine S-05…"): the agent sends nothing before its push, so the partial drawing the board shows is
  follow-up KO-1233. The state chip "L’agent dessine" is neutral grey, as the board draws it.
- **"Dessiner avec Koklo"** is rendered (a quiet text button) and only says "Koklo dessinera bientôt les écrans
  lui-même.": KO-805 wires it. The Agent tab, its select and buttons only show to `design.write`.
- **"Les données"** says "les champs de la fiche de l’écran" (or "aucune donnée sur la fiche"): the Data deliverable
  does not exist yet (follow-up KO-1235), so that line stays a `KO-1235` drift.
- **Demo.** `&mockups=drawing` (`mockupsEnCours`), `&mockups=silent` (`mockupsSilencieux`), `&mockups=noagent`
  (`mockupsSansAgent`), with their dark twins.
- **Boards.** FinMaquettesADessiner: the charte, features, neighbours and the agent picker are now compared. FinMaquettesEnCours
  compared: the card, its steps and the command match; the phone frame is a KO-1233 drift (the board shows the
  partial drawing), the avatar an `avatar-tone` drift (its tone comes from the name, as everywhere in Koklo).
- **Follow-ups**: KO-1233, KO-1234, KO-1235, KO-1236.

---

### KO-805 · Draw a screen with Koklo

**Module** `mockups`, `core/agent` · **Size** M · **Status** In review · **Depends on** KO-804

**Screens**: `FinMaquettesADessiner` ("Dessiner avec Koklo"), `FinMaquettesEnCours` (Koklo as the drawer).

**Why**: a team without a local agent still gets its screens drawn, with the organization's AI key.

**To build**
- `mockups.draw` (an `asksKoklo` action): Koklo reads the brief (charte, features and criteria, data, neighbour
  screens' mockups, the format guide) and writes the html of each support kept, proportionate (rule `cadrage-libre`).
  The session is a drawing session by Koklo; the Agent tab says "Koklo dessine" with its steps. The result goes through
  `mockups.save` (sanitizer, check); when the static check fails, Koklo gets one retry with the check's findings.
- Errors in Koklo's words (no key, provider refused, too long), the screen left as it was.

**Acceptance criteria**
- Given S-06 to draw and a configured key, when Awa presses "Dessiner avec Koklo", then a revision drawn by Koklo is
  saved on phone and desktop and the screen is "À relire".
- Given a first answer using a colour outside the charte, then Koklo retries once with the finding.
- Given no AI key, then the button says why and links to the Settings.

**States to cover**: drawing, failed, no key, dark.

**Operations**: `mockups.draw` (action, `design.write`, asks Koklo).

**Built** (decisions to confirm with Jo):
- **The model runs in `prepare`**, before the write's transaction, as `design.proposeScreens`. The session is opened
  (`mockups.startDrawing` with the new `drawer: "koklo"`) and its steps reported (`mockups.reportDrawing`) through
  `ctx.call`, each in its own transaction, so the card and its steps reach the windows while Koklo draws. `run` then
  saves through `saveMockup` and ends the session as `pushed` in the save's transaction. `mockups.save` of the ticket
  is KO-803's `saveMockup`.
- **The brief Koklo reads**: the sheet and the format rules of `mockups.instructions` (English instructions,
  `src/agent/instructions.ts`, "L'essentiel" by default, rule `cadrage-libre`), the charte (colours with name and usage,
  the two typefaces), each feature's criteria numbered by position as the check counts them (`functional.get`), and
  the screens before and after in the journey with the HTML of their main support (cut at 24 000 characters), so a
  screen reads like its neighbours. Koklo writes in the project's language.
- **A bigger answer.** `askKoklo` takes `size: "document"` (32 000 output tokens, 2 minutes, the ceilings of
  `core/llm`), for a page per support; an answer cut at the limit is now "too long" rather than invalid JSON.
- **One retry, on what Koklo can fix.** A colour or font outside the charte, a criterion, a text or a state missing
  (`fixableFindings`): Koklo draws again once with the findings and its first drawing. No charte validated and
  criteria not counted are not its to fix. A second answer out of shape keeps the first drawing; a drawing that still
  warns is saved with its warnings (a warning never blocks, as a push).
- **Errors in Koklo's words**, the session ended `failed` (`reportDrawing` takes `failed: true`) and the screen left as
  it was: no key (`kit.error.agentUnavailable`, with "Ajouter une clé dans les Réglages", which opens the Settings),
  the provider refused (new `kit.error.agentRefused`: refusal, key rejected, quota, rate limit; with the same link),
  too long (new `kit.error.agentTooLong`: cut answer, timeout, context too long), the month's budget, an answer that is
  not one page per support (`mockups.error.drawingInvalid`). The module's window cannot know beforehand whether the
  organization has a key, so the button says why after the press (follow-up KO-1238); the session opens briefly then.
- **Who is who.** `drawn_by` is `{ kind: "koklo", name: "Koklo" }`, `pushed_by` the person who asked. A Koklo session
  keeps the agent token that asked, if one did, and local agents never see Koklo's sessions (`mockups.drawings`, the
  push). On Koklo's own door the conversation already is a model run: Koklo passes `documents` it drew itself;
  without them the call is refused (`kit.error.agentNested`) before any session opens.
- **The window.** While the call runs the window shows the Koklo card at once ("Koklo dessine", "Demandé par Awa,
  depuis 1 min", its steps, "Rien à faire : l’écran s’affiche ici dès que Koklo a fini, contrôlé.", Koklo's mark, no
  command) and the chip "Koklo dessine"; "Relancer" on a silent Koklo session draws again; success is announced.
- **Server-side texts.** The platform's translator holds only the Kit's catalog, so the step labels are built from the
  module's own catalog in the person's language (`bindMessages`); follow-up KO-1237.
- **KO-1236 not made worse**: `run` adds no nested write after the spec writes; a failed save reports the failure
  through `ctx.call` on the session row, which the transaction did not touch.
- **The simulated AI** (`KOKLO_LLM=fake`) draws any screen from the framed brief (charte, texts, criteria, states,
  `data-goto` to the next screen): the development stack and the design journey draw S-06 without a key.
- **Demo.** `&mockups=koklo` (`mockupsKokloDessine`), `&mockups=nokey` (`mockupsSansCle`), with their dark twins,
  checked by hand (no board of their own).
- **Boards.** FinMaquettesADessiner and FinMaquettesEnCours stay compared (the button and the card are the agent's,
  Koklo's variant differs by its name, mark and text).
- **Follow-ups**: KO-1237, KO-1238; the partial drawing while Koklo draws joins KO-1233.

---

### KO-806 · Review a drawn screen, on each support, and play the journey

**Module** `mockups` · **Size** M · **Status** In review · **Depends on** KO-803

**Screens**: `FinMaquettes`, `FinMaquettesOrdinateur`.

**Why**: the team looks at the screen as the client will, checks it, and sends it to Marie only when it is right.

**To build**
- Agent tab of a screen to review: "Dessiné par Claude Code" (or "par Koklo", "retouché par Awa"), "Envoyé par Léa il
  y a 4 min · version 2", the check (KO-803), then "Valider, envoyer à Marie" and "Demander une retouche" (opens the
  Retouche tab).
- "Valider, envoyer à Marie" (`mockups.sendToClient`): the screen is "Chez Marie" and she is notified (Koklo's
  notification, in her language); refused while a support the client validates on is not drawn.
- "Jouer": the canvas plays the journey: a click on an element with `data-goto` opens that screen's mockup on the same
  support; "Quitter" and Escape leave; a screen not drawn yet shows its placeholder.
- Keyboard: up and down move between screens in the sidebar.

**Acceptance criteria**
- Given S-05 drawn on phone and desktop, when Awa presses "Valider, envoyer à Marie", then S-05 is "chez Marie" and
  Marie gets a notification.
- Given S-05 drawn on phone only while desktop is validated by the client, then sending is refused with the reason.
- Given "Jouer" on S-04 and a click on "Continuer" (`data-goto="S-05"`), then S-05 shows.

**States to cover**: not drawn on one support, playing, refused, dark, phone (the team's window on a narrow screen).

**Operations**: `mockups.sendToClient` (permission `design.write`).

**Built** (decisions to confirm with Jo):
- **The Design stays the owner of screen states.** `mockups.sendToClient` (`design.write`, three doors,
  `irreversible`: it tells the client, so an agent's call waits for the person's confirmation, as `design.sendSystem`)
  reads the current revision, refuses it while a support kept with `clientValidates` is not drawn
  (`mockups.error.supportsMissing`, naming the first missing support and how many others), then calls a new
  `design.markScreenSent` (`design.write`, a plain write: only a screen `to_review` moves to `with_client`; one already
  with her stays, `to_draw` and `validated` are refused, a signed or frozen version too). Only then it tells her.
  Koklo's warnings never block. A screen already with her answers `changed: false` and she is not told twice.
  `design.markScreenSent` is on the doors like `design.markScreenDrawn`, so an agent could call it directly without
  the check or the confirmation: follow-up KO-1240 (internal operations).
- **Marie's notification** is a stored message of the module's catalog (`mockups.notice.sent`: "Awa vous envoie
  l’écran « Vos coordonnées » à valider", "Votre projet · Les écrans"), read in her language when her bell renders it;
  it goes to `holding: design.validate` (the client side) and opens `idea` at `/design/ecrans/S-05` (her screen in
  "Votre projet", KO-710; the path is written in the module, which may not import the Design's domain). Her page for the
  screen is KO-808's. As KO-1236 says, `ctx.call` commits the Design's write on its own: a notification that failed
  afterwards would leave the screen with her, untold.
- **The Agent tab of a drawn screen**: "Dessiné par Claude Code" (the token's name before " · "), "Dessiné par
  Koklo" (Koklo's mark when no person sent it), "Retouché par Awa" (kind `person`); then "Envoyé par Léa il y a 4 min ·
  version 2" (first name of who sent it; "le 3 févr." past two days; without a sender, "Envoyé il y a…"). The avatar is
  the sender's (`avatar-tone` drift, as FinMaquettesEnCours). Koklo's check below it, then at the pane's foot "Valider,
  envoyer à Marie" and "Demander une retouche", which opens the Retouche tab (its content is KO-807's). A refusal
  shows its reason above the button. A screen with Marie or validated shows a sentence instead of the buttons
  ("Relancer Marie" of the board's other state is left to KO-808). Only `design.write` sees the buttons.
- **The check card now follows the board's own structure** (title 14 px, lines at line height 1.4, 8 px apart, icons
  18 px with no offset): it matches FinMaquettes to the pixel but one line.
- **Jouer.** The frame the team sees keeps `sandbox=""`: no script, an opaque origin, so a click in it reaches nobody
  and the window can read nothing from it. While the journey plays, a layer of the window lies over the page and
  catches every press; each `data-goto` element gets a transparent button of its own (`Continuer vers le paiement :
  ouvrir S-06`, reachable with Tab), laid where KO-803's hidden measuring copy (same document, same size, same fonts,
  `allow-same-origin` and still no script) puts the element (`gotoLinksOf` in `layout.ts`, `links()` of the probe). A
  press opens that screen on the same support and keeps playing; a screen not drawn (or not on this support) shows its
  placeholder; a press elsewhere shows the links for a moment; a link to a screen that is not in the list gets no hit
  area. "Jouer" reads "Quitter" while playing; Escape leaves too. The layer keeps the page at its top while playing (a
  scroll would move the page away from its hit areas): follow-up KO-1239 for pages taller than their screen.
- **Keyboard.** Up and down on a screen of the sidebar open the screen above or below and the focus follows it; the
  arrows keep their meaning everywhere else (supports, tabs, fields).
- **Demo.** `mockups.sendToClient` answers as the module (refused for `&mockups=phoneonly`); demo states `mockupsJouer`
  (S-05's button followed to S-06, playing) and `mockupsRefus` (the refusal), with their dark twins, checked by hand,
  as the narrow window (the pane under the canvas).
- **Boards.** FinMaquettes and FinMaquettesOrdinateur: "Dessiné par…", the check card and the two buttons are now
  compared; the avatar is an `avatar-tone` drift.
- **Follow-ups**: KO-1239, KO-1240.

---

### KO-807 · Retouch a screen by hand or by asking the agent

**Module** `mockups` · **Size** L · **Status** In review · **Depends on** KO-806

**Screens**: `FinMaquettesRetouche`.

**Why**: Jo's rule: a simple manual edit for the small things, the agent for the rest; every retouch is a new version
Marie validates again.

**To build**
- Clicking an element of the mockup (one with `data-k`) selects it (blue outline) and opens the Retouche tab: its name
  ("Bouton « Continuer vers le paiement »"), "Sélectionné sur la maquette", then "Texte", "Composant" (the charte's
  components), "Marge au-dessus" (px); saving writes a new revision "retouchée par Awa" on every support that holds the
  element.
- "Ou décrivez la retouche à l'agent" (placeholder "Par exemple : sur téléphone, le bouton reste visible en bas."),
  "Envoyer à l'agent": a drawing session with the request, for the agent chosen (local token or Koklo), starting from
  the current revision; "Une retouche crée une nouvelle version de l'écran. Marie la revalide."
- A retouch on a screen "Chez Marie" or "Validé" sends it back to "À relire"; Marie's validation stays on the old
  revision in the history.

**Acceptance criteria**
- Given the button selected, when Awa changes its text and saves, then a revision 3 is saved with the new text on phone
  and desktop, and the check runs again.
- Given a retouch request sent to Koklo, then Koklo draws a new revision from the current one.
- Given S-04 validated by Marie, when Awa retouches it, then it is "À relire" again.

**States to cover**: nothing selected ("Touchez un élément de la maquette"), element on one support only, saving,
error, dark.

**Operations**: `mockups.retouch` (`design.write`), `mockups.askRetouch` (`design.write`, asks Koklo when Koklo draws).

**Built** (decisions to confirm with Jo):
- **Selecting on the canvas.** The frame keeps `sandbox=""`: while the Retouche tab is open on a drawn screen, a layer
  of the window lies over the page, as for "Jouer", and each element with a `data-k` gets a hit area of its own, laid
  where KO-803's hidden measuring copy puts it (`keyedElementsOf`, the probe's `elements()`: tag, text, `data-component`,
  margin above and corner radius as laid out). An element inside another lies over it, so a press finds the innermost.
  A hit area is at least 24 × 24 px around its element's centre (WCAG 2.2 target size, axe found lines of small text
  drawn at the canvas's scale thinner than that); the outline keeps the element's own box.
  The selected element wears the board's blue outline with a white line, its radius following the element's. The layer
  is on only in the Retouche tab, not on every tab as the ticket says: it would stop the page from scrolling
  everywhere else (the frame cannot be scrolled from the window). `Demander une retouche` (KO-806) opens the tab.
  KO-1239 now covers pages taller than their screen here too.
- **The tab.** The element's name is its kind, from its tag ("Bouton", "Champ", "Lien", "Titre", "Texte", "Image",
  "Liste", "Bloc"), and its text ("Bouton « Continuer vers le paiement »"); "Seulement sur téléphone : la retouche ne
  change que ce support." when no other support holds it. "Texte" is hidden for an element holding several texts (a
  field with its label and value: each is retouched by its own key). "Composant" lists the charte's components and
  "Aucun composant". "Marge au-dessus" shows the margin as laid out on the support shown (`24 px`). The board has no
  button that saves the fields: "Enregistrer la retouche" appears under them once one changed.
- **`mockups.retouch`** (`design.write`, three doors, `src/operations/retouch.ts`): the text (an input's `value`) and
  the component change on every support whose document holds the element; the margin only on the support given (the
  tab gives the one shown: each support has its own scale). A component is written as `data-component`, a new
  optional key of the format, and, when the charte sets its look by hand (KO-705), drawn with it as inline style
  (fill, text colour, size, weight, radius, height, inline padding); a component drawn from its tokens only changes
  the name. The margin is an inline `margin-top`. The document is parsed with parse5, changed and written back, then
  sanitized and checked again by `saveMockup`; the revision is drawn by `{ kind: "person" }` ("Retouché par Awa"; a
  token's agent or Koklo when they call it). The revision read is sent back: a newer one refuses the retouch.
- **`mockups.askRetouch`** (`design.write`, `asksKoklo`, three doors): for a local agent, a drawing session like
  `Lancer le dessin` carrying the request, the element and the revision it starts from (table `mockups_drawings`,
  migration `0002`; `retouch` in `mockups.drawings`, the instructions say to change only what is asked); the agent
  pushes as for a drawing. For Koklo, `mockups.draw`'s work (now `kokloDrawing` and `saveKokloDrawing`) with the
  request as the person's words and the current documents as data (`retouchData`), one retry on the check as for a
  drawing. The Agent tab then follows the session; its card quotes the request.
- **The agent chosen.** The board draws no choice, so a compact "Agent" select under the note lists the person's
  local agents and Koklo; the one that drew the current revision comes first when it is hers (or Koklo), else her
  first agent, else Koklo. A drift on the board (KO-1241).
- **Back to "À relire".** `saveMockup` already sends a screen with Marie or validated back to `to_review`
  (`design.markScreenDrawn`); her validation stays on the old revision in the spec's history. Telling her that a
  screen she validated changed is KO-808's.
- **Demo.** S-05's sample now names its button's component (`data-component="Bouton principal"`) and its margin above
  on the phone (24 px, no visible change). Demo states `mockupsRetouche` (the board), `mockupsRetoucheRien`,
  `mockupsRetoucheUnSupport` and `mockupsRetoucheErreur` (`&mockups=retouchfail`), with their dark twins, checked by
  hand, as the narrow window (the pane under the canvas).
- **Also fixed**: the i18n check failed on the push command written in the Agent tab's JSX since KO-804; it is now a
  constant.
- **Boards.** FinMaquettesRetouche compared: the tabs, the element's fields and the agent's part match (0.3 % and
  0.5 %); the frame is a `KO-1226` drift, the agent picker a `KO-1241` drift.
- **Follow-ups**: KO-1241 (redraw the board with the agent picker and the save button), KO-1242 (`koklo design pull`
  writes the retouch); KO-1239 extended.

---

### KO-808 · Let Marie validate a screen on her phone and her computer, or ask for a change

**Module** `mockups`, `design` · **Size** M · **Status** In review · **Depends on** KO-806

**Screens**: `FinMarieEcran`, `FinMarieEcranValide`, `FinMarieEcranSombre`, `FinMarieEcrans` (the screens now open).

**Why**: Jo's rule: Marie validates each screen on her computer and on her phone, in her words, without seeing code.

**To build**
- In "Votre projet" › "Les écrans", a screen "À valider" opens: back button, title, purpose, "Sur téléphone" and "Sur
  ordinateur" side by side (the supports she validates on), each in its frame; "Valider l'écran", "Demander un
  changement", "Ou touchez un endroit de l'écran pour laisser un mot à l'équipe." On a phone, the supports stack.
- Validated: "Vous avez validé cet écran le 6 févr., sur ordinateur et téléphone." (`FinMarieEcranValide`); the screen
  is "Validé par Marie" for the team, the revision and its validation kept.
- "Demander un changement": her text (same pattern as KO-505); the screen goes back to "À relire" with her request in
  the Avis tab.
- `design.clientScreens` now reports the screens ready and the count waiting for her; the desktop's attention badge
  counts them.

**Acceptance criteria**
- Given S-04 "Chez Marie", when Marie validates it, then the team sees "Validé par Marie" and her validation records the
  revision and the supports.
- Given Marie asks for a change, then S-04 is "À relire" and the team reads her request.
- Given Marie on a phone, then both supports show one under the other and "Valider l'écran" stays reachable.

**States to cover**: loading, error, validated, change sent, phone, dark.

**Operations**: `mockups.validate`, `mockups.requestChange` (client permission on her shared project).

**Built** (decisions to confirm with Jo):
- **Where the page lives.** Her screen page stays in the Design's client view (KO-710,
  `modules/design/src/ui/client/client-screen-page.tsx`), but the Design cannot import the Mockups module (Mockups
  requires the Design). So the sandboxed renderer (`MockupFrame`, the frame geometry and the frame document) moved from
  `modules/mockups/src/ui/render/` to `@koklo/ui` (`core/ui/src/mockup/`), and the page calls the Mockups operations by
  id. Nothing checks those ids at build time: KO-1244.
- **Three operations, three doors.** `mockups.clientScreen` (read, `design.read`): what she reads of a screen sent to
  her (title, purpose, state, revision, each support she validates on sanitized, her validation of this revision,
  `canAnswer`), never Koklo's check, the drawer or the older revisions, since `mockups.mockup` stays team only.
  `mockups.validate` (irreversible, `design.validate`) takes the revision she read, refuses a newer one
  (`mockups.error.screenChanged`) and the agency side (`mockups.error.clientOnly`). `mockups.requestChange` (write,
  `design.validate`) takes her words, cleaned as in KO-703. Both move the state through two new Design operations,
  `design.markScreenValidated` and `design.markScreenChangeRequested` (client only, from `with_client`), called before
  the spec write as `saveMockup` does (KO-1236), and tell the team in their bell.
- **Where her answers are kept.** Her validation is written on the mockup yaml (`validated`: by, at, revision,
  supports; a new optional key of the format, documented in the mockup format guide). It is carried to the next
  revisions but counts only for the revision it names, so a screen she validated then retouched goes back to "À
  relire", then to her when sent again, told it was retouched and waits for her again (`mockups.notice.resent`). Her request is a row of
  `mockups_comments` with the new `kind` `change` (migration `0003`, `support` now nullable), shown in the team's Avis
  tab as "Les changements demandés" (a plain list until KO-809 brings pins and answers); the pane's foot says "Validé
  par Marie le 6 févr., sur ordinateur et téléphone." once she validated the current revision.
- **The supports.** Those she validates on (`design.clientScreens`' `validatesOn`), every support drawn when she
  validates on none; the validated sentence names them computer first ("sur ordinateur et téléphone"), as the board.
  The frames use the renderer's default widths (390, 1440, 768 px), not the Supports page's own widths.
- **The desktop's card.** A client group's `attention` may now be a list (`core/kit`); the Design adds a second source,
  one line while screens wait for her ("L’écran « Choix du créneau » attend votre avis", or "2 écrans attendent votre
  avis"; `design.clientScreens`' new `next` and `canValidate`), opening that screen, or the list when several wait.
- **Phone.** Below 560 px the two supports stack and the buttons follow. At 390 px the client window keeps its own
  sidebar (KO-710), which leaves the page about 100 px: the frames are small but "Valider l’écran" stays reachable by
  scrolling. The window's phone layout belongs to KO-811.
- **Demo and seed.** S-04 "Choix du créneau" joins the module's sample (phone and computer, revision 3; its phone
  title is 32 px so it stays on one line in Fraunces); seed state `mockups-marie-ecran`; demo states `client-screen`,
  `client-screen-validated`, `client-screen-dark`, and `mockupsDemande` (team side, the Avis tab with Marie's request,
  with its dark twin), checked by hand, as the phone width.
- **Boards.** FinMarieEcran, FinMarieEcranValide and FinMarieEcranSombre compared: the back button, title and purpose,
  and the buttons or the validated line match (20 px further left, `one-window-rule`); the frames are `KO-1226` drifts.
  The words "Sur téléphone" and "Sur ordinateur" sit at the board's place, size, extent and colour, but the board draws
  them a shade heavier (2 to 3 % of the region apart): that region stays `pending` (KO-1243), the tolerance unchanged.
- **Follow-ups**: KO-1243 (the support words' rendering), KO-1244 (a typed link from the Design's client view to the
  Mockups operations).

---

### KO-809 · Pin a word on a screen and answer it (Avis)

**Module** `mockups` · **Size** M · **Status** In review · **Depends on** KO-808

**Screens**: `FinMaquettesAvis`, `FinMarieEcran` (pinning).

**Why**: "Pourquoi pas « Choisir ce créneau » sur le bouton ?": Marie points at the spot; the team answers where it is.

**To build**
- Marie touches an element of the mockup (or a point, when no element is there): a small field "Votre mot" opens next to
  it; sent, a numbered pin stays on the spot.
- Team side, Avis tab (`FinMaquettesAvis`): the thread per pin ("Marie · hier · point 1", the reply "Léa · ce matin"),
  "Répondre", and "Marie laisse un mot en touchant un endroit de l'écran. Elle ne voit jamais le code."; the pins show
  numbered on the canvas (blue dot), a click on a pin selects its thread.
- A pin belongs to a revision; on a new revision, pins whose element still exists follow it, the others are listed "Sur
  une version précédente".
- Marie is notified of the team's answer; a thread can be marked resolved by the team.

**Acceptance criteria**
- Given Marie pins a word on "Continuer", then the team sees pin 1 on the button and the thread in Avis.
- Given Léa answers, then Marie sees the answer under her word.
- Given a new revision without that element, then the thread is listed under "Sur une version précédente".

**States to cover**: no word yet, several pins, resolved, dark, phone.

**Operations**: `mockups.comments` (read), `mockups.comment`, `mockups.reply`, `mockups.resolveComment`.

**Built** (decisions to confirm with Jo):
- **Who writes where.** Marie's word is a `mockups_comments` row of kind `word` kept in her client space, the team's
  answers in the project's space (with `parentId`); the four operations read and write them unscoped, filtered on the
  organization, the project and the screen (`src/operations/comments.ts`). Numbers ("point 1") follow the order the
  words were written, across revisions, so a pin keeps its number.
- **Four operations, three doors.** `mockups.comments` (read, `design.read`): the threads, `canPin` and `canAnswer`;
  the team reads every drawn screen, the client only a screen sent to her (as `mockups.clientScreen`), so once her
  word sends the screen back to review she no longer reads it until it comes back to her. `mockups.comment` (write,
  `design.validate`, client only): a word on the revision she reads, one support shown to her, and either an element
  the document holds or a point; refused once the screen no longer waits for her (`mockups.error.commentClosed`).
  `mockups.reply` and `mockups.resolveComment` (write, `design.write`): the team only; Marie does not answer in a
  thread (KO-1246). Marie's word tells the team in their bell; an answer tells her in hers, opening her screen page.
  Each emits `mockups.commentsChanged`. The Design's client view calls them by id, as KO-808's operations (KO-1244).
- **Following revisions.** A word pinned on an element shows on the current revision while the current document of its
  support still holds that `data-k`; otherwise, and for a word on a point, it is listed "Sur une version précédente"
  with its version. Nothing is copied: `threadsOf` (`src/domain/comments.ts`) decides on every read.
- **Marie's pinning.** The frame stays `sandbox=""`; the hidden measuring copy moved to `@koklo/ui` (`MockupProbe`,
  `keyedElementsOf`) so the Design's client view measures the page as the team's canvas does. Rather than one hit
  button per element (axe's target-size rule refuses small buttons overlapping each other), one transparent button
  lies over each frame: a press picks the smallest keyed element under it that is not a whole block of the page, else
  the spot; from the keyboard it opens on the first element, and the popover's "Sur" select changes it. "Votre mot"
  opens beside the spot (right, else left, kept in the window), Ctrl+Enter sends, Escape cancels; a numbered pin stays
  there and opens her word with its answers, and "Vos mots à l’équipe" lists them under the supports.
- **Team side.** The Avis tab lists the open threads of the current revision, the resolved ones, then KO-808's
  "Les changements demandés", then "Sur une version précédente"; the note closes the tab. The selected open thread has
  "Répondre" (Enter sends); each thread has a quiet "Résoudre" ("Rouvrir", "Résolu par Léa"), not on the board
  (KO-1245). The canvas shows the numbered blue pins of the support shown at the top right corner of their element, or
  on their point, grey once resolved; a press selects the thread and focuses "Répondre".
- **Demo and seed.** Seed state `mockups-avis` (Marie's word on S-04's "Continuer" on the phone, Léa's answer); demos
  `&mockups=avis` and `&mockups=avismany` (a point, a resolved thread, a word on the computer, one on version 2), and
  `&design=screen-words` on her side; demo states `mockupsAvis`, `mockupsAvisPlusieurs`, `client-screen-words` and
  `client-screen-pinning`, each with its dark twin. Checked by eye in light, dark and at 390 px: the team's pane goes
  under the canvas; Marie's page at 390 px keeps the client window's sidebar (KO-808, the window's phone layout is
  KO-811), so the popover fits but the page is cramped.
- **Boards.** FinMaquettesAvis compared: the name line, the words, "Répondre" and the note; drifts for "Résoudre"
  (KO-1245), the phone frame with its pin (KO-1226), the avatars' tones (`avatar-tone`) and the sidebar and lights
  (`one-window-rule`). FinMarieEcran and its twins stay compared with the layer over the frames.
- **Follow-ups**: KO-1245 (redraw FinMaquettesAvis with the resolve action and the states), KO-1246 (the client answers
  in a thread; a point following a new revision).

---

### KO-810 · Show the mockup in the Design and follow it across versions

**Module** `design`, `mockups`, `versions` · **Size** M · **Status** In review · **Depends on** KO-806

**Screens**: `FinDesign` (banner "L'écran … est dessiné"), `FinDesignFiche` (the mockup), `FinDesignV2`, the Changes
tab (before and after of a screen).

**Why**: the sheet is what the coding agent receives; it now holds the mockup, and a screen changed for v0.2.0 shows what
changes.

**To build**
- The Design sheet shows the mockup on the main support instead of "Pas encore dessiné", with "Ouvrir dans Maquettes";
  the overview's banner "L'écran S-05 est dessiné, à relire" with its link; `design.brief` gives `mockup.state`
  `drawn` with the revision.
- A mockup follows its screen's versions (ADR 0003): on a frozen Design, a retouch is an evolution for the next version;
  Versions' Changes tab lists the screens whose mockup changed, with the before and after side by side (Kit contract,
  KO-607).
- Freezing the Design (KO-711) is now reachable on screen: every screen of the version validated by Marie.

**Acceptance criteria**
- Given S-05 drawn, then its sheet shows the phone mockup and "Ouvrir dans Maquettes" opens it.
- Given v0.1.0 frozen and S-14 retouched for v0.2.0, then the Changes tab shows S-14 before and after.
- Given every screen validated, then the overview offers "Figer pour v0.1.0".

**States to cover**: not drawn, drawn, changed in a later version, dark.

**Operations**: `design.brief` (read, extended), `mockups.mockup` with `versionId`.

**Built** (decisions to confirm with Jo):
- **Where a later version's mockup lives.** A mockup is not made plannable: an HTML document cannot carry the spec's
  `planned_for` and evolutions, and a mockup belongs to its screen. A screen changed for a later version keeps that
  version's mockup in the version's own folder, `design/mockups/v0.2.0/S-14.yaml` (it says `evolution: "0.2.0"`) and
  `design/mockups/v0.2.0/S-14/<support>.html`, every support of the revision (those not redrawn copied). Read at a
  version, a screen's mockup is the one of the highest version folder at or below it, else its own (`mockupAt`,
  `modules/mockups/src/domain/stored.ts`). The format stays at `spec_version: 5` (an optional field and folder; the
  codecs in `core/sync` know them). Nothing moves the folders when a version is renumbered, deleted or signed (KO-1248).
- **The Design decides the version.** `design.markScreenDrawn` and `design.markScreenSent` take `versionId`: the state
  goes on the screen's evolution for that version when it is above the screen's own; when the screen's own version is
  locked (its Design frozen, or signed), on the next open version; with none, `design.error.noLaterVersion`. The save
  (`saveMockup`) calls it first and stores the revision where it says (`versionId` in the results and in
  `mockups.revised`). So on a frozen v0.1.0 a retouch of S-06 becomes S-06's change for v0.2.0, to review, then sent to
  Marie for v0.2.0, S-06 staying validated in v0.1.0. `mockups.mockup`, `push`, `retouch`, `askRetouch`, `draw`,
  `check`, `sendToClient` and `screens` take `versionId`; the client's operations, `koklo design push` and the drawing
  sessions read the screen's own mockup only (KO-1249).
- **Changes tab.** New read `mockups.compare` (`from`, `to`, `screenIds`): each screen's main support at both versions
  and whether they differ. `design.diff` calls it (by id, no import) and adds the field `mockup` with both sides; the
  Kit contract `versionDiffChange` gains an optional `mockup: { before, after }` (support, width, sanitized HTML, address,
  revision). The list says "La maquette"; the before/after page draws both documents side by side in the shared
  sandboxed renderer (`MockupFrame`, `@koklo/ui`), and the lines only when something else changed too.
- **Design screens.** The sheet draws the mockup of its main support scaled to the column (`data-mockup="drawn"`), its
  Maquette row "Version 2, téléphone et ordinateur, chez Marie" (or "à relire", "validée par Marie"). The overview's
  `drawn` (`design.overview`) is the screen to review drawn last at the version followed, read through `mockups.mockup`:
  the banner "L’écran Vos coordonnées est dessiné", "Claude Code l’a dessiné sur le poste de Léa, sur téléphone et
  ordinateur. Relisez-le avant de l’envoyer à Marie." (a person: "Awa l’a retouché…"), and "Ouvrir dans Maquettes"
  where the desktop holds the Mockups app. Checked by eye in light, dark and at 800 px.
- **Freeze reachable.** `apps/api/test/mockups.integration.test.ts` runs it with real operations: every screen pushed,
  sent and validated by Marie, the overview says `canFreeze`, `framing.freeze` freezes the Design, a retouch is refused
  until v0.2.0 exists, then saved for v0.2.0; `versions.diff` lists S-06 with field `mockup` and both sides, and
  `design.screens` at v0.2.0 reads S-06 with Marie while v0.1.0 keeps it validated.
- **Boards.** FinDesign: the banner is a drift for the full width only (its words, sizes and height match), "Comment
  se fait le Design" compared at the board's place. FinDesignFiche: the phone is a drift (KO-1226, the board draws
  S-04's page with taller rows than the shared sample), the table a full-width drift. FinChangementsS11 moves to
  compared (demo state `versionsChangeS11`): the phones are drifts (the shared frame's thinner edge, no green ring on
  the changed bubble), as are the line without "· suit F-020" and the phones' lower part with the captions one scroll
  down (KO-1247). FinChangements lists S-11 ("La maquette" where the board says "Le texte du SMS"). FinDesignV2 is
  unchanged.
- **Follow-ups**: KO-1247 (mark what changed; "suit F-020"; the phone's height), KO-1248 (later mockups when versions
  change), KO-1249 (the client side and the CLI for a later version), KO-1226 extended to FinDesignFiche's phone.

---

### KO-811 · Finish the sprint: dark mode, phone, screen comparison and the mockups journey

**Module** `e2e`, `mockups` · **Size** S · **Status** In review · **Depends on** KO-801 to KO-810

**Screens**: every board of this sprint (`FinMaquettes*`, `FinMarieEcran*`).

**Why**: a sprint is done when its screens match their boards and its journey runs end to end.

**To build**
- Dark mode of every Mockups screen (`FinMaquettesSombre`, `FinMarieEcranSombre`), demo states and seeds for every
  board, boards moved from `pending` to `compared` (drifts declared with their follow-up, "one window, one block" and
  full width applied), the e2e journey `mockups.spec.ts` (pull, push with the CLI, check, send to Marie, Marie pins a
  word and validates, retouch, the Design sheet shows the mockup, freeze the Design).
- The module's README (operations, boards), the sprint's decisions written back here.

**Acceptance criteria**
- Given `pnpm e2e:screens FinMaquettes* FinMarieEcran*`, then every board is compared or declared.
- Given the journey, then it runs in CI in `test:journey`.

**Built** (decisions to confirm with Jo):
- **The sprint's decisions, as built** (the list at the top of this file, with what the tickets changed): a mockup is one
  sanitized HTML document per support beside a yaml (`mockups.mockup`, `mockups.document`, `spec_version: 5`), rendered
  in a frame with `sandbox=""` that fetches nothing: the charte's fonts are handed to it as `data:` URLs rather than
  served by Koklo (KO-802), and the layout is measured in a hidden copy without scripts (`allow-same-origin` only,
  KO-803), since the frame itself gives the window nothing. The desktop is laid out at 1440 px (the Supports' width),
  not 1280. Elements are addressed by `data-k`, criteria by position (`F-007.2`, KO-1231), components by
  `data-component` (KO-807). Every push, drawing and retouch is a revision; the Design stays the owner of screen
  states, moved through its own operations (`design.markScreenDrawn`, `markScreenSent`, `markScreenValidated`,
  `markScreenChangeRequested`) called before the spec writes (KO-1236). A local agent is one of the person's own
  tokens (a teammate's agents wait for the Agents app, KO-1234). Marie validates a screen once for the supports she
  validates on, from her screen page, which lives in the Design's client view and calls the Mockups operations by id
  (KO-1244); her validation is stored on the mockup yaml and counts for the revision it names. A mockup for a later
  version lives in that version's folder (`design/mockups/v0.2.0/`, KO-810). The module stays previewed.
- **"Les critères de F-016 / F-011 n’ont pas pu être lus" (design journey, S-06).** Both the journey's data and a real
  bug. The data: the design journey runs without the Functional module (`framing,design,mockups`) and writes no spec,
  while the simulated AI's list of screens names F-016 and F-011 for S-06, so nothing can count their criteria, and the
  line says so honestly. The bug, found on the way: `design.brief` read the features through `functional.list` filtered
  on the screen's version only, so a feature planned for an earlier version (a screen of v0.2.0 serving a feature frozen
  in v0.1.0), or not planned yet, read as "could not be read" too. It now reads the version's list first (a feature
  modified for that version keeps that version's criteria), then every feature for those left out. Telling "not in the
  spec" from "cannot be read" is follow-up KO-1251; the design journey's README now says why its S-06 reads so.
- **Dark mode.** Every Mockups state's dark twin and Marie's pages were captured and audited by axe: a new
  `e2e/a11y/dark.spec.ts` audits, in CI's `a11y` project, every `…Dark` / `…-dark` state of the Design, the Mockups and
  Marie's screen page that no board shows, and her screen page on a phone (35 audits). Two fixes: the shared renderer's
  phone (and tablet) edge takes `light-dark(#1D1B1F, #4a4756)`, so it shows on the dark canvas (the boards keep #1D1B1F,
  which hardly shows); and error sentences drawn in `--ko-danger` (#c93131 in the dark theme, below 4.5:1 on the raised
  surface: the refused send, the failed retouch, the missing key) use a new `--ko-danger-text` token, the same red in
  light mode, a lighter one in dark, in every module (no light board changes), checked by the contrast test.
- **Phone.** The window (`.ko-shell-window`) is now a size container (`ko-window`). Below 620 px, a sidebar that holds
  entries of words (the client's "Votre projet": the idea's pages, the Functional spec's groups) becomes a strip of its
  entries above the page, scrolled sideways, the current one in view; the page takes the whole width. A sidebar of
  icons keeps its narrow column and the entries a screen gives its bar go as before (KO-801's screen picker), so the
  team's windows are unchanged. Entries of words carry `ko-shell-sidebar__item--words` (CSS cannot nest `:has()`). On
  Marie's screen page, stacked supports are each fitted to the width on their own: the phone keeps its board size
  (it shrank with the computer before). Checked at 390 px in light and dark, "Valider l’écran" reachable by scrolling.
- **Seeds and demo states for every board.** New seed states `mockups-en-cours` (Claude Code drawing S-05 on Léa's
  machine: the session only, with a fixed token id whose name the session keeps) and `mockups-marie-valide` (on the
  Design's new `design-marie-ecran-valide`, S-04 validated by Marie); every sprint 8 board names its seed state
  (`mockups-relire` for FinMaquettes, FinMaquettesOrdinateur, FinMaquettesSombre, FinMaquettesRetouche and
  FinMaquettesADessiner, which opens on S-06). FinMaquettesSombre gets the demo state `mockupsRelireDark`.
- **Boards.** `pnpm e2e:screens FinMaquettes* FinMarieEcran*`: every board is compared. FinMaquettesSombre moves to
  compared with FinMaquettes' regions (sidebar and lights `one-window-rule`, the phone frame `KO-1226` with its lighter
  edge, the avatar `avatar-tone`). The only pending regions left are "Sur téléphone" and "Sur ordinateur" on the three
  FinMarieEcran boards (KO-1243, the board's heavier strokes), tolerance unchanged.
- **The journey** (`e2e/journey/mockups.spec.ts`, `playwright.mockups.config.ts`, sixth in `test:journey`, which CI's
  `e2e` job runs): the preview modules `framing,functional,design,mockups`, so Koklo's check reads F-007's two criteria.
  `koklo design pull S-05` and `push S-05` run for real with Awa's personal agent token (the "agent" writes
  `phone.html` and `desktop.html` beside the brief, in the simulated charte); the push prints every line passed. Then
  the check card, the send to Marie, her word pinned on the button from the keyboard, the team's answer read under it,
  her change request read in Avis, the retouch by hand (version 2), the send again, her validation (of version 2, on
  both supports), the thirteen other screens drawn, sent and validated over `/rpc` (a journey of fourteen screens by
  hand would test the same screens fourteen times), S-05's sheet with its drawn mockup "validée par Marie", and "Figer
  pour v0.1.0". See e2e/README.md. About a minute.
- **Follow-ups**: KO-1250 (the overview's "Liste des écrans" still says "à envoyer à Marie" on a list the team
  validated, even frozen: seen in the journey), KO-1251 (a feature missing from the spec vs criteria that cannot be
  read).
