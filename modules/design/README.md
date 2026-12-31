# Design

The `design` module of Koklo (sprint 7, KO-701): what the client's product will look like. The Design app ("Ce que
verra la cliente", the pink palette) is opened from the Framing folder's Design tile. Its sidebar has Aperçu, Charte,
Supports, then Écrans with its count and one line per journey with its own count. Its overview (board `FinDesign`) says
where the design system, the supports and the screens stand. It also shows how the Design is made and what the coding
agent receives for each screen. Before anything exists it shows one sentence, "Demander à Koklo de proposer" (it opens
Koklo until KO-702 makes it propose) and the place for the client's optional logo.

It is a preview module, off unless the instance lists it in `KOKLO_PREVIEW_MODULES`, with `framing` (see
[preview modules](../../docs/guides/preview-modules.md)).

## The spec (format 4)

The Design lives in the project's spec repository, under `design/`. Each kind has a codec in `core/sync`
(`designSystemCodec`, `designSupportsCodec`, `designScreenListCodec`, `designScreenCodec`, `designJourneyCodec`). Its
schema is in `core/spec-format` (`design.ts`). Every change goes through `writeEntity`.

| Kind                 | File                         | Holds                                                                    |
| -------------------- | ---------------------------- | ------------------------------------------------------------------------ |
| `design.system`      | `design/system.yaml`         | revision, state and steps, colours, typography, components, Koklo's why  |
| `design.supports`    | `design/supports.yaml`       | phone, desktop, tablet: priority, width, whether the client validates    |
| `design.screen-list` | `design/screens.yaml`        | where the list of screens stands (proposed, accepted, validated)         |
| `design.screen`      | `design/screens/S-nn.yaml`   | title, purpose, journey, features, states, data, notes, state, dismissed |
| `design.journey`     | `design/flows/P-<slug>.yaml` | title, description, position, screens in order                           |

- A step (`proposed`, `accepted`, `validated`) keeps who did it (a person's id, or `koklo`) and when. The operations give
  the person's name.
- A legacy `design/screens/S-nn.json` is still read, as a screen to draw, and rewritten as `S-nn.yaml` at the next
  commit. A legacy flow (`etapes`) is still read too; the Design reads only the format 4 journeys.
- While `design` is off, the sync leaves `design/` alone. With it on, the first commit that holds a Design change moves a
  format 3 repository to `spec_version: 4`.

## Operations

All of them are served on the three doors (screen, MCP, Koklo agent).

- `design.overview` (read, `design.read`): what the overview shows. It gives `empty`, the design system's state, steps
  and colours, the supports, the list's state, the screen counts (total, validated, with the client, to review; set-aside
  screens left out) and the journeys with their counts. It also gives the current version, the version the Design is
  frozen for, the client's first name (from the design system's validation) and the logo.
- `design.system` (read, `design.read`): the whole design system, null while there is none.
- `design.supports` (read, `design.read`): the supports, in order (first, then, excluded).
- `design.screens` (read, `design.read`): the screens by number, those of one journey with `journey`, and the list's
  state.
- `design.journeys` (read, `design.read`): the journeys in order, with their live screens and counts.
- `design.setLogo` (write, `design.write`): the client's logo, a PNG, JPEG or WebP data URL of 80,000 characters at
  most (the screen shrinks it to 128 px); `null` removes it. It is kept in the module's table `design_logos`, one row
  per project, and logged.

## Window

`src/ui/app/design-screen.tsx` serves every route: `/` (the overview, or the empty state), `/system`, `/supports`,
`/screens` and `/journey/$journey`. Charte, Supports, Écrans and the journeys show a simple page until their tickets
(KO-704, KO-706, KO-708). The trail reads "Cadrage › Design"; Cadrage opens the Framing app. The banner "L'écran … est
dessiné" comes with the Mockups app (sprint 8).

## Demo

- `pnpm seed --state design-overview` writes board `FinDesign`'s Design through `writeEntity`: the design system and the
  list validated by Marie, 14 screens in three journeys, 3 validated, S-04 with Marie, S-05 to review.
- `/dev/shell?open=design` opens the window on the same data (`designOverview` in `e2e/screens/demo-states.ts`), and
  `&design=empty` before anything is proposed (`designEmpty`).

## Development

```bash
pnpm --filter @koklo/design messages   # compiles src/messages/{fr,en}.json
pnpm --filter @koklo/design test --force
pnpm db:generate <name>                 # the next migration of design_logos
```
