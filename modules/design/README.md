# Design

The `design` module of Koklo (sprint 7, KO-701 to KO-703): what the client's product will look like. The Design app ("Ce que
verra la cliente", the pink palette) is opened from the Framing folder's Design tile. Its sidebar has Aperçu, Charte,
Supports, then Écrans with its count and one line per journey with its own count. Its overview (board `FinDesign`) says
where the design system, the supports and the screens stand. It also shows how the Design is made and what the coding
agent receives for each screen. Before anything exists it shows one sentence, "Demander à Koklo de proposer" and the
place for the client's optional logo. Koklo then proposes a design system (board `FinDesignProposition`, KO-702). The
team accepts it and sends it to the client (board `FinDesignPropositionAcceptee`, KO-703). She validates it or asks for a
change on "La charte", in her "Votre projet" under "À quoi il ressemble".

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

- A step (`proposed`, `accepted`, `sent`, `validated`) keeps who did it (a person's id, or `koklo`) and when. The
  operations give the person's name. `sent` is when the team last sent the accepted system to the client (KO-703); the
  state stays `accepted` until she validates it.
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
- `design.acceptSystem` (write, `design.write`, KO-703): "Accepter". The system moves to `accepted`, and the `accepted`
  step keeps the person who accepted it. Refused when there is no system (`design.error.noSystem`) or when it is already
  accepted (`design.error.alreadyAccepted`).
- `design.sendSystem` (irreversible, `design.write`, KO-703): "Envoyer à Marie". It writes the `sent` step and puts a
  line in the bell of the people who hold `design.validate` (the client), opening "Votre projet" on `/design/charte`.
  Refused before acceptance and after her validation. Refused again while she has not answered; once she asks for a
  change, sending again answers her request. No e-mail is sent: the client's flow (KO-505, KO-507) notifies through
  the bell only.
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

`design.validate` is `clientOnly`, like `versions.validate`: only the client's roles hold it. The two client operations
also refuse anyone who holds `design.write`. The team's reads (`design.overview`, `design.system`, `design.supports`,
`design.screens`, `design.journeys`) are refused to the client: she reads `design.clientSystem` only. The Review
module's contracts count Koklo's proposals; no contract gathers client change requests, so a request shows in the
Design and in the bell, not in Review.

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
Écarter, Modifier, Accepter. Modifier opens Koklo's panel on the proposal until the inspector (KO-705). Once accepted
(KO-703), step 2 reads "accepté par Léa" and the header shows Modifier and "Envoyer à Marie". Once sent, the header
says since when the system is with her and step 3 says when it was sent. Her open request shows in a blue box above
the columns, with "Envoyer à Marie" back to send the adjusted system. Once she validates it, the page is titled
"Charte" and step 3 reads "Validé par Marie, le …". "Proposer une autre direction" shows only while the system is
proposed. While Koklo proposes, the window shows its progress and what was there stays; a failure
says why and keeps the previous proposal; with no AI key it offers "Ajouter une clé". The sample uses the font if the
device has it, else its fallback: Koklo's UI does not load the proposed fonts. Supports, Écrans and the journeys show a simple page until their tickets (KO-704, KO-706, KO-708). The trail reads "Cadrage › Design"; Cadrage opens the Framing app. The banner "L'écran … est
dessiné" comes with the Mockups app (sprint 8).

### The client's page

The module joins the client's "Votre projet" (`clientGroup`, joins `idea`, from the framing stage) under "À quoi il
ressemble", with one entry, "La charte", whose count is her state ("à valider", "validée", "changement"). The entry
appears once the system is sent. `src/ui/client/client-system-screen.tsx` shows the charte in her words: colour cards
with their names and usages, a sample in the two fonts, the components with their roles, then "Valider la charte",
"Demander un changement" (a dialog, as in KO-505) and "Un mot pas clair ?" (Koklo). Her open request shows in a blue
box. A Viewer reads the page with no buttons. The desktop's "waiting for your opinion" card has one line while the
charte waits for her (`src/ui/client/attention.ts`). There is no board for this page: it follows her other pages. It
was checked in light, dark and at phone width.

The `design` module is now in client spaces too (`spaces: ["product", "client"]`, and `clientSpace.defaultModules`,
core migration `0032_design-in-client-spaces`), as `functional` is.

## Demo

- `pnpm seed --state design-overview` writes board `FinDesign`'s Design through `writeEntity`: the design system and the
  list validated by Marie, 14 screens in three journeys, 3 validated, S-04 with Marie, S-05 to review.
- `pnpm seed --state design-proposition` writes board `FinDesignProposition`'s Design: the same, with the design system
  Koklo has just proposed in place of the validated one (the 14 screens stay, so the sidebar matches the board).
- `pnpm seed --state design-accepted` writes board `FinDesignPropositionAcceptee`'s Design: the system accepted by Léa,
  not sent yet. `design-sent` has it sent by Awa. `design-change-requested` adds Marie's request ("Le rose poudré est un
  peu pâle…").
- `/dev/shell?open=design` opens the window on the same data (`designOverview` in `e2e/screens/demo-states.ts`),
  `&design=empty` before anything is proposed (`designEmpty`), and `&design=proposed` on the proposed system
  (`designProposition`, opened at `/system`); proposing again and Écarter act in memory there. `&design=accepted`
  (`designPropositionAcceptee`), `&design=sent` and `&design=change` show the accepted system, the system with Marie and
  her request; Accepter and "Envoyer à Marie" act in memory.
- `/dev/shell?who=marie&stage=cadrage&open=idea&design=sent` (or `change`, `validated`, with `&theme=dark`) shows
  Marie's desktop with "La charte" under "À quoi il ressemble"; validating and asking for a change act in memory.
- In tests, `SimulatedLlm` with `KOKLO_PROPOSAL_ANSWERS` (core/llm) answers a design system proposal with the board's
  system, or a sober one when the request says "sobre".

## Privacy

`src/privacy.ts` exports a person's change requests and the organization's, and erases a person's requests.

## Development

```bash
pnpm --filter @koklo/design messages   # compiles src/messages/{fr,en}.json
pnpm --filter @koklo/design test --force
pnpm db:generate <name>                 # the next migration of design_logos, design_change_requests
```
