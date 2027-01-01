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
and Koklo to retry on it (KO-805).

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
  per screen; silent after 30 minutes without a report (`src/domain/drawings.ts`).
- `mockups_comments`: a comment on a mockup's revision and support, on a point or an element, its replies
  (`parentId`), resolved or not and by whom.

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
  (her own read comes with KO-808).
- `mockups.check` (read, `design.read`, KO-803): Koklo's check stored with a screen's current revision (`revision`
  left out, or the current one; an earlier one is refused, `mockups.error.noRevision`: it is in the spec's history),
  `null` for a revision saved before the check existed. A screen not drawn is refused (`mockups.error.notDrawn`), so
  is the client.
- `mockups.startDrawing` (write, `design.write`, KO-804, "Lancer le dessin"): opens a drawing session of a screen for
  one of the caller's own agent tokens (`agents.listTokens`, not revoked: `mockups.error.noToken`); a session already
  running on the screen is abandoned. A screen not in the validated list is refused (`mockups.error.noScreen`).
- `mockups.abandonDrawing` (write, `design.write`, KO-804, "Abandonner"): ends a running session; an agent only its
  own token's (`mockups.error.otherAgent`), an ended one is refused (`mockups.error.drawingEnded`).
- `mockups.reportDrawing` (write, `design.write`, KO-804): the agent's whole list of steps (at most 20), which replaces
  the session's; a step unchanged keeps its time.
- `mockups.drawings` (read, `design.read`, KO-804): the running sessions, for an agent only those waiting for its
  token; `screenId` keeps one screen's. Each with its token and agent's name, who launched it, its steps, its last
  sign of life and whether it is silent.
- `mockups.push` (write, `design.write`, KO-804, what `koklo design push S-05` calls): one HTML document per support,
  saved through `saveMockup` (a new revision drawn by the token's agent, or by the person without a session); ends the
  running session as `pushed`; returns the revision, the supports, what the sanitizer removed and Koklo's check.
- `mockups.instructions` (read, `design.read`, KO-804): the drawing instructions in English (Markdown), from the
  supports kept; `design.brief` returns them with the current mockup, and `koklo design pull` writes them to
  `instructions.md`.

Every write emits `mockups.drawingChanged` (the session, its screen, state and number of steps), which reaches the
open windows live (`module.event` on `/events`): the Agent tab follows the steps without reloading.

## Window

- The sidebar has one section per journey, each screen with its state word; the selected screen is highlighted.
- The screen's bar: the id, the title, the state chip ("À dessiner", "L'agent dessine", "À relire", "Chez Marie",
  "Validé"), the supports segment when more than one is kept, and "Jouer" (a toggle for now; KO-806 plays the journey).
- The canvas draws the mockup of the support chosen in its frame, on a dot grid, scaled to fit, never cropped: the phone
  (390 px wide, a rounded dark frame), the computer (a browser bar with its three dots and the page's address, 1440 px
  wide) and the tablet (768 px). The document renders in an `iframe` with `sandbox=""` and a Content Security Policy
  that loads nothing but what it carries (`src/ui/render/`): no script, no origin, no request, Koklo's included; the
  charte's fonts are handed to it as `data:` URLs (`webFontFaces` in `@koklo/ui`). "Pas encore dessiné" before a
  mockup, "Pas encore dessiné sur ordinateur" for a support not drawn yet, "Maquette trop lourde" above 512 KB.
- The pane (310 px) holds the tabs Agent, Retouche and Avis (the last two come with KO-807 and KO-808). The Agent tab of
  a screen to draw (KO-804, `src/ui/app/agent-tab.tsx`) says what the agent reads before drawing (the charte and who
  validated it, the features, the data of the sheet, the neighbouring screens, from `design.brief`), then "Agent
  local" with the person's agent tokens, "Lancer le dessin" and "Dessiner avec Koklo" (it only says Koklo will soon
  draw: KO-805); without a token, "Aucun agent branché", how to create one and "Ouvrir les Réglages". Shown only to
  `design.write`.
- While a session runs, the Agent tab shows "Claude Code dessine", "Sur le poste de Léa, depuis 3 min", the steps
  reported (checked, in progress, to come), "Rien à faire…" and `koklo design push S-05`; a silent agent shows
  "L’agent ne répond plus" with "Relancer" and "Abandonner". The chip says "L’agent dessine", the sidebar "en cours",
  and the canvas shows the revision already pushed, else a skeleton of the page.
- A drawn screen's Agent tab holds the card "Contrôle de Koklo" (KO-803, `src/ui/app/check-card.tsx`): a green check
  per passed line, an orange mark per warning, the stored lines with the measured one before the states. The canvas
  measures each support's document in a hidden copy (`src/ui/render/layout-probe.tsx`, `layout.ts`: texts cut by
  their box or the page's width, texts overlapping): "Aucun texte coupé ni chevauché, sur les deux supports", or the
  elements at fault. Hovering or focusing a line outlines its elements on the canvas (the measured faults, the
  colours' selectors). "Koklo n’a pas contrôlé cette version" for a revision saved before the check; nothing in the
  card blocks sending the screen (KO-806).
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
  `mockupsSansAgent` and the dark twins are checked by hand.
- `FinMaquettes` (demo state `mockupsRelire`, phone) and `FinMaquettesOrdinateur` (`mockupsOrdinateur`, browser):
  compared for the canvas (KO-802). The frame is a drift (KO-1226: the board draws S-05 in Georgia, the frame in
  Fraunces and Inter); "Dessiné par…" and the buttons are pending (KO-806). "Contrôle de Koklo" is built (KO-803: the
  demo gives the board's four lines) and checked by hand next to the board, light and dark; it stays pending until
  KO-806 puts "Dessiné par…" above it (it stands 48 px higher meanwhile).
  `mockupsUnSupport` (drawn on the phone only) is checked by hand.
- `FinMaquettesSombre`, `FinMarieEcran*`: pending (KO-808, KO-811). `mockupsADessinerDark` and `mockupsNoList(Dark)`
  are checked by hand until then.

## Demo

- `/dev/shell?open=mockups` opens the window on board FinDesign's 14 screens in 3 journeys, on S-06, with phone and
  desktop kept (`mockupsADessiner` in `e2e/screens/demo-states.ts`). `&mockups=drawn` opens S-05 drawn on both
  supports (`mockupsRelire`; choosing "Ordinateur" gives `mockupsOrdinateur`), `&mockups=phoneonly` drawn on the phone
  only (`mockupsUnSupport`); `&mockups=faults` with Koklo's warnings, a red outside the charte, F-007.4 not marked
  and the title cut on the phone, outlined while its line is hovered (`mockupsAlertes`, KO-803); `&mockups=unchecked`
  a revision without check (`mockupsSansControle`); `&mockups=drawing` S-05 while Léa's Claude Code draws it
  (`mockupsEnCours`, KO-804), `&mockups=silent` the same agent silent for 42 minutes (`mockupsSilencieux`),
  `&mockups=noagent` S-06 for a person without agent token (`mockupsSansAgent`); the HTML is the module's sample, `src/demo/fin-mockups.ts`. `&mockups=nolist` before the list is validated
  (`mockupsNoList`), `&mockups=loading` and `&mockups=failed` for the loading and error states. Each has a `…Dark`
  twin with `&theme=dark`.

## Seed

- `mockups-relire` (extends `design-overview`): S-05 drawn on the phone and the computer by "Claude Code · poste de
  Léa", pushed by Léa, revision 1, to review, with Koklo's check (the board's lines). Its Design gives S-05 the state
  to code "Message « téléphone mal écrit »".

## Privacy

`src/privacy.ts` exports a person's comments and the drawings she launched; erasing her deletes her comments and
forgets her as the one who resolved a comment or launched a drawing.

## Development

```bash
pnpm --filter @koklo/mockups messages   # compiles src/messages/{fr,en}.json
pnpm --filter @koklo/mockups test --force
pnpm db:generate <name>                  # the next migration of mockups_drawings, mockups_comments
```
