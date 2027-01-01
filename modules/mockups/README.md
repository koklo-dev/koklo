# Mockups

The `mockups` module of Koklo (sprint 8, KO-801 to KO-811): the screens of the Design drawn one by one (Jo's rule:
Design frames, Mockups draws). The Mockups app ("Maquettes · Écran par écran", dark slate with the pen) lists the
journeys of the validated screen list and their screens in order, each with where it stands ("validé", "chez Marie",
"à relire", "en cours", "à dessiner"). It opens on the first screen to draw, else the first to review. A screen shows
its bar (id, title, state chip, the supports kept and "Jouer"), the dotted canvas with the main support's frame ("Pas
encore dessiné" until a mockup exists) and the pane with its tabs Agent, Retouche and Avis (board
`FinMaquettesADessiner`, KO-801). Before the list of screens is validated the window says so and opens the Design.

The app has no desktop tile, like the Design: it opens from a screen's sheet in the Design ("Ouvrir dans Maquettes",
shown only where the Mockups app is on), from a link to the app (`/screen/S-06`), from search ⌘K, and from the dock
once minimized.

It is a preview module, off unless the instance lists it in `KOKLO_PREVIEW_MODULES`, with `design` (which it
requires: the instance refuses `mockups` without it; see [preview modules](../../docs/guides/preview-modules.md)).

## The spec

| Kind               | File                                 | Holds                                                                                 |
| ------------------ | ------------------------------------ | ------------------------------------------------------------------------------------- |
| `mockups.mockup`   | `design/mockups/S-nn.yaml`           | the current revision: supports drawn, who drew it, when, the address, removals, check |
| `mockups.document` | `design/mockups/S-nn/<support>.html` | the sanitized HTML drawn on one support (512 KB at most)                              |

A screen changed for a later version keeps that version's mockup in the version's own folder (KO-810):
`design/mockups/v0.2.0/S-14.yaml` (it says `evolution: "0.2.0"`) and `design/mockups/v0.2.0/S-14/<support>.html`. A
mockup is an HTML document the spec's evolutions cannot carry, so it is not plannable itself: it follows its screen's
versions (ADR 0003). Read at a version, a screen's mockup is the one of the highest version folder at or below it, else
its own (`mockupAt`, `src/domain/stored.ts`; `mockupVersionAt`, `src/domain/versions.ts`). Nothing moves these folders
when a version is renumbered, deleted or signed yet (KO-1248).

The codecs are `mockupCodec` and `mockupDocumentCodec` in `core/sync` (design specs: synced while the Design is
previewed; writing the first mockup raises a project at `spec_version: 4` to 5); the schemas are `MockupSchema` and
`MockupDocumentSchema` in `core/spec-format` (`mockup.ts`). The format is described in the
[mockup format guide](../../docs/guides/mockup-format.md) (KO-802).

### Saving a revision

`saveMockup(ctx, { screen, documents, drawnBy, pushedBy?, address? })` (exported, internal to the module: the
push KO-804, Koklo's drawing KO-805 and the retouch KO-807 call it) sanitizes each support's document
(`sanitizeDocument`, `src/domain/sanitize.ts`), refuses one above 512 KB (`mockups.error.tooLarge`), writes the next
revision (yaml + the documents that changed, in the caller's spec transaction; the supports not redrawn keep their
document) with Koklo's check of every support of the revision (below), emits `mockups.revised` (screen, revision, supports, drawer's kind, how much was removed) and sets the screen
back to `to_review` through `design.markScreenDrawn`, called before the spec writes (`ctx.call` runs it in its own
transaction, which would wait on the caller's spec lock; so the save is not atomic until KO-1236). It returns the check, for the push to print it (KO-804)
and Koklo to retry on it (KO-805). With `versionId` (KO-810), `design.markScreenDrawn` decides the version the revision
is for: the one asked when the screen changes for it, the next open version when the screen's own is locked (its Design
frozen or signed: a retouch after the freeze is a change for the next version), else the screen's own; the revision is
written in that version's folder, the supports not redrawn copied from the mockup read at that version, and the check
is made against `design.brief` at that version. The results and `mockups.revised` carry `versionId` (null for the
screen's own). The client's validation (`validated`, KO-808) is carried over to the next revision:
it stays the validation of the revision it names, and a screen she validated then redrawn or retouched goes back to
`to_review`, then to her when the team sends it again.

### Koklo's check (KO-803)

`checkMockup` (`src/domain/check.ts`, pure) compares the revision's documents with the charte (`design.system`: its
colours, its two fonts and their fallbacks) and the screen's sheet (`design.brief`: its exact texts, its states to
code, its features and their criteria counts); what cannot be read is left out rather than failing the save. Its lines,
stored in the yaml's `check`: `charte` (every colour the charte's or derived from one, `src/domain/colors.ts`; every
font a charte font; else which and where, on which support) or `nocharte`; `criteria:F-007` per feature (each
criterion has its `data-criterion` element); `texts` (when the sheet lists texts); `states` (when it lists states to
code: each drawn with `data-state`). The rules are in the [mockup format guide](../../docs/guides/mockup-format.md#koklos-check).
Whether a text is cut or overlaps another is measured by the canvas (below), not stored.

## Tables

- `mockups_drawings`: a drawing session of a screen (KO-804): who draws it (`drawer`, the agent token and its name at
  launch, `agent_name`, the person who launched it), the steps it reports (each `done`, `current` or `next`), its state
  (`running` while it draws, then `pushed`, `failed` or `abandoned`) and when it started and ended. One running session
  per screen; silent after 30 minutes without a report (`src/domain/drawings.ts`). A retouch asked of the drawer
  (KO-807, migration `0002`) keeps the person's `request`, the element selected (`request_element`, its `data-k`) and
  the revision it starts from (`from_revision`).
- `mockups_comments`: a comment on a mockup's revision and support, on a point or an element, its replies
  (`parentId`), resolved or not and by whom. Its `kind` (KO-808, migration `0003`) is `word` (a word pinned on the
  screen, KO-809) or `change`: the client's "Demander un changement", on no support (`support` may be null) and no
  point.

## Operations

All of them are served on the three doors (screen, MCP, Koklo agent).

- `mockups.screens` (read, `design.read`, KO-801): the screens of the followed version (`versionId`, else the
  project's current one) by journey, through `design.screens`, `design.journeys` and `design.supports`. Screens set
  aside or still proposed are left out; screens of no journey come last (`id` and `title` null). Each screen has its
  features, its state (the Design's `to_draw`, `to_review`, `with_client`, `validated`, or `drawing` while a drawing
  runs on a screen not yet validated) and its stored mockup, if any. It also gives `listValidated`, `start` (the
  screen the window opens on), the supports kept (main first) and the client's first name. The client is refused
  (`mockups.error.teamOnly`): she reads her screens in "Votre projet".
- `mockups.mockup` (read, `design.read`, KO-802): a screen's current mockup (`screen`), or `null` before it is drawn:
  its revision, supports, who drew it and pushed it, when, the page's address, what was removed, Koklo's check, and
  per support its HTML, sanitized again as it is read (`drawn`), or `tooLarge` with its size. The client is refused
  (her own read comes with KO-808). `versionId` (KO-810) reads the mockup drawn for that version, or the one it
  follows; `mockup.versionId` says which folder it came from (null: the screen's own).
- `mockups.compare` (read, `design.read`, KO-810): for `screenIds` (at most 200), each screen's mockup at `from` and at
  `to` on its main support (support, width, sanitized HTML or null when too large, address, revision), and whether
  they differ. The Design's `design.diff` calls it to give a screen's mockup before and after to Versions' Changes tab
  (Kit contract `versionDiffChange.mockup`). The client is refused.
- `mockups.check` (read, `design.read`, KO-803): Koklo's check stored with a screen's current revision (`revision`
  left out, or the current one; an earlier one is refused, `mockups.error.noRevision`: it is in the spec's history),
  `null` for a revision saved before the check existed. A screen not drawn is refused (`mockups.error.notDrawn`), so
  is the client.
- `mockups.startDrawing` (write, `design.write`, KO-804, "Lancer le dessin"): opens a drawing session of a screen for
  one of the caller's own agent tokens (`agents.listTokens`, not revoked: `mockups.error.noToken`); a session already
  running on the screen is abandoned. A screen not in the validated list is refused (`mockups.error.noScreen`).
  `drawer: "koklo"` opens the session `mockups.draw` follows while Koklo draws (KO-805), without a token (it keeps the
  agent token that asked Koklo, if one did).
- `mockups.abandonDrawing` (write, `design.write`, KO-804, "Abandonner"): ends a running session; an agent only its
  own token's (`mockups.error.otherAgent`), an ended one is refused (`mockups.error.drawingEnded`).
- `mockups.reportDrawing` (write, `design.write`, KO-804): the agent's whole list of steps (at most 20), which replaces
  the session's; a step unchanged keeps its time. `failed: true` ends the session as `failed` (KO-805): the drawer gave
  up and the screen stays as it was.
- `mockups.drawings` (read, `design.read`, KO-804): the running sessions, for an agent only the local agents' sessions
  waiting for its token; `screenId` keeps one screen's. Each with its token and agent's name, who launched it, its steps, its last
  sign of life and whether it is silent.
- `mockups.push` (write, `design.write`, KO-804, what `koklo design push S-05` calls): one HTML document per support,
  saved through `saveMockup` (a new revision drawn by the token's agent, or by the person without a session); ends the
  running session as `pushed`; returns the revision, the supports, what the sanitizer removed and Koklo's check.
- `mockups.instructions` (read, `design.read`, KO-804): the drawing instructions in English (Markdown), from the
  supports kept; `design.brief` returns them with the current mockup, and `koklo design pull` writes them to
  `instructions.md`.
- `mockups.draw` (write, `design.write`, `asksKoklo`, KO-805, "Dessiner avec Koklo"): Koklo draws the screen with the
  organization's AI. See below.
- `mockups.sendToClient` (irreversible, `design.write`, KO-806, "Valider, envoyer à Marie"): sends a reviewed screen
  to the client. It refuses a screen not drawn (`mockups.error.notDrawn`) and, while a support she validates on
  (`design.supports`, `clientValidates`) is not drawn in the current revision, `mockups.error.supportsMissing` (the
  first missing support and how many others). Then the screen goes to `with_client` through `design.markScreenSent`
  (the Design owns screen states) and she is told in her bell (`mockups.notice.sent`, read in her language; it opens
  her screen in "Votre projet", `/design/ecrans/S-05`). Koklo's warnings never block. A screen already with her stays
  so and she is not told twice (`changed: false`). It tells the client, so an agent's call waits for its person's
  confirmation. `src/operations/send.ts`.
  A screen she had validated, sent again after a retouch, tells her it changed (`mockups.notice.resent`).
- `mockups.retouch` (write, `design.write`, KO-807, the Retouche tab): a retouch by hand of the element whose `data-k`
  is `element`: its `text` (an input's value; `mockups.error.noText` for an element holding several texts), its
  `component` (a name of `design.system`'s components, written as `data-component` and drawn with the component's look
  as inline style when the charte sets one; `mockups.error.noComponent` otherwise; null takes it away) and its
  `marginAbove` in px on `support` (left out: every support). The text and the component change on every support whose
  document holds the element (`retouchDocument`, `src/domain/retouch.ts`, parse5). It saves a new revision through
  `saveMockup`, drawn by `{ kind: "person", name }` ("Retouché par Awa"), checked again, the screen back to
  `to_review` (one with the client or validated too). `revision` is the one read: another saved since is refused
  (`mockups.error.revisionChanged`). No support holding the element (`mockups.error.noElement`) or nothing changing
  (`mockups.error.nothingChanged`) is refused. `src/operations/retouch.ts`.
- `mockups.askRetouch` (write, `design.write`, `asksKoklo`, KO-807, "Envoyer à l'agent"): the person's `request` and
  the element selected, if any. `drawer: "agent"` opens a drawing session for one of the caller's own tokens carrying
  the retouch (`retouch` in `mockups.drawings`: request, element, revision); the agent starts from the current
  documents and pushes. `drawer: "koklo"` has Koklo draw the next revision now, as `mockups.draw` does (below), with
  the request and the current documents as data (`retouchData`), step "Retouche la version 2 sur téléphone et
  ordinateur"; Koklo's door passes the `documents` it retouched itself. A screen not drawn is refused.

- `mockups.clientScreen` (read, `design.read`, KO-808, `src/operations/client.ts`): what the client reads of a screen
  sent to her, for her screen page in "Votre projet": its title, purpose and state (from `design.clientScreens`), the
  revision, the sanitized document of each support she validates on (every support drawn when she validates on none)
  with the page's address, her validation of this revision (when, on which supports, whether by the caller) and
  `canAnswer`. Koklo's check, the drawer and earlier revisions are never given. A screen not sent to her yet is refused
  (`mockups.error.notReady`), one not drawn `mockups.error.notDrawn`.
- `mockups.validate` (irreversible, `design.validate`, KO-808, "Valider l'écran"): the client validates the revision
  she read (`revision`; a newer one is refused, `mockups.error.screenChanged`). The screen becomes `validated` through
  `design.markScreenValidated` (called before the spec write, as in `saveMockup`), her validation is written on the
  mockup (`validated`: who, when, the revision, the supports she saw), logged, and the team holding `design.write` is
  told in their bell (`mockups.notice.validated`). Only the client side: an agency member, or an agent of one, is
  refused (`mockups.error.clientOnly`).
- `mockups.requestChange` (write, `design.validate`, KO-808, "Demander un changement"): her words (cleaned as plain
  text; empty is refused, `mockups.error.changeEmpty`). The screen goes back to `to_review` through
  `design.markScreenChangeRequested`, her words are kept as a comment of kind `change` on the current revision, and the
  team is told (`mockups.notice.changeRequested`). Client side only, as above.
- `mockups.mockup` also gives the change requests, newest first (`requests`: her words, who, when, the revision), and
  the client's validation of the current revision (`validated`), for the team's pane.
- `mockups.comments` (read, `design.read`, KO-809, `src/operations/comments.ts`): the words the client pinned on a
  screen and the team's answers, one thread per word, numbered in the order they were written ("point 1") across
  revisions (`threadsOf`, `src/domain/comments.ts`). Each thread names its revision, its support, its element
  (`data-k`) or its point (page px), its author, when, whether it is resolved and by whom, and its replies oldest first.
  `current` says whether it shows on the current revision: pinned on it, or pinned on an element the current document
  of its support still holds; a point does not follow a new revision. `canPin` (the client, while the screen waits for
  her) and `canAnswer` (the team, `design.write`). The team reads every drawn screen; the client only a screen sent to
  her, as `mockups.clientScreen`. Change requests (kind `change`) stay in `mockups.mockup`.
- `mockups.comment` (write, `design.validate`, KO-809, "Votre mot"): the client pins a word on the revision she reads
  (`revision`, else `mockups.error.screenChanged`), on one support shown to her (`mockups.error.noSupport`) and either an
  element the document holds (`mockups.error.noElement`) or a point. An empty word (`mockups.error.commentEmpty`) and a
  screen that no longer waits for her (`mockups.error.commentClosed`) are refused; the agency side too
  (`mockups.error.clientOnly`). The word is kept in her space; the team is told in their bell
  (`mockups.notice.commented`, opening the screen). Returns its number.
- `mockups.reply` (write, `design.write`, KO-809, "Répondre"): the team answers a thread (`comment`, its first word;
  `mockups.error.noComment` otherwise). The reply is kept in the team's space and the client who wrote the word is told
  in her bell (`mockups.notice.replied`, opening her screen page). The client does not answer in a thread (KO-1246).
- `mockups.resolveComment` (write, `design.write`, KO-809, "Résoudre"): marks a thread resolved (`resolved`, true by
  default) or open again; resolving a resolved thread changes nothing (`changed: false`).
- The four emit `mockups.commentsChanged` (screen, comment, `pinned` | `replied` | `resolved` | `reopened`), which the
  Avis tab and her page follow.

### Koklo draws a screen (KO-805)

`mockups.draw` (`src/operations/draw.ts`) runs the model in its `prepare`, before the write's transaction opens:

1. It opens a drawing session by Koklo (`mockups.startDrawing` with `drawer: "koklo"`, through `ctx.call`, so the
   session and each step commit and reach the windows while Koklo draws).
2. It reads the brief: the sheet (`design.brief`: texts, states, data, components, notes, supports), the charte
   (`design.system`: colours with their names and usage, the two typefaces), each feature's criteria in order
   (`functional.get`; numbered `F-016.1`… by position, as the check counts them), and the screens before and after in
   the journey with the HTML of their mockup on their main support (`mockups.screens`, `mockups.mockup`, cut at
   24 000 characters). It reports "A lu la charte validée", "A lu F-016, F-011 et 5 critères", "A lu les écrans
   voisins", "Dessine sur téléphone et ordinateur" (current), "Contrôle le dessin" (next), in the person's language
   (the module's own catalog: the platform's translator holds only the Kit's).
3. It asks Koklo (`askKoklo`, size `document`: 32 000 output tokens, the domain's ceiling) with the `Trusted`
   instructions `src/agent/instructions.ts` (the format's rules, in English; "L'essentiel" by default, rule
   `cadrage-libre`) and the brief as data (`src/domain/draw.ts`, `drawSources`); the answer is one document per
   support kept and a sentence (`drawSchemaOf`, `drawingOf`), in the project's language.
4. It checks the drawing as the save will (`checkMockup` on the sanitized documents). When a finding is the
   drawing's to fix (a colour or font outside the charte, a criterion, a text or a state missing: `fixableFindings`),
   Koklo draws once more with the findings and its first drawing as data (`retryData`), step "Reprend le dessin : 1
   point du contrôle". A second answer out of shape keeps the first drawing; a second drawing that still warns is
   saved with its warnings (a warning never blocks).

`run` reads the session again (ended meanwhile: `mockups.error.drawingEnded`, nothing saved), saves through
`saveMockup` (drawn by `{ kind: "koklo", name: "Koklo" }`, sent by the person who asked) and ends the session as
`pushed`. Any failure ends the session as `failed` and leaves the screen as it was; the person reads why in Koklo's
words: no AI key (`kit.error.agentUnavailable`, with "Ajouter une clé dans les Réglages"), the provider refused
(`kit.error.agentRefused`), too long for one answer (`kit.error.agentTooLong`), the month's budget, an answer that is
not one page per support (`mockups.error.drawingInvalid`). On Koklo's own door the conversation is a model run
already: Koklo draws there itself and passes `documents` (as a local agent may); without them the call is refused
(`kit.error.agentNested`) before any session opens. KO-1236 is unchanged: `run` adds no nested write after the spec
writes (the session is ended in the save's own transaction; only a failed save reports the failure through
`ctx.call`, on the session row the transaction did not touch).

The simulated AI (`KOKLO_LLM=fake`, `core/llm/src/testing/mockups-answers.ts`) draws any screen from the framed data
with the charte's colours and fonts, every text, criterion and state of the sheet and `data-goto` to the next screen,
so the development stack and the design journey draw S-06 "Paiement de l'acompte" without a key.

Every write emits `mockups.drawingChanged` (the session, its screen, state and number of steps), which reaches the
open windows live (`module.event` on `/events`): the Agent tab follows the steps without reloading.

### Versions (KO-810)

`mockups.push`, `mockups.retouch`, `mockups.askRetouch`, `mockups.draw`, `mockups.check`, `mockups.sendToClient` and
`mockups.screens` take an optional `versionId` (such as `0.2.0`): the screen is read, drawn, checked or sent as that
version has it, and the save goes where `design.markScreenDrawn` says (above). On a locked version with no later open
version, a retouch is refused (`design.error.noLaterVersion`). The client's operations (`mockups.clientScreen`,
`mockups.validate`, `mockups.requestChange`, the Avis words), `koklo design push` and the drawing sessions read the
screen's own mockup only (KO-1249).

## Window

- The sidebar has one section per journey, each screen with its state word; the selected screen is highlighted.
- The screen's bar: the id, the title, the state chip ("À dessiner", "L'agent dessine", "À relire", "Chez Marie",
  "Validé"), the supports segment when more than one is kept, and "Jouer", which plays the journey (below) and reads
  "Quitter" while it plays.
- The canvas draws the mockup of the support chosen in its frame, on a dot grid, scaled to fit, never cropped: the phone
  (390 px wide, a rounded dark frame, its edge lighter in the dark theme so it shows on the dark canvas), the computer (a browser bar with its three dots and the page's address, 1440 px
  wide) and the tablet (768 px). The document renders in an `iframe` with `sandbox=""` and a Content Security Policy
  that loads nothing but what it carries (`MockupFrame`, moved to `@koklo/ui` by KO-808 for the client's page): no script, no origin, no request, Koklo's included; the
  charte's fonts are handed to it as `data:` URLs (`webFontFaces` in `@koklo/ui`). "Pas encore dessiné" before a
  mockup, "Pas encore dessiné sur ordinateur" for a support not drawn yet, "Maquette trop lourde" above 512 KB.
- The pane (310 px) holds the tabs Agent, Retouche and Avis (Avis comes with KO-809); the window holds the tab open. The Agent tab of
  a screen to draw (KO-804, `src/ui/app/agent-tab.tsx`) says what the agent reads before drawing (the charte and who
  validated it, the features, the data of the sheet, the neighbouring screens, from `design.brief`), then "Agent
  local" with the person's agent tokens, "Lancer le dessin" and "Dessiner avec Koklo" (KO-805: Koklo draws the
  screen; when it cannot, why in its words under the button, with "Ajouter une clé dans les Réglages" when there is no
  AI key or the provider refused it); without a token, "Aucun agent branché", how to create one and "Ouvrir les Réglages". Shown only to
  `design.write`.
- While a session runs, the Agent tab shows "Claude Code dessine", "Sur le poste de Léa, depuis 3 min", the steps
  reported (checked, in progress, to come), "Rien à faire…" and `koklo design push S-05`; a silent agent shows
  "L’agent ne répond plus" with "Relancer" and "Abandonner". The chip says "L’agent dessine", the sidebar "en cours",
  and the canvas shows the revision already pushed, else a skeleton of the page. While Koklo draws (KO-805) the card
  has Koklo's mark, "Koklo dessine", "Demandé par Awa, depuis 1 min", its steps and "Rien à faire : l’écran s’affiche
  ici dès que Koklo a fini, contrôlé." (no command); the chip says "Koklo dessine". The window holds the call while it
  runs, so the card shows from the press, before the session is read; "Relancer" on Koklo's silent session draws again.
- A drawn screen's Agent tab holds the card "Contrôle de Koklo" (KO-803, `src/ui/app/check-card.tsx`): a green check
  per passed line, an orange mark per warning, the stored lines with the measured one before the states. The canvas
  measures each support's document in a hidden copy (`src/ui/render/layout-probe.tsx`, `layout.ts`: texts cut by
  their box or the page's width, texts overlapping): "Aucun texte coupé ni chevauché, sur les deux supports", or the
  elements at fault. Hovering or focusing a line outlines its elements on the canvas (the measured faults, the
  colours' selectors). "Koklo n’a pas contrôlé cette version" for a revision saved before the check; nothing in the
  card blocks sending the screen (KO-806).
- Above the card, who drew the revision and who sent it (KO-806, `src/ui/app/review-tab.tsx`): "Dessiné par Claude
  Code" (a local agent, by its token's name), "Dessiné par Koklo", or "Retouché par Awa" (a person), and "Envoyé par
  Léa il y a 4 min · version 2", with the sender's avatar. At the pane's foot, for `design.write`, "Valider, envoyer à
  Marie" (`mockups.sendToClient`; a refusal says why above the button) and "Demander une retouche", which opens the
  Retouche tab. A screen with Marie or validated says so instead of the buttons: "Validé par Marie le 6 févr., sur
  ordinateur et téléphone." once she validated the current revision (KO-808).
- The Avis tab (KO-808) lists "Les changements demandés" by the client, newest first: her avatar, "Marie · il y a 26 h ·
  demande un changement" ("sur la version 1" for an older revision) and her words; then the tab's sentence. Pins and
  answers come with KO-809.
- "Jouer" (KO-806) plays the journey on the canvas. The frame the team sees has no script and an opaque origin, so a
  click in it reaches nobody: while playing, a layer of the window lies over the page and catches every press, and
  each `data-goto` element gets a transparent button of its own, laid where the hidden copy (below) puts it
  (`gotoLinksOf`, the probe's `links()`). A press opens that screen on the same support and keeps playing (a screen not
  drawn shows its placeholder); a press elsewhere shows the page's links for a moment; a link to a screen not in the
  list gets no button. "Quitter" or Escape leaves. The page stays at its top while playing (KO-1239).
- The Avis tab (KO-809, `src/ui/app/comments-tab.tsx`): one thread per pinned word ("Marie · hier · point 1", her
  words, the answers under it, "Léa · ce matin"), the selected open thread with "Répondre" (Enter sends), "Résoudre"
  on each thread for the team ("Rouvrir" once resolved, "Résolu par Léa"); open threads first, then the resolved ones,
  then "Les changements demandés" (KO-808), then "Sur une version précédente" (words whose revision or element is gone,
  with their version). The note "Marie laisse un mot en touchant un endroit de l'écran. Elle ne voit jamais le code."
  closes the tab. While it is open (nothing playing), the canvas shows the numbered blue pins of the support shown, at
  the top right corner of their element (measured by the hidden copy) or on their point, grey once resolved; a press on
  a pin selects its thread and puts the focus in "Répondre", a press on a thread selects it and shows its support.
- The Retouche tab (KO-807, `src/ui/app/retouch-tab.tsx`): while it is open on a drawn screen (and the person holds
  `design.write`), a layer of the window lies over the page as for "Jouer", each `data-k` element with a hit area of
  its own (`keyedElementsOf`, the probe's `elements()`; an element inside another lies over it). A press selects the
  element: the board's blue outline around it, and in the tab its name ("Bouton « Continuer vers le paiement »", from
  its tag and its text), "Sélectionné sur la maquette", "Seulement sur téléphone…" when no other support holds it,
  "Texte" (hidden for an element holding several texts), "Composant" (the charte's components, or "Aucun composant")
  and "Marge au-dessus" (as laid out on the support shown, `24 px`). "Enregistrer la retouche" appears once a field
  changed (`mockups.retouch`; a refusal says why under it). Then "Ou décrivez la retouche à l’agent" with its
  placeholder, "Envoyer à l’agent" (`mockups.askRetouch`: the Agent tab then follows the session, whose card quotes
  the request), the note "Une retouche crée une nouvelle version de l’écran. Marie la revalide." and "Agent": the
  person's local agents and Koklo, the one that drew the current revision first. Nothing selected: "Touchez un élément
  de la maquette." The page stays at its top under the layer (KO-1239).
- Up and down on a screen of the sidebar open the screen above or below, the focus following it (KO-806).
- The hidden copy is the same `srcdoc` with the same policy, off-screen, `inert` and `aria-hidden`, with
  `sandbox="allow-same-origin"` only: still no script can run in it (no `allow-scripts`), so its origin gives the
  document nothing; it lets the window read its layout, which the frame the team sees (`sandbox=""`) never allows.
- Narrow window: below 620 px the sidebar gives way to a screen picker in the bar; with less than 520 px for the pane
  beside the canvas, the pane comes under it.
- States: loading, error (with Réessayer), no validated list ("Ouvrir le Design"), no screens, unknown screen,
  forbidden (the client), dark (the mockup keeps its own colours); on the canvas: not drawn, not drawn on this support,
  loading, failed (Réessayer), too large.

## Boards

- `FinMaquettesADessiner`: compared (demo state `mockupsADessiner`). The sidebar and the lights are drift
  (`one-window-rule`), the data line a drift (KO-1235: the Data deliverable does not exist yet).
- `FinMaquettesEnCours`: compared (demo state `mockupsEnCours`, KO-804). The phone frame is a drift (KO-1233: the board
  shows the partial drawing), the avatar a drift (`avatar-tone`: its tone comes from the name). `mockupsSilencieux`,
  `mockupsSansAgent` and the dark twins are checked by hand. Koklo as the drawer (KO-805) has no board of its own:
  `mockupsKokloDessine` (S-06 while Koklo draws) and `mockupsSansCle` (no AI key), with their dark twins, are checked
  by hand against FinMaquettesEnCours' card and FinMaquettesADessiner's buttons.
- `FinMaquettes` (demo state `mockupsRelire`, phone) and `FinMaquettesOrdinateur` (`mockupsOrdinateur`, browser):
  compared for the canvas (KO-802). The frame is a drift (KO-1226: the board draws S-05 in Georgia, the frame in
  Fraunces and Inter). "Dessiné par…", "Contrôle de Koklo" (KO-803: the demo gives the board's four lines) and the
  two buttons are compared (KO-806); the sender's avatar is a drift (`avatar-tone`).
  `mockupsUnSupport` (drawn on the phone only) is checked by hand.
- `FinMaquettesRetouche` (demo state `mockupsRetouche`, KO-807): compared. The frame is a drift (KO-1226), the agent
  picker under the note a drift (KO-1241: the board draws none). `mockupsRetoucheRien`, `mockupsRetoucheUnSupport`,
  `mockupsRetoucheErreur` and the dark twins are checked by hand.
- `FinMarieEcran`, `FinMarieEcranValide`, `FinMarieEcranSombre` (KO-808): the client's screen page lives in the
  Design's client view; see the Design's README. The team's Avis tab with Marie's request (`mockupsDemande` and its dark
  twin) has no board and is checked by hand.
- `FinMaquettesAvis` (demo state `mockupsAvis`, seed `mockups-avis`, KO-809): compared. The thread's name line, its
  words, "Répondre" and the note match; "Résoudre" (not on the board: KO-1245), the phone frame with its pin
  (KO-1226), the avatars' tones (`avatar-tone`) and the sidebar and lights (`one-window-rule`) are drifts.
  `mockupsAvisPlusieurs` (several pins, one on a point, one resolved, one on the computer, one on an earlier revision)
  and the dark twins are checked by hand.
- `FinMaquettesSombre` (demo state `mockupsRelireDark`, seed `mockups-relire`, KO-811): compared as `FinMaquettes`,
  in the dark theme. The phone frame is a drift (KO-1226), its edge lighter than the board's: the board keeps the
  phone's edge at #1D1B1F, which hardly shows on the dark canvas, so the shared renderer draws it with the theme's
  strong border there. Every other dark twin of the window (`…Dark`) and Marie's screen page on a phone are audited by
  axe in `e2e/a11y/dark.spec.ts` (no serious violation).

Every board names its seed state in `docs/screens/index.json`: `mockups-relire` for `FinMaquettes`,
`FinMaquettesOrdinateur`, `FinMaquettesSombre`, `FinMaquettesRetouche` and `FinMaquettesADessiner` (the window opens on
S-06, the first to draw), `mockups-en-cours`, `mockups-avis`, `mockups-marie-ecran` and `mockups-marie-valide`. The
mockups journey (`e2e/journey/mockups.spec.ts`, KO-811) runs the module end to end: see `e2e/README.md`.

## Demo

- `/dev/shell?open=mockups` opens the window on board FinDesign's 14 screens in 3 journeys, on S-06, with phone and
  desktop kept (`mockupsADessiner` in `e2e/screens/demo-states.ts`). `&mockups=drawn` opens S-05 drawn on both
  supports (`mockupsRelire`; choosing "Ordinateur" gives `mockupsOrdinateur`), `&mockups=phoneonly` drawn on the phone
  only (`mockupsUnSupport`); `&mockups=faults` with Koklo's warnings, a red outside the charte, F-007.4 not marked
  and the title cut on the phone, outlined while its line is hovered (`mockupsAlertes`, KO-803); `&mockups=unchecked`
  a revision without check (`mockupsSansControle`); `&mockups=drawing` S-05 while Léa's Claude Code draws it
  (`mockupsEnCours`, KO-804), `&mockups=silent` the same agent silent for 42 minutes (`mockupsSilencieux`),
  `&mockups=noagent` S-06 for a person without agent token (`mockupsSansAgent`); `&mockups=koklo` S-06 while Koklo
  draws it (`mockupsKokloDessine`, KO-805), `&mockups=nokey` "Dessiner avec Koklo" without an AI key
  (`mockupsSansCle`; elsewhere the demo's drawing answers after a moment and keeps nothing); "Valider, envoyer à
  Marie" answers as the module would, refused for `phoneonly` (`mockupsRefus`, KO-806); "Jouer" on S-05 then its button
  opens S-06, not drawn (`mockupsJouer`); the Retouche tab with the button selected (`mockupsRetouche`, KO-807),
  nothing selected (`mockupsRetoucheRien`), the SMS reminder drawn on the phone only (`mockupsRetoucheUnSupport`), and
  `&mockups=retouchfail` refusing the retouch by hand (`mockupsRetoucheErreur`); `&mockups=asked` S-05 back to
  review with Marie's change request in the Avis tab (`mockupsDemande`, KO-808); `&mockups=avis` S-04 with Marie's
  word on "Continuer" and Léa's answer in the Avis tab (`mockupsAvis`, KO-809), `&mockups=avismany` with four more
  words (`mockupsAvisPlusieurs`), replies and "Résoudre" answering without keeping anything; retouches answer as the module would
  and keep nothing; the HTML is the module's sample, `src/demo/fin-mockups.ts`. `&mockups=nolist` before the list is validated
  (`mockupsNoList`), `&mockups=loading` and `&mockups=failed` for the loading and error states. Each has a `…Dark`
  twin with `&theme=dark`.

## Seed

- `mockups-relire` (extends `design-overview`): S-05 drawn on the phone and the computer by "Claude Code · poste de
  Léa", pushed by Léa, revision 1, to review, with Koklo's check (the board's lines). Its Design gives S-05 the state
  to code "Message « téléphone mal écrit »".
- `mockups-marie-ecran` (extends `design-marie-ecrans`, KO-808): S-04 "Choix du créneau" drawn on the phone and the
  computer (revision 3), with Marie, for her screen page (boards `FinMarieEcran`, `FinMarieEcranSombre`).
- `mockups-avis` (extends `mockups-marie-ecran`, KO-809): Marie's word pinned yesterday on S-04's "Continuer" on the
  phone, and Léa's answer this morning (board `FinMaquettesAvis`).
- `mockups-en-cours` (extends `design-overview`, KO-811): "Claude Code · poste de Léa" drawing S-05, launched by Léa
  three minutes ago, three steps done, drawing on the phone (board `FinMaquettesEnCours`). The seed writes the session,
  not the token: the card reads the name kept on the session.
- `mockups-marie-valide` (extends the Design's `design-marie-ecran-valide`, KO-811): S-04, revision 3, validated by
  Marie six days ago on the computer and the phone (board `FinMarieEcranValide`).

## Privacy

`src/privacy.ts` exports a person's comments and the drawings she launched; erasing her deletes her comments and
forgets her as the one who resolved a comment or launched a drawing.

## Development

```bash
pnpm --filter @koklo/mockups messages   # compiles src/messages/{fr,en}.json
pnpm --filter @koklo/mockups test --force
pnpm db:generate <name>                  # the next migration of mockups_drawings, mockups_comments
```
