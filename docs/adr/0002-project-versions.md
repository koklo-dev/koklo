# 0002 — Projects move forward in versions, marked by two tags with the same number

- **Status**: accepted on 2026-12-11 (Jo's decision), amended on 2026-12-13 by
  [0003](0003-parallel-versions.md) (parallel versions: several open versions, "Planned for" field)
- **Builds on**: [0001](0001-database-first.md) (the database is the source of truth, GitHub is a synced copy)

## Context
Koklo only knew one milestone, Baseline 0 (tag `baseline-0` set when the client signed), and nothing after it. A real
project goes through several versions: a first signed scope, then a V2, a V3, each with its spec and the code that
delivers it. Koklo's own code is already versioned by release-please (tag `vX.Y.Z`, which triggers production through
the infra repository); the projects Koklo manages had no equivalent.

## Decision

### A version
A version is a project object: a semver number, a spec scope signed by the client, the tickets that build it, an
acceptance phase and a delivery. It lives in the database; Git keeps a trace of it through tags.

- **Number**, read from the client's point of view: major = a breaking change for users or the first real launch
  (v1.0.0); minor = a new signed scope; patch = code fixed without a spec change. Koklo suggests the number from the
  diff; the team can change it before submitting.
- **The first validated version is v0.1.0.** Baseline 0 is no longer a special case: it is the validation of v0.1.0.
- **Lifecycle**: Framing → With the client (→ Changes requested → Framing) → Validated → In construction →
  In acceptance → Delivered. *Replaced by 0003*: several versions can be open and in framing at the same time, with an
  Ideas state first; only signing and delivery follow version-number order.

### The spec of a version
- ~~The current spec is the next version.~~ *Replaced by 0003*: each element carries `planned_for`;
  `spec_entities` is the working copy and `spec_evolutions` keeps changes planned for a later version.
- **A validated version never changes.** When signed, its elements are copied in the database (snapshot) and stay
  readable, read-only. A mistake found afterwards is fixed in the next version.
- **Element-level validations carry over**: an element validated and unchanged stays validated in the next version;
  only changed elements go back to review. "Freeze" a deliverable becomes "Freeze for vX.Y.Z".
- **Change requests are a diff**, with no spec branch (replaces sections 6.1 and 6.2 of design v0.6 on this point).
  *Clarified by 0003*: a version's diff is computed against the version before it, signed or not.

### Two tags with the same number
| Tag | Set by | On | When |
|---|---|---|---|
| `spec-vX.Y.Z` | Koklo (worker), never a human nor the agent | the spec commit that contains the signed snapshot | when the client signs |
| `vX.Y.Z` | release-please, when the release PR is merged | the delivered commit, in each code repository of the project | acceptance passed |

The `spec-` prefix avoids collisions when the spec and the code share a repository (`projects.spec_path`).

- **Spec side**: the signature is bound to a fingerprint of the snapshot's content, not to a SHA, since the commit
  comes later. A worker job waits until sync has committed up to the last included change, sets an annotated tag and
  publishes a GitHub release (client summary). If GitHub is down, the version is "validated, tag pending", like a
  pending commit today. The spec repository holds `versions.yaml` and a spec `CHANGELOG.md`, written by a codec. A
  `spec-v*` tag set by hand is reported, not imported.
- **Code side**: when construction starts, Koklo sets the expected number (`release-as` in
  `release-please-config.json` of each code repository), creates a GitHub milestone `vX.Y.Z` for tickets and PRs, and
  publishes a `koklo/version` check on the release PR, green when tickets are done and acceptance has passed. The
  `release` and `deployment_status` webhooks move the version to Delivered, then to production. A patch (vX.Y.1)
  follows release-please with no signature and no spec tag.
- Repositories deployed by `josias-koffi/infra` keep the current flow (`develop` → staging, tag `vX.Y.Z` →
  production).

### Rights
Submit, prepare the next version, start construction: owner or admin. Sign or request changes: the client only. Set
a tag: Koklo only. The agent neither signs nor delivers. Every step is written to the audit log and notified.

## Consequences
- New tables: `project_versions`, `version_entities` (snapshot), `version_deliverables` (state of deliverables per
  version), `version_reviews` (immutable log of submissions, signatures, requests); `tickets.version_id` when tickets
  arrive. *Completed by 0003*: `spec_evolutions`, `spec_entities.planned_version_id` and `retired_in_version_id`,
  `spec_changes.target_version_id`.
- `SpecGit` gains `createTag` and `createRelease` (GitHub and `GIT_MODE=local`); new `version-tag` queue.
- API `versions.*` (list, get, diff, checks, prepareNext (replaced by `create` in 0003), submit, withdraw, approve,
  requestChanges, startBuild) and an `at` parameter on spec reads.
- Screens: the "Baseline 0" app becomes the "Versions" app (lot 11 = the v0.1.0 page), a version badge and "Compare"
  in deliverable apps, Review limited to changes, tickets and acceptance attached to a version.
- The legacy `baseline-0` tag is no longer set; a project migrated from the legacy Koklo with that tag gets
  `spec-v0.1.0` on the same commit.
- Nothing is implemented at this stage: code framing (structure, sprints, tasks linked to screens) is done separately.
