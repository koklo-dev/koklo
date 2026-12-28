# Framing

The `framing` module of Koklo (KO-402): the folder of a version's deliverables on the project desktop. It is a preview
module, off unless the instance lists it in `KOKLO_PREVIEW_MODULES` (see
[preview modules](../../docs/guides/preview-modules.md)).

## Operations

| Operation          | Permission     | What it gives                                                             |
| ------------------ | -------------- | ------------------------------------------------------------------------- |
| `framing.overview` | `framing.read` | The deliverables of a version (current by default), their states, counts. |

`framing.read` is held by the agency's roles, not by the client side. `framing.manage` (Owner, Admin, Developer) is for
freezing and setting aside a deliverable (KO-407). The operation reads core tables (`project_versions`,
`version_deliverables`, `spec_entities`), which a module does not reach: `overviewSpec` is declared here and the API
implements it (`apps/api/src/operations/framing.ts`).

## Screens

- `FinCadrageDossier`, `FinCadrageDossierFin`: the folder (`src/ui/app/folder-screen.tsx`), drawn in the shell's
  `FolderView`.
- `FinBureauCadrage`, `FinCadrageBureau`: the tile's line ("3 figés sur 6"), written by the web app from
  `framing.tile.*`.
- The deliverables not built yet open a window that says what they will hold (`deliverable-screen.tsx`).
