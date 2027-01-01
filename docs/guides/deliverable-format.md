# The deliverable engine and format 6

Sprint 13 built one engine for the deliverables that are lists of items: the Data, the Technical and the Architecture
(KO-1301 to KO-1311). Sprint 15 adds Security and Quality on it. This guide is for a contributor who adds a deliverable,
an item kind or a section: what goes where, what the engine generates, and the files it writes.

## Where the engine lives

A module imports only the Kit, the UI and the shell (ADR 0004), so the engine is split along those boundaries:

| Part                                   | What                                                                                                                  |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `core/spec-format/src/deliverable.ts`  | The shared item envelope, `defineItemFormat`, `groupsFormat`, `summaryFormat`, `DELIVERABLE_FORMAT` (6).              |
| `core/spec-format/src/deliverables.ts` | Each item kind's schema and file (`DataTableSchema`, `data/tables/{key}.yaml`…) and `DELIVERABLE_ITEM_FORMATS`.       |
| `core/sync/src/codecs.ts`              | `deliverableCodec(format)`: one codec per item format, under its module's flag (`deliverableCodecs()`).               |
| `core/kit/src/deliverable.ts`          | `defineDeliverable`: the operations, the permissions and the `review`, `versionChanges` and `framing` participations. |
| `core/kit/src/deliverable-proposal.ts` | Koklo's proposal (`<module>.propose`, `<module>.proposal`), with `defineDeliverableRuns` (`deliverable-runs.ts`).     |
| `core/kit/src/deliverable-summary.ts`  | The client's summary (`<module>.summary`, `writeSummary`, `updateSummary`, `clientSummary`).                          |
| `core/ui/src/deliverable/`             | The window's pieces (lists, groups, sheet, summary cards) and Marie's summary page.                                   |
| `core/shell/src/deliverable/`          | `DeliverableWindow`, the pages, the proposal dialog, the summary section and the client's pages.                      |

A module (`modules/data`, `modules/technical`, `modules/architecture`) brings only its item schemas for the Kit (it
cannot import `core/spec-format`, so it writes its closed lists again and the API's tests check they stay the format's),
its sections, its columns and sheets, its checks and Koklo's instructions.

## The files (format 6)

Each item is one YAML file at a fixed path, its keys in English snake_case. A deliverable's groups are one ordered
file keyed by section, and its client's summary one file:

```
data/groups.yaml                      the groups, by section (kind data.group)
data/tables/rendez_vous.yaml          an item (kind data.table)
data/samples/<id>.yaml
data/summary.yaml                     what the client reads (kind data.summary)
tech/groups.yaml
tech/stack/<id>.yaml                  technical.choice
api/endpoints/<zone>.<verb>.yaml      technical.operation (key rdv.create)
nfr/NFR-nnn.yaml                      technical.requirement
tech/environments/<id>.yaml           technical.environment
tech/summary.yaml
architecture/groups.yaml
architecture/components/<id>.yaml     architecture.component
architecture/adr/ADR-nnn.md           architecture.adr (front matter, then sections)
architecture/flows/<id>.yaml          architecture.flow
architecture/summary.yaml
```

The paths are the historical ones. A legacy file in French that the old schemas read is rewritten in English at the
next commit (an item format's `legacy`); a legacy file that does not parse is left alone. The spec moves to
`spec_version: 6` (format 5 plus these files; nothing else moves).

Every item carries the Functional spec's review envelope: `proposed_by` (`koklo`), `to_review`, `reviewed`,
`proposed_why` and `added_in`, and `planned_for`, which the sync adds as for a feature. An item in a grouped section
names its `group` (a slug of `groups.yaml`); a flat section's items name none. A secret value is refused anywhere in
the spec by the host (`kit.error.secretValue`): a file names secrets, never their values.

An item changed for a later version (ADR 0003) is written as its evolution for that version (`updateItem` with
`forVersion`), read with `item` and `at`, compared by `diff`, and folded when the version is signed.

## Adding an item kind

1. In `core/spec-format/src/deliverables.ts`: its schema (spread `ITEM_ENVELOPE` and, if grouped, `ITEM_GROUP`) and
   `defineItemFormat({ kind, path, schema, plannable: true, key?, legacy?, markdown? })`; add it to
   `DELIVERABLE_ITEM_FORMATS` under its module. The codec follows from it.
2. In the module's `src/deliverable.ts`: a `DeliverableItemDefinition` with the same `kind`, its `unit`, its `input`
   (what a person writes), `titleField` and `summaryField`, its `sheet` rows, its `table` if it holds one, its `cells`
   for the list's columns, its `measures`, `keyOf` or `keyPattern` when the key is not its title in words, and its
   `check` against the other items (a reference that names no table is refused with the module's message).
3. The section that lists it (`kind: "list"`, grouped unless `flat`) or draws it (`diagram`), and the window's
   columns in the module's view (`DeliverableSectionView`).

## What `defineDeliverable` generates

For a module `m`: the permissions `m.read`, `m.write` and, with a `summary` section, `m.clientRead`; the operations
`m.overview`, `m.groups`, `m.items`, `m.item`, `m.createGroup`, `m.updateGroup`, `m.deleteGroup`, `m.createItem`,
`m.updateItem`, `m.moveItem`, `m.deleteItem` and `m.diff`; with a `proposal`, `m.propose` and `m.proposal`; with a
`summary`, `m.summary`, `m.writeSummary`, `m.updateSummary` and `m.clientSummary`. The participations make it take part
in the Review (groups accepted whole, a proposal's sheet), the Versions' Changes tab (the sheet's rows as lines) and the
Framing (freeze and reopen from its window). Section kinds are `list`, `diagram` and `summary`; `matrix` and `coverage`
are reserved for sprint 15 and refused until then.

Freezing needs at least one item and nothing left to review, and is refused while Koklo writes. The client validates
nothing in an engine deliverable: it declares no `validation` participation, and her signature of the version covers
it. Her page (`Comment l’agence le construit` in `Votre projet`) shows once a version holding it frozen, with a summary,
is handed to her.

## Koklo's proposal and summary

`proposal` takes the module's runs table (`defineDeliverableRuns(module)` gives `<module>_runs`), its instructions (in
English), its `sources` (what it reads, through `ctx.call`), the JSON schema of each item kind and the limits by
section: `L’essentiel` by default, `Complet` on request; what goes beyond, what fails the checks and what exists already
are the run's `leftOut`, each with its reason. `summary` takes the module's instructions; Koklo writes 2 to 6 points
in plain words, right after a freeze from the window or on request, unless the team wrote it. The simulated model
(`KOKLO_LLM=fake`, `core/llm/src/testing/`) answers the salon for each deliverable, so the journeys and the tests run
without a key.

## Checking it

- `pnpm --filter @koklo/kit test` (the engine), the module's tests over the in-memory spec, and
  `apps/api/test/*.integration.test.ts` over Postgres (the closed lists equal to the format's, the secrets refused).
- The boards: the demo states in `e2e/screens/demo-states.ts` read the `/dev/shell` demo with `deliverables=fige`
  (`apps/web/src/dev/shell-demo-deliverables.ts`, the real modules over an in-browser spec); `docs/screens/index.json`
  compares them.
- The journey: `e2e/journey/deliverables.spec.ts` (`playwright.deliverables.config.ts`).
