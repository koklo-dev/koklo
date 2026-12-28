# Functional

The `functional` module of Koklo (KO-403, KO-404): what the site will do, as groups of features with their acceptance
criteria, written by hand and read as paginated lists. It is a [preview module](../../docs/guides/preview-modules.md): off unless
`KOKLO_PREVIEW_MODULES` lists `functional`, and then it takes the place of the minimal Functional app of v0.1.0 (the
`features` tile and its `functional.*Entity` operations). It is opened from the Framing folder.

## Operations

Every door (screen, MCP, Koklo agent) serves the same operations. The client side is given nothing.

| Operation                  | Permission         | What it does                                                                          |
| -------------------------- | ------------------ | ------------------------------------------------------------------------------------- |
| `functional.list`          | `functional.read`  | The groups with their counts, the features, the versions, filtered and paged (below). |
| `functional.get`           | `functional.read`  | One feature by its number, with the `version` to give back as `baseVersion`.          |
| `functional.createGroup`   | `functional.write` | A new group, added after the others.                                                  |
| `functional.updateGroup`   | `functional.write` | Changes a group's title or description.                                               |
| `functional.deleteGroup`   | `functional.write` | Deletes a group and its features; refused if one belongs to a signed version.         |
| `functional.createFeature` | `functional.write` | A new feature in a group, with the next number (`F-001`).                             |
| `functional.updateFeature` | `functional.write` | Changes title, summary, description, criteria or the version it is planned for.       |
| `functional.moveFeature`   | `functional.write` | Moves a feature to another group.                                                     |
| `functional.deleteFeature` | `functional.write` | Deletes a feature; refused if it belongs to a signed version. Numbers are not reused. |

`functional.list` filters on the server: `group` (one group's features; an unknown one gives an empty list), `version`
and `page` with `pageSize` (10 by default, 0 for the groups and counts alone). `version` means planned exactly for that
version (the screen's "Planned for"), unlike `resolveVersion` of
[ADR 0003](../../docs/adr/0003-parallel-versions.md), which takes that version or lower; `current` is the lowest
unsigned one (with no unsigned version, everything), `all` or nothing is everything. It answers `total`, the number
that match on every page. A feature's
`state` is `written`, or `frozen` once its version is signed; `to_review` waits for Koklo's proposals (KO-405).

## Screens

| Route               | Screen                                                                                                    |
| ------------------- | --------------------------------------------------------------------------------------------------------- |
| `/`                 | Nothing written yet (`FinCadrageVide`), or the table of the groups (`FinCadrageEssentiel`).               |
| `/group/$group`     | One group: title and description edited in place, its features, ten a page (`FinCadrageGroupe`, `Page2`). |
| `/feature/$feature` | The sheet (`FinCadrageFonctionnalite`): title, summary, criteria, "Planned for", move, delete.            |

`?for=<version|all>&page=<n>` after a route keeps the "Planned for" filter and the page; the window's page is in the
desktop's address (`at`, the app's `pathInUrl`). The title bar holds the trail "Framing › Functional › group › F-016".
The groups and their counts are listed in the window's sidebar. Text is saved as typed; a change made elsewhere in the
meantime is shown beside yours to choose from. A feature of a signed version has no edit control. The search field is
there but does not search yet (KO-406); "Propose with Koklo" (KO-405) and "Not for this version" (KO-407) are shown
disabled until their tickets.

## The spec elements

- `functional.group`: `functional/<group>/_group.md`.
- `functional.feature`: `functional/<group>/F-001-<slug>.md`, its criteria (`C1`, `C2`…) inside. The file keeps its
  name when the title changes and follows the feature to another group. `planned_for` is written only while `framing` is
  previewed; criteria are planned with their feature.

The codecs live in `core/sync` (`functionalGroupCodec`, `functionalFeatureCodec`). The repository's `functional/` folder
is read only while `functional` is previewed.

## Work on it

```bash
pnpm dev                                # set KOKLO_PREVIEW_MODULES=framing,functional
pnpm --filter @koklo/functional test    # its tests
pnpm --filter @koklo/functional messages # after editing a catalog while `pnpm dev` is not running
```

`/dev/shell?open=functional` shows the empty window, and `&spec=written` the demo's groups and features.
