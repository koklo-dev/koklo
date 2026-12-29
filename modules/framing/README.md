# Framing

The `framing` module of Koklo (KO-402): the folder of a version's deliverables on the project desktop. It is a preview
module, off unless the instance lists it in `KOKLO_PREVIEW_MODULES` (see
[preview modules](../../docs/guides/preview-modules.md)).

## Operations

| Operation          | Permission       | What it gives or does                                                                                                                         |
| ------------------ | ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `framing.overview` | `framing.read`   | The deliverables of a version (current by default), their states and counts, who froze or set aside, the features still to frame (`toFrame`). |
| `framing.freeze`   | `framing.manage` | Freezes a deliverable for a version: only the Functional spec has content to freeze for now.                                                  |
| `framing.reopen`   | `framing.manage` | Opens a frozen deliverable again.                                                                                                             |
| `framing.dismiss`  | `framing.manage` | Sets a deliverable aside for a version, with a short reason ("Not for this version"), on any of them.                                         |
| `framing.restore`  | `framing.manage` | Brings a deliverable set aside back.                                                                                                          |

`framing.read` is held by the agency's roles, not by the client side; `framing.manage` by Owner, Admin and Developer.
The operations read and write core tables (`project_versions`, `version_deliverables`, `spec_entities`), which a module
does not reach: their specs are declared here and the API implements them (`apps/api/src/operations/framing.ts`).

Every change is refused once the client signed the version, and is written in the activity log. Freezing the Functional
spec is refused while a feature of the version is to review (saying how many), while the version holds no feature, and
while Koklo writes. Setting the Functional spec aside is refused while the version holds features, and no feature can
then be planned for it. What a version holds is what the Functional window lists for it (`functional.list` with the
version): the features planned for it and the features of a lower version whose change is planned for it, so a
version that only changes features of the one before it freezes and is submitted (KO-609). A change of state is told to the agency's open
screens (`framing.changed` on `/events`). A frozen Functional spec refuses its writes on every door (see the
[Functional module](../functional/README.md)); what is planned for another version stays open.

## Screens

- `FinCadrageDossier`, `FinCadrageDossierFin`: the folder (`src/ui/app/folder-screen.tsx`), drawn in the shell's
  `FolderView`.
- `FinBureauCadrage`, `FinCadrageBureau`: the tile's line ("3 figés sur 6"), written by the web app from
  `framing.tile.*`.
- The deliverables not built yet open a window that says what they will hold and offers "Not for this version"
  (`deliverable-screen.tsx`); set aside, it says by whom and why (`FinCadrageEcarte`).
- `FinCadrageBureau`: "To decide" (`src/ui/widget/decide-widget.tsx`, a widget of the project desktop) offers to submit
  the version once the Functional spec is frozen. It speaks of the version the desktop follows (KO-603, `host.version`):
  before that, "Cadrer les 2 éléments de v0.2.0" lists the features planned for it still to frame (`framing.overview`'s
  `toFrame`, board `FinParBureauV2`) and opens the Functional spec on them. The board's progress strip comes with
  KO-1207; the project card is the Versions module's (KO-603).

Each `FinCadrage*` board is compared by `pnpm e2e:screens` in its demo state (regions and declared drifts in
`docs/screens/index.json`); `e2e/journey/framing.spec.ts` runs the framing journey against the real API.
