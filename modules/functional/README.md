# Functional

The `functional` module of Koklo (KO-403): what the site will do, as groups of features with their acceptance
criteria, written by hand. It is a [preview module](../../docs/guides/preview-modules.md): off unless
`KOKLO_PREVIEW_MODULES` lists `functional`, and then it takes the place of the minimal Functional app of v0.1.0 (the
`features` tile and its `functional.*Entity` operations). It is opened from the Framing folder.

## Operations

Every door (screen, MCP, Koklo agent) serves the same operations. The client side is given nothing.

| Operation                  | Permission         | What it does                                                                          |
| -------------------------- | ------------------ | ------------------------------------------------------------------------------------- |
| `functional.list`          | `functional.read`  | The groups with their counts, the features, the versions. `version` filters.          |
| `functional.get`           | `functional.read`  | One feature by its number, with the `version` to give back as `baseVersion`.          |
| `functional.createGroup`   | `functional.write` | A new group, added after the others.                                                  |
| `functional.updateGroup`   | `functional.write` | Changes a group's title or description.                                               |
| `functional.deleteGroup`   | `functional.write` | Deletes a group and its features; refused if one belongs to a signed version.         |
| `functional.createFeature` | `functional.write` | A new feature in a group, with the next number (`F-001`).                             |
| `functional.updateFeature` | `functional.write` | Changes title, summary, description, criteria or the version it is planned for.       |
| `functional.moveFeature`   | `functional.write` | Moves a feature to another group.                                                     |
| `functional.deleteFeature` | `functional.write` | Deletes a feature; refused if it belongs to a signed version. Numbers are not reused. |

## Screens

| Route               | Screen                                                                                                      |
| ------------------- | ----------------------------------------------------------------------------------------------------------- |
| `/`                 | Nothing written yet (`FinCadrageVide`), or the table of the groups.                                         |
| `/group/$group`     | One group: title and description edited in place, its features (10 per page), add a feature, delete.        |
| `/feature/$feature` | The sheet (`FinCadrageFonctionnalite`): title, summary, description, criteria, "Planned for", move, delete. |

The groups and their counts are listed in the window's sidebar. Text is saved as typed; a change made elsewhere in the
meantime is shown beside yours to choose from. "Propose with Koklo" (KO-405) and "Not for this version" (KO-407) are
shown disabled until their tickets.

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

`/dev/shell?open=functional` shows the empty window, and `&spec=written` the demo's groups.
