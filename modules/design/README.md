# Design

The `design` module of Koklo (sprint 7, KO-701, KO-702): what the client's product will look like. The Design app ("Ce que
verra la cliente", the pink palette) is opened from the Framing folder's Design tile. Its sidebar has Aperçu, Charte,
Supports, then Écrans with its count and one line per journey with its own count. Its overview (board `FinDesign`) says
where the design system, the supports and the screens stand. It also shows how the Design is made and what the coding
agent receives for each screen. Before anything exists it shows one sentence, "Demander à Koklo de proposer" and the
place for the client's optional logo. Koklo then proposes a design system (board `FinDesignProposition`, KO-702), which
the team reviews.

It is a preview module, off unless the instance lists it in `KOKLO_PREVIEW_MODULES`, with `framing` (see
[preview modules](../../docs/guides/preview-modules.md)).

## The spec (format 4)

The Design lives in the project's spec repository, under `design/`. Each kind has a codec in `core/sync`
(`designSystemCodec`, `designSupportsCodec`, `designScreenListCodec`, `designScreenCodec`, `designJourneyCodec`). Its
schema is in `core/spec-format` (`design.ts`). Every change goes through `writeEntity`.

| Kind                 | File                         | Holds                                                                    |
| -------------------- | ---------------------------- | ------------------------------------------------------------------------ |
| `design.system`      | `design/system.yaml`         | revision, steps, colours, typography, components, why, sample, basis     |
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

### How Koklo is asked

`design.proposeSystem` is marked `asksKoklo` (core/kit). On the screen and MCP doors the platform hands it the agent,
whose `draft()` makes one model call through `runDraft` (core/llm): the key guard, the module's instructions
(`src/agent/instructions.ts`), the data framed as untrusted (ADR 0011), the depth, and the JSON schema of the system
(`DRAFT_SCHEMA`, `src/domain/proposal.ts`). With no AI key it is refused with `kit.error.agentUnavailable` and nothing
changes. On the Koklo agent door no model run is nested (ADR 0005): Koklo, in conversation, writes the system itself and
passes it as `system`; without it the operation is refused with `kit.error.agentNested`. A system that does not hold
(fewer than two colours, a value that is not `#rrggbb`, a font that is not free) is refused and the previous proposal
stays.

## Window

`src/ui/app/design-screen.tsx` serves every route: `/` (the overview, or the empty state), `/system`, `/supports`,
`/screens` and `/journey/$journey`. While the system is proposed, `/system` shows Koklo's proposal (`src/ui/app/proposal.tsx`):
the title and its line, the three steps, Couleurs, Typographie (a sample in the proposed fonts, on its lightest colour),
the components as chips, "Pourquoi Koklo le propose" with "Proposer une autre direction" (an optional sentence), and
Écarter, Modifier, Accepter. Modifier opens Koklo's panel on the proposal until the inspector (KO-705); Accepter is
shown but inert until KO-703. While Koklo proposes, the window shows its progress and what was there stays; a failure
says why and keeps the previous proposal; with no AI key it offers "Ajouter une clé". The sample uses the font if the
device has it, else its fallback: Koklo's UI does not load the proposed fonts. Supports, Écrans and the journeys, and
the Charte of an accepted system, show a simple page until their tickets (KO-704, KO-706, KO-708). The trail reads "Cadrage › Design"; Cadrage opens the Framing app. The banner "L'écran … est
dessiné" comes with the Mockups app (sprint 8).

## Demo

- `pnpm seed --state design-overview` writes board `FinDesign`'s Design through `writeEntity`: the design system and the
  list validated by Marie, 14 screens in three journeys, 3 validated, S-04 with Marie, S-05 to review.
- `pnpm seed --state design-proposition` writes board `FinDesignProposition`'s Design: the same, with the design system
  Koklo has just proposed in place of the validated one (the 14 screens stay, so the sidebar matches the board).
- `/dev/shell?open=design` opens the window on the same data (`designOverview` in `e2e/screens/demo-states.ts`),
  `&design=empty` before anything is proposed (`designEmpty`), and `&design=proposed` on the proposed system
  (`designProposition`, opened at `/system`); proposing again and Écarter act in memory there.
- In tests, `SimulatedLlm` with `KOKLO_PROPOSAL_ANSWERS` (core/llm) answers a design system proposal with the board's
  system, or a sober one when the request says "sobre".

## Development

```bash
pnpm --filter @koklo/design messages   # compiles src/messages/{fr,en}.json
pnpm --filter @koklo/design test --force
pnpm db:generate <name>                 # the next migration of design_logos
```
