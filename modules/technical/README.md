# Technical

The `technical` module of Koklo (sprint 13, KO-1308): how the site is built, what it must hold and where it runs,
decided before the first ticket and readable by the team and by the coding agent. A thin module on the Kit's
deliverable engine (KO-1302, KO-1303): it brings its sections, its item kinds and its words; the engine gives the
operations, the window and the Framing, Review and Versions participations. See
[Create a module](../../docs/guides/create-a-module.md).

A preview module: off unless `KOKLO_PREVIEW_MODULES` lists it, with `framing` ([preview modules](../../docs/guides/preview-modules.md)).
It opens from the Framing folder's Technical tile and has no tile of its own.

## What is in it

| Path                      | What                                                                                                        |
| ------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `koklo.module.ts`         | The manifest: the engine's operations and participations, the window, the client's page.                    |
| `src/deliverable.ts`      | `defineDeliverable`: Stack by role, Exigences by category, Environnements (flat), the client's summary.     |
| `src/agent/`              | What Koklo is told to propose the technique and to write the client's summary.                              |
| `src/proposal.ts`         | What Koklo reads (the Functional spec, the data model, the organization's defaults) and how it writes.      |
| `src/domain/technical.ts` | What a person writes of a choice, a requirement and an environment; secret names; requirement numbers.      |
| `src/demo/salon.ts`       | The salon's 8 choices, 6 requirements and 3 environments of boards FinTechnique\*, and Marie's summary.     |
| `src/seed.ts`             | `technical-salon` (being framed, the SMS still to settle) and `technical-fige` (frozen for v0.1.0, boards). |
| `src/ui/app/`             | The window (the engine's) with the module's view.                                                           |
| `src/ui/client/`          | "La technique" in the client's "Votre projet" (the shell's client pages) and its sidebar entry.             |
| `src/messages/`           | The texts: `fr.json` (reference) and `en.json`, keys `technical.area.meaning`.                              |

## The files

The spec repository holds `tech/groups.yaml` (the stack's families, section `stack`, and the requirements'
categories, section `requirements`), `tech/stack/<id>.yaml` (a choice: role, status `chosen` or `open`, choice,
options, why), `nfr/NFR-nnn.yaml` (a requirement: title, measurable target, statement, verification),
`tech/environments/<id>.yaml` (an environment: title, address, deployment, data set, secret names, notes) and
`tech/summary.yaml` (the client's plain-language summary). Their formats are `core/spec-format`'s (format 6). The API
(`api/endpoints/<zone>.<verb>.yaml`) comes with KO-1309.

## Rules

- A choice still open shows `À trancher` and may list the options weighed; a settled one names its choice.
- A requirement's number is `NFR-nnn`, the next free one when none is given.
- An environment names its secrets (`STRIPE_SECRET_KEY`) and never gives them: a secret that is not a variable's name
  is refused by its position (`technical.error.secretName`, the value is never repeated), and the host refuses a secret
  value anywhere in the spec (`kit.error.secretValue`, `core/spec-format`'s detector).
- Marie validates nothing here: her signature of the version covers it. She reads the summary once a version holding
  the technique frozen is handed to her.
