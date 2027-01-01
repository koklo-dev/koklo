# Data

The `data` module of Koklo (sprint 13, KO-1304): what the site records, in domains, with the relations, readable by
the team and by the coding agent. A thin module on the Kit's deliverable engine (KO-1302, KO-1303): it brings its
sections, its item kinds and its words; the engine gives the operations, the window and the Framing, Review and
Versions participations. See [Create a module](../../docs/guides/create-a-module.md).

A preview module: off unless `KOKLO_PREVIEW_MODULES` lists it, with `framing` ([preview modules](../../docs/guides/preview-modules.md)).
It opens from the Framing folder's Data tile and has no tile of its own.

## What is in it

| Path                       | What                                                                                                                               |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `koklo.module.ts`          | The manifest: the engine's operations and participations, `data.diagram`, `data.fieldsFor`, the window.                            |
| `src/deliverable.ts`       | `defineDeliverable`: Diagramme (`diagram`), Tables grouped by domain, Jeux d'exemple (flat), the client's summary; sheets, checks. |
| `src/agent/`               | What Koklo is told to propose the data model (KO-1305) and to write the client's summary (KO-1307).                                |
| `src/domain/tables.ts`     | The closed list of field types and cardinalities, what a person writes, the reference check, the links.                            |
| `src/domain/fields-for.ts` | The tables and fields a list of names speaks of.                                                                                   |
| `src/operations/`          | `data.diagram` and `data.fieldsFor` (reads, `data.read`).                                                                          |
| `src/demo/salon.ts`        | The salon's 6 tables in 4 domains and 3 sample sets of boards FinDonnees\*.                                                        |
| `src/seed.ts`              | `data-salon` (being framed) and `data-fige` (frozen for v0.1.0 on 6 Feb., the boards).                                             |
| `src/ui/app/`              | The window (the engine's), the diagram, and the page that changes a table by hand.                                                 |
| `src/ui/client/`           | "Vos données" in the client's "Votre projet" (the shell's client pages) and its sidebar entry (KO-1307).                           |
| `src/messages/`            | The texts: `fr.json` (reference) and `en.json`, keys `data.area.meaning`.                                                          |

## The files

The spec repository holds `data/groups.yaml` (the domains, section `tables`), `data/tables/<id>.yaml` (a table: id,
group, title, role, fields with name, type, required, note, reference and personal, relations with target and
cardinality), `data/samples/<id>.yaml` and `data/summary.yaml` (the client's plain-language summary: lead, points,
written by, at). Their formats are `core/spec-format`'s (`data.group`, `data.table`,
`data.sample`, `data.summary`, format 6); the module writes the closed lists again (it imports only the Kit) and the API's tests check
they stay the format's.

## Rules

- A field's `reference` and a relation's `target` name a table that exists: the save is refused with the field's name
  (`data.error.unknownReference`), as the old rule 4 of the spec format did. A table may name itself. Removing a table
  is not refused; the tables that cite it are refused at their next save.
- A field that cites a table is a `uuid`. A reference no relation declares is drawn as many to one (`n → 1`), optional
  when its field is not required.
- The client reads only the summary (KO-1307): Koklo writes it when the Data is frozen or on request
  (`data.writeSummary`), the team changes it (`data.updateSummary`), and she reads it in "Votre projet" with the
  document read only (`data.clientSummary`, `data.clientRead`) once a version holding the Data frozen is handed to her.
  Her roles never hold `data.read`. She validates nothing here: her signature of the version covers it.

## Boards and operations

The boards (KO-1312, `docs/screens/index.json`, seed `data-fige`, demo `/dev/shell?deliverables=fige`): `FinDonnees`
(the diagram), `FinDonneesTables`, `FinDonneesGroupe`, `FinDonneesTable`, `FinDonneesYaml`, `FinLivrablesSombre` (the
dark theme) and `FinMarieDonnees` (Marie's page), all compared; what the build draws otherwise (the window's sidebar,
key order, the YAML's English keys) is drifted with its ticket. The dark theme and the phone are audited by
`e2e/a11y/dark.spec.ts`; the circuit runs in `e2e/journey/deliverables.spec.ts`.

The operations: the engine's `data.overview`, `data.groups`, `data.items`, `data.item`, `data.createGroup`, `data.updateGroup`, `data.deleteGroup`, `data.createItem`, `data.updateItem`, `data.moveItem`, `data.deleteItem`, `data.diff`, `data.propose`, `data.proposal`, `data.summary`, `data.writeSummary`, `data.updateSummary` and `data.clientSummary` (see the
[deliverable format](../../docs/guides/deliverable-format.md)), and the module's `data.diagram` and `data.fieldsFor`.

## Work on it

```bash
pnpm --filter @koklo/data test      # its tests
pnpm --filter @koklo/data messages  # after editing a catalog while `pnpm dev` is not running
pnpm seed --state data-fige         # the boards' state
```
