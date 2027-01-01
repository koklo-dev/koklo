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

| Kind             | File                       | Holds                                                                        |
| ---------------- | -------------------------- | ---------------------------------------------------------------------------- |
| `mockups.mockup` | `design/mockups/S-nn.yaml` | screen, revision, supports drawn, who drew it (agent, Koklo, a person), when |

The codec is `mockupCodec` in `core/sync` (a design spec: synced while the Design is previewed); the schema is
`MockupSchema` in `core/spec-format` (`mockup.ts`). The file's name must match its screen. KO-801 stubs the format;
KO-802 owns it, with the HTML drawn beside it.

## Tables

- `mockups_drawings`: a drawing of a screen: who draws it (`drawer`, the agent token, the person who launched it), the
  steps it reports, its state (`running` while it draws) and when it started and ended.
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

## Window

- The sidebar has one section per journey, each screen with its state word; the selected screen is highlighted.
- The screen's bar: the id, the title, the state chip ("À dessiner", "L'agent dessine", "À relire", "Chez Marie",
  "Validé"), the supports segment when more than one is kept, and "Jouer" (a toggle for now; KO-806 plays the journey).
- The canvas scales the support's frame (phone 390 × 808, desktop 1280 × 800, tablet 768 × 1024) to fit, never
  cropped, on a dot grid.
- The pane (310 px) holds the tabs Agent, Retouche and Avis. The Agent tab lists what the agent reads before drawing;
  its brief and buttons come with KO-804 and KO-805, the other tabs with KO-807 and KO-808.
- Narrow window: below 620 px the sidebar gives way to a screen picker in the bar; with less than 520 px for the pane
  beside the canvas, the pane comes under it.
- States: loading, error (with Réessayer), no validated list ("Ouvrir le Design"), no screens, unknown screen,
  forbidden (the client), dark.

## Boards

- `FinMaquettesADessiner`: compared (demo state `mockupsADessiner`). The sidebar and the lights are drift
  (`one-window-rule`); the Agent brief's details and its bottom are pending (KO-804).
- `FinMaquettesSombre`, `FinMarieEcran*`: pending (KO-808, KO-811). `mockupsADessinerDark` and `mockupsNoList(Dark)`
  are checked by hand until then.

## Demo

- `/dev/shell?open=mockups` opens the window on board FinDesign's 14 screens in 3 journeys, on S-06, with phone and
  desktop kept (`mockupsADessiner` in `e2e/screens/demo-states.ts`). `&mockups=nolist` before the list is validated
  (`mockupsNoList`), `&mockups=loading` and `&mockups=failed` for the loading and error states. Each has a `…Dark`
  twin with `&theme=dark`.

## Privacy

`src/privacy.ts` exports a person's comments and the drawings she launched; erasing her deletes her comments and
forgets her as the one who resolved a comment or launched a drawing.

## Development

```bash
pnpm --filter @koklo/mockups messages   # compiles src/messages/{fr,en}.json
pnpm --filter @koklo/mockups test --force
pnpm db:generate <name>                  # the next migration of mockups_drawings, mockups_comments
```
