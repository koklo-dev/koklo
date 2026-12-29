# Versions

The `versions` module of Koklo (KO-506, KO-601): the project's versions side by side, opening a new one, the page of a
version, and handing it to the client to validate. The Versions app ("Plusieurs versions en même temps") lists every
version in its sidebar and in "Toutes les versions", opens a new one with the number Koklo proposes, and shows a
version's state, its five steps (framing, validation, construction, acceptance, delivery), what comes next and its
content, deliverable by deliverable.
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

- `versions.list` (read, `versions.read`, KO-601): the versions by number, each with what it holds (`content`: the
  elements planned for it alone, the features of its content, the deliverables frozen for it), the count of elements
  planned for no version (`later`, "Plus tard"), the number Koklo proposes for a new version (`proposed`, the minor after
  the highest), the first name of the client who validates ("chez Marie") and whether the person may open a version.
- `versions.create` (write, `versions.manage`): opens a version at the Ideas stage, the proposed number when none is
  given, its title and goal optional. Refused when the number is taken (`kit.error.versionExists`) or below the last
  signed version (`kit.error.versionTooLow`). Served by the module, it tells the team in its bell, and a click opens the
  new version's page.

With the module on, the API serves `versions.list` and `versions.create` from the module too (the team told of a new
version); with it off, the platform serves them with the same counts and nothing else changes.

## Screens

The window's pages (`pathInUrl`: the page is in the address):

- `/`: the current version's page (`FinVersionsPrete`, `FinVersionsSoumettre`, `FinVersionsChezMarie`), where the
  desktop, the notifications and "À décider" open the window.
- `/all`: "Toutes les versions" (`FinParToutes`), the sidebar's first entry: the table Version / Contenu / État / Mise en
  ligne with "Plus tard" last, the shared pagination, how versions move forward, and "Nouvelle version" for a person
  with `versions.manage`, which opens the dialog of `FinParNouvelle` (the number proposed by Koklo, a sentence for the
  goal; a number taken or not a number says so under the field).
- `/version/$version`: any version by its number; until KO-602 another version shows the same page as the current one.
- `/later`: "Plus tard": its chip, what it is for and how many ideas wait without a version; KO-602 adds the table.

The sidebar lists "Toutes les versions", then each version with its state in words ("en cadrage", "à cadrer",
"chez Marie", "validée", "en construction"…), then "Plus tard" with its ideas ("1 idée"). Every line opens its page.

## Extension points

- `progress` (one line per part: `validated` out of `total`): KO-507 fills the groups the client validated; the
  screens join with the Design deliverable.
- `changes`: the client's change requests and the team's answers, which KO-508 fills.
- `receives`: one line per part with content; the screens and the agency's summaries join with their deliverables.

## Not built yet

The pages of the other versions and of "Plus tard" (KO-602), the version the desktop follows (KO-603), evolutions,
signing, tags and the Changes tab come with the rest of sprint 6. A planned go-live date comes with Delivery (KO-1213):
"Mise en ligne" says "à prévoir" until then.

Each board of this module (`FinVersions*`, `FinParToutes`, `FinParNouvelle`) is compared by `pnpm e2e:screens` in its
demo state (regions and declared drifts in `docs/screens/index.json`, follow-ups in KO-1211 and KO-1213);
`e2e/journey/validation.spec.ts`
runs the review and validation journey against the real API (KO-509).
