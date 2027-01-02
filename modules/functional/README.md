# Functional

The `functional` module of Koklo (KO-403 to KO-406): what the site will do, as groups of features with their acceptance
criteria, written by hand or proposed by Koklo, and read as paginated lists. It is a [preview module](../../docs/guides/preview-modules.md): off unless
`KOKLO_PREVIEW_MODULES` lists `functional`, and then it takes the place of the minimal Functional app of v0.1.0 (the
`features` tile and its `functional.*Entity` operations). It is opened from the Framing folder.

## Operations

Every door (screen, MCP, Koklo agent) serves the same operations, except `functional.propose`, which starts a model run
and so is not given to the Koklo agent (like the other proposals, KO-208). The client side is given only the
operations of her validation (KO-507, KO-508, KO-608, below).

| Operation                       | Permission            | What it does                                                                          |
| ------------------------------- | --------------------- | ------------------------------------------------------------------------------------- |
| `functional.list`               | `functional.read`     | The groups with their counts, the features, the versions, filtered and paged (below). |
| `functional.get`                | `functional.read`     | One feature by its number, with the `version` to give back as `baseVersion`; `at`     |
|                                 |                       | reads it as a later version holds it, with its planned changes (KO-604, below).       |
| `functional.search`             | `functional.read`     | Features by words, ten a page; also the module's search ⌘K (below).                   |
| `functional.createGroup`        | `functional.write`    | A new group, added after the others.                                                  |
| `functional.updateGroup`        | `functional.write`    | Changes a group's title or description.                                               |
| `functional.deleteGroup`        | `functional.write`    | Deletes a group and its features; refused if one belongs to a signed version.         |
| `functional.createFeature`      | `functional.write`    | A new feature in a group, with the next number (`F-001`).                             |
| `functional.updateFeature`      | `functional.write`    | Changes the feature or its planned version; a proposal it changes counts as modified. |
|                                 |                       | With `forVersion`, writes its planned change for that later version (KO-604).         |
| `functional.removeEvolution`    | `functional.write`    | Removes a feature's planned change for a later version; irreversible (KO-604).        |
| `functional.moveFeature`        | `functional.write`    | Moves a feature to another group.                                                     |
| `functional.deleteFeature`      | `functional.write`    | Deletes a feature; refused if it belongs to a signed version. Numbers are not reused. |
| `functional.propose`            | `functional.write`    | Asks Koklo to write the spec from the published idea, in the background (below).      |
| `functional.stopProposal`       | `functional.write`    | Stops a run; the groups written stay. Gives up a failed run.                          |
| `functional.acceptProposed`     | `functional.write`    | Accepts a proposal, optionally with changes (modified) and a `plannedFor` (KO-503).   |
| `functional.dismissProposed`    | `functional.write`    | Removes a feature Koklo proposed.                                                     |
| `functional.reviewSummary`      | `functional.read`     | What the Review counts for a version: to review, reviewed, total (KO-501).            |
| `functional.reviewGroups`       | `functional.read`     | The Review's groups of proposals, and one group's proposals or a search (KO-502).     |
| `functional.acceptGroup`        | `functional.write`    | Accepts every proposal still to review in a group, in one change (KO-502).            |
| `functional.reviewProposal`     | `functional.read`     | One proposal for the Review: whole, with Koklo's reason and its group's (KO-503).     |
| `functional.clientSpec`         | `functional.read`     | What the client reads of her version: groups, features, criteria and states (KO-507). |
| `functional.signedSpec`         | `functional.read`     | A signed version's groups and features as signed, for her `Avancement` (KO-912).      |
| `functional.validateGroup`      | `functional.validate` | The client validates a group of the version handed to her (KO-507).                   |
| `functional.validationProgress` | `functional.read`     | How many groups of a version the client validated, for `versions.get` (KO-507).       |
| `functional.requestChange`      | `functional.comment`  | The client asks for a change on a group or a feature; signed: for later (KO-912).     |
| `functional.answerChange`       | `functional.write`    | The team answers one change request, once; it tells her (KO-508).                     |
| `functional.changes`            | `functional.read`     | The change requests of a version and their answers, for `versions.get` (KO-508).      |
| `functional.diff`               | `functional.read`     | The features that change from one version to another, for `versions.diff` (KO-607).   |
| `functional.requested`          | `functional.read`     | The features planned for a version on the client's request, for Versions (KO-607).    |
| `functional.clientChanges`      | `functional.read`     | What changes in her version after a signed one, in her words, and her state (KO-608). |
| `functional.validateChange`     | `functional.validate` | The client validates one change of that version, bound to its content (KO-608).       |

`functional.list` filters on the server: `group` (one group's features; an unknown one gives an empty list), `version`
and `page` with `pageSize` (10 by default, 0 for the groups and counts alone). `version` means planned exactly for that
version (the screen's "Planned for"; since KO-604, also the lower features changed in it), unlike `resolveVersion` of
[ADR 0003](../../docs/adr/0003-parallel-versions.md), which takes that version or lower; `current` is the lowest
unsigned one (with no unsigned version, everything), `all` or nothing is everything. It answers `total`, the number
that match on every page. A feature's
`state` is `to_review` (proposed by Koklo, neither kept nor set aside), `written`, or `frozen` once its version is
signed; a group's is also `empty`, or `reviewed` when it holds Koklo's proposals and all of them were reviewed. `functional.list` also gives `toReview` and `proposal`, the latest run with its progress.

## Planned changes (KO-604)

A feature lives in the version it is planned for; to change it in a later version without touching that one, the team
writes its **planned change** (an evolution, [ADR 0003](../../docs/adr/0003-parallel-versions.md)): the whole feature as
that version holds it, one per later version. `functional.updateFeature` with `forVersion: "0.2.0"` writes it (its
`baseVersion` is then the planned change's version, 0 for the first write); a feature of a signed version only changes
this way (`functional.error.signed` stays for a direct write). The version must be above the feature's, not signed and
not "Later" (`functional.error.evolutionBelow`). Once a feature has a planned change, it cannot be replanned at or above
that version (`functional.error.evolutionPlan`); deleting the feature removes its planned changes.
`functional.removeEvolution` takes one back (irreversible: the feature then reads as its lower version in that one).

`functional.get` with `at: "0.2.0"` gives the feature as v0.2.0 holds it (the planned change of the highest version
not above it, else the feature itself), `changes` (each planned change: version, what it changes first: title, summary,
a criterion or the description, and its revision) and `plannable` (the later unsigned versions a change can go to). `functional.list` with a `version`
gives each feature as that version holds it (`evolvedIn` names the version whose change applies) and also lists the
features of lower versions changed in it; groups that hold only other versions' features are left out.

Sync writes a planned change to `versions/vX.Y.Z/evolutions/<path of the feature>` in the main file's format and reads
it back from a push: a pushed file creates, changes or (removed) deletes the planned change; one for a signed version,
or one that conflicts with Koklo's, is not taken and Koklo's value is written back at the next commit. Renumbering a
version moves its files; deleting a version moves its planned changes to the version that takes its features where that
stays above the feature, and sets the others aside. `versions.get` counts them in the version's elements as "Modifiée".

### After a signature (KO-605)

Once the client signs a version (`versions.approve`), its features read from the version's snapshot
(`ctx.spec.snapshot`), and the version's planned changes in the next version are folded into the working copy: the
feature then holds the next version's content while still planned for the signed one. Every read (`functional.list`,
`functional.get`, `functional.clientSpec`, the groups' validation, `functional.updateFeature` with `forVersion`) goes
through `storedHistory`: the feature of a signed version is its snapshot, a later signed snapshot and the working copy
at the first unsigned version above it read as planned changes of revision 0 when no planned change is stored there.
The next change for that version is then written as a planned change starting from the working copy.

## Search (KO-406)

`functional.search` looks for `query` in the numbers, titles, summaries and criteria of every version, case and accents
aside. It answers `features` (ten a `page`, with `total` and `groupCount`) for the window's results page, and `items`,
the first `limit` of them with their group, for the desktop's search ⌘K: it is the module's
[search operation](../../core/kit/src/search.ts), extended with its own fields. The client side is given nothing.

## Koklo's proposal (KO-405)

`functional.propose` (implemented in `apps/api`, which holds the job queue and the organization's AI keys) checks the
published idea, the key, the monthly budget and that no other run is on, records a run (`functional_runs`) and queues it.
Modes: `essential`, `questions`, `complete`, `further` (what an earlier run left aside) and `resume` (answers to the
questions, or a retry after a failure). Launches are limited per project and per hour
(`KOKLO_RATE_LIMIT_FUNCTIONAL_RUNS_PER_HOUR`, 10) and runs at once per organization (`KOKLO_FUNCTIONAL_RUNS_ACTIVE`, 3).

A run with no progress for ten minutes, or one that could not be queued, is shown as failed and can be tried again. One
job per run is queued or active (pg-boss `exclusive`), and the worker checks again that the asker may still write.

The worker (`apps/worker`, `src/run/engine.ts` here) asks for the list of groups, then writes each group's features and
criteria as soon as ready, with `proposed_by: koklo` and `to_review: true`. A stop or a provider failure keeps what is
written. The idea, the guidance and the answers reach the model as untrusted data only (ADR 0011). The person who asked
gets a notification and Koklo's message in their panel. With `KOKLO_LLM=fake`, `pnpm dev` answers with recorded texts
(`core/llm/src/testing/functional-answers.ts`).

The sizes in the dialog ("≈ 30 features in 6 groups") are estimated from the length of the idea, with no model call.

## Screens

| Route               | Screen                                                                                                    |
| ------------------- | --------------------------------------------------------------------------------------------------------- |
| `/`                 | Nothing written yet (`FinCadrageVide`), or the table of the groups (`FinCadrageEssentiel`).               |
| `/group/$group`     | One group: title and description edited in place, its features, ten a page (`FinCadrageGroupe`, `Page2`). |
| `/feature/$feature` | The sheet (`FinCadrageFonctionnalite`): title, summary, criteria, "Planned for", move, delete.            |
| `…?at=<version>`    | The sheet as a later version holds it, where edits write its planned change (`FinParFicheModif`).         |

`?for=<version|all>&page=<n>` after a route keeps the "Planned for" filter and the page; the window's page is in the
desktop's address (`at`, the app's `pathInUrl`). The title bar holds the trail "Framing › Functional › group › F-016".
The groups and their counts are listed in the window's sidebar. Text is saved as typed; a change made elsewhere in the
meantime is shown beside yours to choose from. A feature of a signed or frozen version has no edit control.

Typing in the field of the header (`/` focuses it) shows the results (`FinCadrageRecherche`, `RechercheVide`) over the
route shown: `?q=<words>&qp=<page>`, so clearing the field goes back where the person was, after a reload too.

"Propose with Koklo" opens `FinCadrageProposer`; while Koklo writes, `/` shows the groups as they come
(`FinCadrageEcriture`), with "Stop". Proposed features are counted above the table.

They are reviewed in the Review app (KO-504): where the desktop holds it (the `review` module on, and `review.read`),
the banner above the table offers "Open the Review" on its Functional page, and a proposal's sheet links to its page in
the Review instead of "Keep" and "Set aside". Where it does not, the sheet keeps or sets aside the proposal itself, as in
sprint 4. A group whose proposals are all reviewed says "Reviewed" (`state: reviewed` in `functional.list`); once
nothing is left to review, the green banner offers to freeze for the version (`FinRelecturePret`). Freezing while
proposals wait is refused with how many (`framing.error.toReview`), and the Framing folder suggests the Review under
the Functional spec meanwhile (`toReview` in `framing.overview`).

With versions (KO-604), the sheet of a feature of a signed version shows the lock in "Planned for", the rows "Planned
change" (with "See v0.2.0") and "History", and "Plan a change" (a menu when several later versions are open)
(`FinParFicheModif`); a feature planned for a later version keeps its select (`FinParFicheV2`). The "Planned for"
filter lists every version, signed ones included; "All" shows each feature as its own version
(`FinParFonctionnelToutes`), a version its content with planned changes applied (`FinParFonctionnelV2`), and the
group's Version column says "v0.3.0 · new" or "v0.1.0 · changed in v0.2.0" (`FinParGroupe`). A state "written" reads
"To frame". Each `FinPar*` board of KO-604 has a demo state (`?spec=versions`) and is compared.

The window with Koklo's panel open in dark mode is `FinCadrageSombre`. Each `FinCadrage*` board has a demo state and is
compared by `pnpm e2e:screens` (regions and declared drifts in `docs/screens/index.json`); the whole journey runs against
the real API in `e2e/journey/framing.spec.ts`.

## In the Review (KO-501, KO-502)

The module takes part in the Review app (`review` in its manifest): `functional.reviewSummary` counts, for a version,
the features Koklo proposed (`proposed_by: koklo`) still to review and reviewed; `functional.reviewGroups` gives the
groups holding a proposal with their own counts, the proposals of one group or those a search finds (proposals only,
ten a page), and how many were accepted as they were or modified; `functional.acceptGroup` accepts a group's proposals
still to review under the spec's lock, refused for a signed or frozen version like any change, and logged once.

A reviewed proposal keeps `proposed_by: koklo`, loses `to_review` and records how it was reviewed, `reviewed: accepted`
or `reviewed: modified`, in its file like its other fields. A proposal kept before this field existed has none and
counts as accepted. A proposal set aside is removed, as before.

Each proposal opens on its own page in the Review (KO-503): `functional.reviewProposal` gives it whole, with its group's
proposals and the versions it may enter; `functional.acceptProposed` (which replaces sprint 4's `keepProposed`) accepts
it, in the version chosen (`plannedFor`, null for later), as it is or with the person's changes, then `reviewed:
modified`; `functional.dismissProposed` removes it. `functional.updateFeature` on one of Koklo's proposals, to review or
reviewed, whose title, summary, description or criteria change also records `reviewed: modified` (moving it to another
version does not). Koklo writes why it proposes each feature, one or two sentences quoting the idea when it can: the
features call asks for `reason` (capped at 600 characters, cut at a word), stored as `proposedWhy` on the feature and
`proposed_why` in its file. Proposals written before have none, and the Review shows no "Pourquoi" block for them.

## The client's validation (KO-507)

Once a version is handed to the client (submitted, state past framing), the Functional spec joins her "Votre projet"
window as the sidebar group "Ce que fera votre site" (`clientGroup` in the manifest). She reads the first version
`with_client`, else the latest one handed to her; she sees only the groups that hold a feature planned for it.

- `functional.clientSpec` gives an allow-list per feature: title, summary and the criteria's texts. No feature or
  criterion id, no `proposedBy`, `proposedWhy`, `reviewed` or `source`; features are addressed by their position in the
  group (`/functional/<group>/<n>`), so no `F-` id shows, even in the address.
- `functional.validateGroup` needs `functional.validate`, a `clientOnly` verb, and refuses anyone holding
  `functional.write` too. It is refused unless the version is `with_client` (`functional.error.notWithClient`), a
  group already validated answers a conflict (`functional.error.alreadyValidated`). It records the version, group and
  person in `functional_validations`, writes `functional.log.groupValidated` and notifies the team holding
  `functional.write`. A group counts as validated once anyone validated it for that version. Erasing a person keeps the
  validation without its author.
- `functional.validationProgress` is the module's `validation` contract: `versions.get` fills its `progress` slot with
  it ("Ce que fera le site · 4 groupes sur 6 validés").
- The desktop card "Valider la version 0.1.0" comes from the group's `attention`; a Viewer is not asked.
- Validations are not reset when a version is submitted again.

## Signing (KO-605)

- `functional.clientSpec` gives `canSign` (the person holds `versions.validate`, the version is `with_client` and every
  group is validated), `signature` (when and who, once signed) and `next` (the next version's number and the titles of
  the features it adds or changes, for the dialog's "Pour la version suivante"; given only once she may sign, null when nothing is planned).
- Once every group is validated, "Ce que fera votre site" shows the green banner of `FinMarieToutValide` ("Tout est
  validé", "Signer la version") and the desktop card "Signer la version 0.1.0" (`attention`). The button opens the
  dialog of `FinMarieSigner`: the project and agency, the summary rows, the box "J’ai lu ce que fera mon site. Je valide
  la version 0.1.0.", the note and "Pas encore" / "Signer la version", disabled until the box is ticked. Signing calls
  `versions.approve`; an error says so in the dialog. Once signed, the banner says "Version 0.1.0 signée le …". The
  screens' row and words ("les écrans aussi", "et ses écrans") join with the Design module (KO-1215).

## Change requests (KO-508)

- `functional.requestChange` needs `functional.comment`, a `clientOnly` verb, and refuses anyone holding
  `functional.write`. Plain text up to 2000 characters (control and invisible direction characters dropped). A feature
  is named by its place in the group, its number and title are stored, only the title is shown. Refused unless the
  version is `with_client`, for a group already validated, and while an earlier request on the group waits for its
  answer (`functional.error.changeWaiting`). The team holding `functional.write` is told in its bell (opens Versions).
- The group reads `change_requested` once a request exists for the version, until she validates it; she may validate
  at any time, before or after the answer, or ask again once answered.
- `functional.answerChange` answers once (`functional.error.changeAnswered`), signs with the member's display name and
  tells the author (bell, `/functional/<group>` of her "Votre projet").
- `functional.answerChange` takes `planIn` (KO-607): `version`, an unsigned version above the request's
  (`functional.error.planUnknown`, `planBelow`), and `item`, a feature of the request's group (`planGroup`), the
  request's feature when left out. A feature planned for "Plus tard" moves into that version; one already planned for
  it stays as it is; one planned later is refused (`planLater`); otherwise the answer writes an evolution of the
  feature for that version (ADR 0003), its content unchanged for the team to edit, unless one exists. A request on the
  whole group writes a new feature in the group, titled from the request's first sentence, its text as description.
  The request keeps the version and the feature (`planned_version`, `planned_feature_id`), the answer says `planned`
  and the change log says it. `functional.changes` gives `plannedIn`.
- `functional.diff` (`from`, `to`) gives the features new, modified or retired between two versions: each version's
  content resolved as ADR 0003 says (a signed one from its snapshot), the criteria compared by id, the lines before and
  after. `functional.requested` gives the features planned through a request, with who asked and when. Both are the
  module's `versionChanges` participation (`core/kit`), which `versions.diff` and `versions.elements` call.
- `functional.changes` and `functional.answerChange` are the module's `validation.changes` and `answerChange`: the
  Versions page lists the requests in "Chez Marie" with "Répondre". The client side reads the requests of her version.
- `functional.clientSpec` gives each group its `changes` and `later` (features planned after her version, `next` or
  `later`, never a number; proposals still to review are left out).
- `functional.planRequest` (`functional.write`, KO-1007) is how Acceptance plans a change request found while the
  client tries the built version: it writes the request already answered (`origin` `acceptance`, the team's note or a
  default answer) and a new feature of the return's group in `planIn`, the next unsigned version, or in "Plus tard"
  when `planIn` is null. Refused to the system and to someone outside the project's team.
- Rows live in `functional_change_requests`. Erasing the author deletes her requests with their answers; erasing a
  team member keeps the answer without the name.

## What changes in the next version (KO-608)

Once a version is handed to the client after one she signed (v0.2.0 after v0.1.0), she validates what changes, not the
whole spec again.

- **Her version's content.** The groups she reads hold the version's content as [ADR 0003](../../docs/adr/0003-parallel-versions.md)
  says it: the features planned for it or a lower version, each in its state there (a signed version as she signed it).
  `functional.validationProgress`, the groups' validation and `versions.approve` count these groups.
- **Validations carry over.** A feature's validation is bound to the feature, the version and the fingerprint of its
  content there (`fingerprintOf` in `src/domain/changes.ts`: SHA-256 of its group, title, summary, description and
  criteria, the fields the version diff compares). A feature counts as validated in her version when its content there
  is the one validated: by her signature of a lower version, her validation of its group in a lower version or in this
  one, or her validation of the feature itself. A group is validated by its own validation in the version, or once every
  feature of it is. An unchanged group of v0.1.0 so stays "validé" in v0.2.0; a group whose feature changed asks again.
- `functional.clientSpec` gives `whatChanges` (null for a first version): `live` (the version before is delivered),
  `total`, `validated` and one card per feature new or modified from the version just below hers (`functional.diff`'s
  comparison; a retired feature is not a card): its kind, its group and its place there (never its number), its title,
  the sentence in her words (its summary, or for a modification the new text and the words it replaces, `changeTextOf`),
  where it comes from (`requested` with the date of her request, `new_group`, or its group), its state (`to_validate`,
  `validated`, `change_requested` once she asked for a change on it) and the `fingerprint` she read. What waits for her
  comes first, new before modified. `functional.clientChanges` gives the same to the other doors.
- `functional.validateChange` (`functional.validate`, client only, irreversible) takes the group, the place and the
  fingerprint: refused unless the version waits for her (`functional.error.notWithClient`), for what is not a change
  (not found), once validated (`functional.error.changeValidated`) and when the content changed since she read it
  (`functional.error.changeMoved`). It records `functional_feature_validations` (version, feature, group, fingerprint,
  person), logs `functional.log.changeValidated` and tells the team. Once every change is validated, every group is, and
  `canSign` opens KO-605's banner for that version. She asks for a change on a change with `functional.requestChange`
  (group and place), as on any feature.

On screen: "Ce qui change" in her sidebar above "Ce que fera votre site", with how many changes wait for her, opens
`/functional?view=changes` (`FinMarieCeQuiChange`, `FinMarieCeQuiChangeSombre`): the count, the reassurance ("Votre site
en ligne ne bouge pas…", or "La version que vous avez signée ne bouge pas…" while the version before is not live), and the
cards, "Voir dans Rappels" opening the feature in its group. The feature's page says "Nouveau" or "Modifié", whether the
change waits for her, and offers "Valider ce changement" beside "Demander un changement". The desktop's card says "Ce
qui change dans la prochaine version · Votre projet › 2 changements attendent votre avis" and opens the page
(`FinMarieCeQuiChangeBureau`); the desktop's lead, steps, badge ("v0.2.0 · en préparation" before the hand-over) and
tile come from `desktop.get`'s `release` (`apps/web`).

## Freezing and setting aside (KO-407)

The state of the Functional spec for a version lives in `version_deliverables` and is changed by the framing's
operations (`framing.freeze`, `reopen`, `dismiss`, `restore`); `ctx.spec.versions()` tells the module, and
`functional.list` gives each version's `frozen` and `dismissed`.

- A frozen version is locked like a signed one (`isLocked` in `src/operations/shared.ts`): nothing is planned for it,
  moved, changed or removed, whatever the door (`functional.error.frozen`). A group holding one of its features is not
  renamed or deleted. What is planned for another version stays open.
- `functional.propose` is refused when the current version is frozen or set aside.
- The window shows the frozen banner (`FinCadrageFige`) with "Reopen" (confirmed) and "See the framing"; "Freeze for
  v0.1.0" is offered once everything is reviewed, and beside the list while features are still to review. "Not for this
  version" is on the empty spec; set aside, the window says by whom and why (`src/ui/app/settled.tsx`).

A change pushed to the repository with git, or a conflict resolved, is not checked against the freeze (as for a signed
version today).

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

`/dev/shell?open=functional` shows the empty window, `&spec=writing` Koklo at work, `&spec=frozen` the frozen spec, and
`&spec=written` the demo's
groups and features, where the field in the header searches.
