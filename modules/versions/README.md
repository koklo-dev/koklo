# Versions

The `versions` module of Koklo (KO-506): the page of the version a project works on, and handing it to the client to
validate. The Versions app ("Plusieurs versions en même temps") shows the current version, its state, its five steps
(framing, validation, construction, acceptance, delivery), what comes next and its content, deliverable by deliverable.
It is a preview module, off unless the instance lists it in `KOKLO_PREVIEW_MODULES`, with `framing` (see
[preview modules](../../docs/guides/preview-modules.md)).

## Operations

Versions are core tables (ADR 0003), so the module declares the operations' specs and the API implements them
(`apps/api/src/operations/versions.ts`), as it does for the framing:

- `versions.get` (read, `versions.read`): the page of a version, the current one unless `version` names another. It
  gives the steps, the content, what the client will receive (only the parts with content: the Functional spec for
  now), what keeps the version from being submitted (`blockers`: `notFrozen`, `toReview`, `noClient`, `submitted`), the
  client who validates, and once submitted who submitted it, when, the note, whether the client may be reminded today,
  her progress per part and her change requests.
- `versions.submit` (irreversible, `versions.manage`): refused unless the Functional spec is frozen for the version and
  nothing waits in the Review (counted through each module's `review.summary`, no import between modules), and refused
  when the project has no client account. It moves the version to `with_client`, keeps who submitted it, when and the
  note (`version_submissions`), sends the client one e-mail (template `notice`, with the note and the link to her
  "Votre projet"), notifies her and the team, and logs it.
- `versions.remind` (irreversible, `versions.manage`): sends the e-mail again, once a day at most in the person's time
  zone, the submission's own e-mail counted.

With the module on, the API serves `versions.list` and `versions.create` from the module too; with it off, the platform
serves them as before and nothing else changes.

## Extension points

- `progress` (one line per part: `validated` out of `total`): KO-507 fills the groups the client validated; the
  screens join with the Design deliverable.
- `changes`: the client's change requests and the team's answers, which KO-508 fills.
- `receives`: one line per part with content; the screens and the agency's summaries join with their deliverables.

## Not built yet

The list of versions ("Toutes les versions"), the ideas without a version ("Plus tard"), parallel versions, signing,
tags and the Changes tab come in sprint 6. The sidebar lists the project's versions; only the current one opens.

Each board of this module (`FinVersions*`) is compared by `pnpm e2e:screens` in its demo state
(regions and declared drifts in `docs/screens/index.json`, follow-ups in KO-1211); `e2e/journey/validation.spec.ts`
runs the review and validation journey against the real API (KO-509).
