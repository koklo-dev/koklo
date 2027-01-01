# Technical

The `technical` module of Koklo (sprint 13, KO-1308, KO-1309): how the site is built, its API, what it must hold and where it runs,
decided before the first ticket and readable by the team and by the coding agent. A thin module on the Kit's
deliverable engine (KO-1302, KO-1303): it brings its sections, its item kinds and its words; the engine gives the
operations, the window and the Framing, Review and Versions participations. See
[Create a module](../../docs/guides/create-a-module.md).

A preview module: off unless `KOKLO_PREVIEW_MODULES` lists it, with `framing` ([preview modules](../../docs/guides/preview-modules.md)).
It opens from the Framing folder's Technical tile and has no tile of its own.

## What is in it

| Path                       | What                                                                                                         |
| -------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `koklo.module.ts`          | The manifest: the engine's operations and participations, the window, the client's page.                     |
| `src/deliverable.ts`       | `defineDeliverable`: Stack by role, API by zone, Exigences by category, Environnements (flat), the summary.  |
| `src/agent/`               | What Koklo is told to propose the technique and to write the client's summary.                               |
| `src/proposal.ts`          | What Koklo reads (the Functional spec, the data model, the organization's defaults) and how it writes.       |
| `src/domain/technical.ts`  | What a person writes of a choice, a requirement and an environment; secret names; requirement numbers.       |
| `src/domain/operations.ts` | What a person writes of an operation of the API (call, who, fields linked to Data); its `<zone>.<verb>` key. |
| `src/domain/contract.ts`   | `contractOf(operation, tables)`: the oRPC route with its zod input and output, typed from Data. Pure.        |
| `src/operations/`          | `technical.contract`: an operation's generated contract and the sheet's checks, reading Data.                |
| `src/demo/salon.ts`        | The salon's 8 choices, 8 operations, 6 requirements, 3 environments (boards FinTechnique\*), the summary.    |
| `src/seed.ts`              | `technical-salon` (being framed, the SMS still to settle) and `technical-fige` (frozen for v0.1.0, boards).  |
| `src/ui/app/`              | The window (the engine's) with the module's view, and `Contrat généré` under an operation's sheet.           |
| `src/ui/client/`           | "La technique" in the client's "Votre projet" (the shell's client pages) and its sidebar entry.              |
| `src/messages/`            | The texts: `fr.json` (reference) and `en.json`, keys `technical.area.meaning`.                               |

## The files

The spec repository holds `tech/groups.yaml` (the stack's families, section `stack`, and the requirements'
categories, section `requirements`), `tech/stack/<id>.yaml` (a choice: role, status `chosen` or `open`, choice,
options, why), `nfr/NFR-nnn.yaml` (a requirement: title, measurable target, statement, verification),
`tech/environments/<id>.yaml` (an environment: title, address, deployment, data set, secret names, notes) and
`api/endpoints/<zone>.<verb>.yaml` (an operation: title, call, who, access, input and output fields each naming the
Data field it carries as `<table>.<field>` or its own type, features; its zone in `tech/groups.yaml`, section `api`) and
`tech/summary.yaml` (the client's plain-language summary). Their formats are `core/spec-format`'s (format 6).

## Rules

- A choice still open shows `À trancher` and may list the options weighed; a settled one names its choice.
- A requirement's number is `NFR-nnn`, the next free one when none is given.
- An environment names its secrets (`STRIPE_SECRET_KEY`) and never gives them: a secret that is not a variable's name
  is refused by its position (`technical.error.secretName`, the value is never repeated), and the host refuses a secret
  value anywhere in the spec (`kit.error.secretValue`, `core/spec-format`'s detector).
- An operation's sheet is the source of truth: its contract (`technical.contract`) is generated from it and Data's
  fields (a reference is a uuid), never written by hand. The sheet warns of a Data field Data does not hold, naming
  it, and of an operation no feature calls; nothing is checked while Data holds no table or cannot be read.
- Marie validates nothing here: her signature of the version covers it. She reads the summary once a version holding
  the technique frozen is handed to her.

## Boards and operations

The boards (KO-1312, `docs/screens/index.json`, seed `technical-fige`, demo `/dev/shell?deliverables=fige`):
`FinTechnique` (the stack), `FinTechniqueApi`, `FinTechniqueOperation`, `FinTechniqueEnv` and `FinMarieTechnique`
(Marie's page), all compared; what the build draws otherwise (the window's sidebar, key order, the operation's key in
its header, the contract's fields) is drifted with its ticket. The dark theme and the phone are audited by
`e2e/a11y/dark.spec.ts`; the circuit, the API contract included, runs in `e2e/journey/deliverables.spec.ts`.

The operations: the engine's `technical.overview`, `technical.groups`, `technical.items`, `technical.item`, `technical.createGroup`, `technical.updateGroup`, `technical.deleteGroup`, `technical.createItem`, `technical.updateItem`, `technical.moveItem`, `technical.deleteItem`, `technical.diff`, `technical.propose`, `technical.proposal`, `technical.summary`, `technical.writeSummary`, `technical.updateSummary` and `technical.clientSummary` (see the
[deliverable format](../../docs/guides/deliverable-format.md)), and the module's `technical.contract`.
