# 0003 — Parallel versions: a version is a basket, not a stage

- **Status**: accepted on 2026-12-13 (Jo's decision)
- **Amends**: [0002](0002-project-versions.md). Still valid: the semver number read by the client, starting at v0.1.0,
  the two tags `spec-vX.Y.Z` and `vX.Y.Z`, fixing a signed version in a later version, release-please on the code side.
  Replaced: "only one version in framing", "the current spec is the next version" and "change requests are the diff
  with the last snapshot".
- **Builds on**: [0001](0001-database-first.md) (the database is the source of truth, GitHub is a synced copy)

## Context
ADR 0002 made versions a sequence of stages: finish and sign v0.1.0, then open v0.2.0. That is not how a team works.
From the very first version, people park ideas for V2 or V3, and may start framing V2 before V1 is frozen. Framing has
been free since 2026-12-12 (deliverables in any order); versions must be too.

## Decision

### Several versions open at the same time
- A version is created whenever needed. Each one has its own state: **Ideas → Framing → With the client
  (→ Changes requested) → Validated → In construction → In acceptance → Delivered**. Example: v0.1.0 in construction,
  v0.2.0 in framing, v0.3.0 at the ideas stage. No limit on the number of open versions, or of versions in framing.
- **"Later" is not a version**: it is the backlog of elements that have no version yet.
- The number of an unsigned version can change (Koklo suggests the number from the diff at submission, as in 0002);
  it stays unique within the project and becomes final when signed.
- An unsigned version can be deleted. The confirmation asks where its elements go: another version or "Later".
- **Order only matters at two moments.** A version can only be signed once every lower-numbered version is signed or
  deleted, because the content of v0.2.0 includes that of v0.1.0. Deliveries also follow number order, because
  release-please is linear. Framing, review, element validation and construction can overlap.

### The "Planned for" field
- Each element carries `planned_for`: feature, acceptance criterion, rule, role, table, component, decision,
  operation, threat, screen, test scenario, ticket. Value: an unsigned version, or "Later" (empty).
- A child element (a feature's criterion, a criterion's scenario) **inherits** from its parent, and cannot be planned
  for a version earlier than its parent's.
- It can be changed freely as long as neither the version left nor the target version is signed. An element that
  entered a signed version never leaves it; changing it creates an **evolution** for a later version.
- A new element takes the version chosen in the top selector, otherwise the lowest unsigned version. A Koklo proposal
  also carries a `planned_for`, editable before applying.
- Retiring an element from a given version on: `retired_in: vX.Y.Z`. Lower versions keep it.
- **The content of a version V** = the elements planned for V or for a lower version, not retired in V, each in its
  state at V (evolutions applied). It is a pure function, `resolveVersion`, used everywhere: screens, diff,
  signature, tickets, acceptance, `koklo verify`.

### Planned evolutions
- To change an element in a higher version without touching the lower one, you write an **evolution**: the full
  content of the element as it will be in the target version. Example: F-001 Sign up by email in v0.1.0, and its
  evolution "with Google" in v0.2.0.
- The same mechanism applies after a signature: fixing F-001, signed in v0.1.0, means writing its evolution in the
  next version.
- An element can have one evolution per version. If the lower version changes afterwards, Koklo merges field by field
  into higher evolutions (same rule as sync, ADR 0001) and reports a conflict when the same field changed on both
  sides.

### In the database (Drizzle)
- **`spec_entities` stays the working copy**: one row per element, whose content is its state in the lowest unsigned
  version that contains it (the element's **base**). If all its versions are signed, it is its state in the last one.
  Added columns: `planned_version_id` (`null` = Later) and `retired_in_version_id`.
- **`spec_evolutions`** (new): `entity_id`, `version_id`, `data`, `version` (optimistic lock),
  `base_entity_version` (version of the base when the evolution was written, to know it needs review),
  `deleted_at`, `updated_at`, `updated_by`. Unique `(entity_id, version_id)`.
- **`spec_changes`** gains `target_version_id` (`null` = working copy): the log, the batched commit and real time know
  which version a change touches. Changing `planned_for` is a logged change like any other.
- **`project_versions`** (0002): the "only one version in framing" constraint and the `previous_version_id` field are
  removed (the previous version is derived from the number). Added: `title` and `goal` (a one-sentence goal), the
  `ideas` state, and uniqueness on `(project_id, major, minor, patch)`.
- **`version_entities`** (snapshot at signature) stays: the resolved content of the version, copied when signed, with
  the fingerprint the signature is bound to. **`version_deliverables`** stays: a deliverable is frozen "for vX"
  independently in each version, and can be dismissed there ("Not for this version"). **`version_reviews`** is
  unchanged.
- **Element validations**: bound to the element, the version and the fingerprint of its resolved content in that
  version. An element validated in v0.1.0 and unchanged in v0.2.0 stays validated.
- **`tickets.version_id`**: the version the ticket builds. It follows the ticket's element and can change as long as
  the ticket has not started and its version is not delivered.
- **When V is signed**: snapshot, fingerprint, `version-tag` job (0002), then evolutions fold in: for each element
  whose base was V, the evolution of the next version (if any) becomes the content of `spec_entities`, in one logged
  transaction.

### In Git
- **No branch per version** (0002 confirmed): a single tracked branch, the database is the source of truth.
- The main tree reflects `spec_entities`. Each file carries `planned_for` and, when relevant, `retired_in`. A
  criterion planned for another version than its feature carries the line `_Planned for: v0.2.0_` under its title.
- `versions.yaml` (spec root) lists all versions: number, title, goal, state, dates, tag.
- `versions/vX.Y.Z/evolutions/<element path>` holds evolutions, in the same format as the main file (example:
  `versions/v0.2.0/evolutions/features/F-001-sign-up.md`).
- `versions/vX.Y.Z/content.yaml`, written at signature, lists the version's elements (kind, id, fingerprint), the
  global fingerprint, the signer and the date. The commit tagged `spec-vX.Y.Z` also contains elements planned for
  later: `content.yaml` says which ones belong to the version. The next commit folds the next version's evolutions
  into the main tree.
- The manifest moves to `spec_version: 3`. A file without `planned_for` (formats 1 and 2) is read as planned for the
  first version. An unknown version in `planned_for` is a validation error; a push that moves an element into or out
  of a signed version is rejected as a conflict.

### Diff, review and change requests
- **The changes of V** = the diff between the resolved content of V and that of the version before it, signed
  (snapshot) or not (computed on the fly). "Compare" works between any two versions.
- Review is done per version: "You are reviewing v0.2.0 · 4 changes".
- Moving an element out of a version submitted to the client changes its fingerprint and cancels the submission,
  like any change.
- A change request from the client sets the targeted elements back to "To review" in the submitted version. Koklo can
  suggest moving them to a later version.

### Code side
- The flow of 0002 does not change: `release-as`, GitHub milestone `vX.Y.Z`, `koklo/version` check, webhooks.
- Several milestones can be open. Construction of v0.3.0 can start before v0.2.0 is delivered, but `release-as` only
  moves to 0.3.0 after that delivery. A PR from the v0.3.0 milestone merged earlier would ship in the v0.2.0 release:
  Koklo flags it and suggests keeping it behind a feature flag.

### Client side
- Marie sees no numbers: an element is "In this version" (the one submitted to her) or "Planned for later". She signs
  one version at a time, in order.

### Rights and access
- Create, renumber or delete a version: owner or admin. Change `planned_for` or write an evolution: roles that write
  the spec. Sign: the client only. Set a tag: Koklo only.
- MCP parity: a local agent connected over MCP has the same procedures as the server agent, within its user's roles
  (see [0005](0005-one-operation-three-doors.md)).

### API (oRPC, and MCP tools with the same names)
| Procedure | Effect |
|---|---|
| `versions.create({ number?, title, goal? })` | Opens a version in the Ideas state (number suggested if missing) |
| `versions.update({ id, number?, title?, goal?, status? })` | Renames, renumbers or moves to framing, while unsigned |
| `versions.delete({ id, moveTo })` | Deletes an unsigned version; its elements go to `moveTo` (a version or Later) |
| `versions.list`, `versions.get`, `versions.checks` | Read (the client without the checks) |
| `versions.diff({ from, to })` | Diff between any two versions |
| `spec.plan({ entityIds, versionId \| null })` | Moves elements (rules of `canPlan`) |
| `spec.write({ ..., versionId })` | Writes in the base or in the evolution for `versionId` |
| `spec.get({ at })` | Reads the resolved content of a version |
| `submit`, `withdraw`, `approve`, `requestChanges`, `startBuild` | Unchanged (0002), with the order rule for `submit` and `approve` |

`versions.prepareNext` from 0002 disappears, replaced by `versions.create`.

### Pure logic
`resolveVersion(entities, evolutions, versions, v)`, `diffResolved(a, b)`, `canPlan(item, from, to, versions)`,
`isSignable(v, versions)` (all lower versions signed or deleted), `evolutionsToReview(entity)`,
`proposeNextNumber` (0002). They live in the `versions` module (`modules/versions/src/domain`, ADR 0004).

## Consequences
- Framing no longer imposes an order between versions: v0.2.0 and v0.3.0 can be prepared while v0.1.0 moves forward.
- A single notion to understand on screen, "Planned for", present on every element, with a Version column and filter
  in tables, a version selector in the top badge and a widget of open versions.
- Cost: one more table (`spec_evolutions`), a fold at signature, and `resolveVersion` to test thoroughly (it is the
  heart of the model).
- Spec file keys are in English (`planned_for`, `retired_in`, `content.yaml`), like every identifier in the repository.
- Nothing is implemented at this stage; tasks are listed in the [roadmap](../roadmap/README.md).
