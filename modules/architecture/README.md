# Architecture

The `architecture` module of Koklo (sprint 13, KO-1310): how the site is cut into parts, how they talk and why, the
last piece the coding agent needs. A thin module on the Kit's deliverable engine (KO-1302, KO-1303): it brings its
sections, its item kinds and its words; the engine gives the operations, the window and the Framing, Review and
Versions participations. See [Create a module](../../docs/guides/create-a-module.md).

A preview module: off unless `KOKLO_PREVIEW_MODULES` lists it, with `framing` ([preview modules](../../docs/guides/preview-modules.md)).
It opens from the Framing folder's Architecture tile and has no tile of its own. No board draws it yet (KO-1252): its
pages follow the Data and Technical ones.

## What is in it

| Path                         | What                                                                                                 |
| ---------------------------- | ---------------------------------------------------------------------------------------------------- |
| `koklo.module.ts`            | The manifest: the engine's operations and participations, `architecture.schema`, the client's page.  |
| `src/deliverable.ts`         | `defineDeliverable`: Schéma, Composants by layer, Décisions (ADR), Flux, the summary.                |
| `src/agent/`                 | What Koklo is told to propose the architecture and to write the client's summary.                    |
| `src/proposal.ts`            | What Koklo reads (Technical's stack and API, the data model, the Functional spec) and how it writes. |
| `src/domain/architecture.ts` | What a person writes of a component, a decision and a flow; the checks; decision numbers.            |
| `src/operations/schema.ts`   | `architecture.schema`: the layers and their components, the links, and what the checks found.        |
| `src/demo/salon.ts`          | The salon's 10 components in 4 layers, 7 decisions, 3 flows, and the client's summary.               |
| `src/seed.ts`                | `architecture-salon` (being framed) and `architecture-fige` (frozen for v0.1.0, then being built).   |
| `src/ui/app/`                | The window (the engine's) with the module's view, the schema, the checks and a flow's sequence.      |
| `src/ui/client/`             | "L’architecture" in the client's "Votre projet" (the shell's client pages) and its sidebar entry.    |
| `src/messages/`              | The texts: `fr.json` (reference) and `en.json`, keys `architecture.area.meaning`.                    |

## The files

The spec repository holds `architecture/groups.yaml` (the layers, section `components`: Utilisateurs, Applications,
Services, Données et externes), `architecture/components/<id>.yaml` (a component: title, role, technology, links to
other components with a label, asynchronous or not), `architecture/adr/ADR-nnn.md` (a decision, in Markdown: front
matter with its title and status `proposed`, `accepted` or `superseded`, then `## Context`, `## Decision`,
`## Consequences`), `architecture/flows/<id>.yaml` (a flow: title, description, steps from one component to another
with a label, asynchronous or not) and `architecture/summary.yaml` (the client's plain-language summary). Their formats
are `core/spec-format`'s (format 6).

## Rules

- The schema draws the layers top to bottom as sober bands, each component a neutral box that opens its page; the
  links say what passes, an asynchronous one is dotted. The violet accent is only in the layers' names.
- A link or a flow's step names a component that exists: the save is refused otherwise
  (`architecture.error.unknownLink`, `architecture.error.unknownStep`). A component removed later, or one in no
  layer, is flagged on the schema and on the page of the item concerned, never broken.
- A decision's number is `ADR-nnn`, the next free one when none is given.
- Koklo proposes the components following the stack, one decision per settled choice of the stack (two roles settled
  with the same choice share one; a role still `À trancher` gets none), and the flows of the version's main journeys.
- Marie validates nothing here: her signature of the version covers it. She reads the summary once a version holding
  the architecture frozen is handed to her.

## Boards and operations

No board draws it (KO-1252). Its pages are audited in the dark theme and on a phone by `e2e/a11y/dark.spec.ts`
(`architectureSchema`, `architectureComposants`, `architectureDecision`, `architectureFlux`, demo
`/dev/shell?deliverables=fige`), and checked by hand against the Data and Technical ones.

The operations: the engine's `architecture.overview`, `architecture.groups`, `architecture.items`, `architecture.item`, `architecture.createGroup`, `architecture.updateGroup`, `architecture.deleteGroup`, `architecture.createItem`, `architecture.updateItem`, `architecture.moveItem`, `architecture.deleteItem`, `architecture.diff`, `architecture.propose`, `architecture.proposal`, `architecture.summary`, `architecture.writeSummary`, `architecture.updateSummary` and `architecture.clientSummary` (see the
[deliverable format](../../docs/guides/deliverable-format.md)), and the module's `architecture.schema`.
