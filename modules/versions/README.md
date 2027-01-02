# Versions

The `versions` module of Koklo (KO-506, KO-601, KO-602, KO-603, KO-605, KO-606): the project's versions side by side, opening a new
one, the page of any version with the elements planned for it, the ideas without a version, the version each person's
desktop follows, handing a version to the client to validate, her signature and the tag of what she signed. The Versions app ("Plusieurs versions en même temps") lists every
version in its sidebar and in "Toutes les versions", opens a new one with the number Koklo proposes, and shows a
version's state, its five steps (framing, validation, construction, acceptance, delivery), what comes next and its
content, deliverable by deliverable.
It is a preview module, off unless the instance lists it in `KOKLO_PREVIEW_MODULES`, with `framing` (see
[preview modules](../../docs/guides/preview-modules.md)).

## Operations

Versions are core tables (ADR 0003), so the module declares the operations' specs and the API implements them
(`apps/api/src/operations/versions.ts`), as it does for the framing:

- `versions.get` (read, `versions.read`): the page of any version, the current one unless `version` names another. It
  gives when it was opened, the other versions, the steps, the content, what the client will receive (only the parts with content: the Functional spec for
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
- `versions.markBuilding` (write, `versions.build`, KO-902): the Tickets app calls it when a signed version's tickets
  are created (`tickets.create`): the version moves from `validated` to `construction` (Versions and the badge say
  "en construction") and `versions.yaml` follows. A version further on is left as it is (`changed` false); an unsigned
  one is refused (`versions.error.notSignedYet`). `versions.build` is held by the Owner, the Admin and the Developer,
  never by the Designer (`DESIGNER_NOT_CODE`) nor the client side.
- `versions.approve` (irreversible, `versions.validate`, KO-605): the client signs the version she was handed
  (`version`, the one with her when left out). `versions.validate` is client only (`clientOnly`): the client
  template's roles get it, a team member is refused. Refused before the hand-over (`versions.error.notToSign`), once
  signed (`versions.error.alreadySigned`, 409), while a lower version is unsigned (`versions.error.lowerUnsigned`,
  `isSignable` of `core/platform`) and while a part she receives is not wholly validated
  (`versions.error.notAllValidated`, read through each module's `validation` progress). In one transaction it copies the
  version's resolved content into `version_entities` with each element's fingerprint and the content's fingerprint
  (`signVersion` of `core/sync`), folds the next version's evolutions of those elements into the working copy (each
  fold logged in the spec's change log), moves the version to `validated` with who signed, when and the fingerprint,
  writes `versions.yaml` and `versions/vX.Y.Z/content.yaml` (KO-606) before the fold, tells the team in its bell and
  logs it with the fingerprint. After the commit it queues the repository tag (`version-tag`, `deps.tagQueue`). The Koklo agent asks for a confirmation first, as
  for any irreversible operation. A signed version then reads from its snapshot: `versions.get`, the specs'
  `ctx.spec.snapshot`, and any write, plan into or plan out of it is refused.
- `versions.get` gives `signature` once signed: when, who, the fingerprint and the tag (`spec-v0.1.0`: `pending`,
  `set` with its commit, or `failed` after its retries, with the last `reason`: `sync`, `unreachable`, `blocked` or
  `taken`), and `handTag`, a `spec-vX.Y.Z` of the version's number set by hand on the repository (reported, never
  imported). No new door: only Koklo sets a tag (ADR 0002).

The tag (KO-606, ADR 0002): the worker's `version-tag` job (`apps/worker/src/version-tag.ts`, `tagVersion` of
`core/sync`) waits for the sync to commit the signature's `content.yaml` (the sync cuts its commit there, so that
commit holds what the client signed and the next one folds the next version's changes in), then sets the annotated tag
`spec-vX.Y.Z` on it and publishes a GitHub release with the client's summary (title, goal, who signed and when, what
it holds, the fingerprint). `versions.yaml` then says the tag. Every step can run again (a tag already on that commit
is Koklo's, a release already there stays); pg-boss retries with backoff (12 tries over about six hours), the version
is `failed` after the last one, and the sync worker queues the job again after its next commit. A `spec-v*` tag set by
hand is never moved: on the version's own name, the tag fails with `taken`.

- `versions.list` (read, `versions.read`, KO-601): the versions by number, each with what it holds (`content`: the
  elements planned for it alone, the features of its content, the deliverables frozen for it), the count of elements
  planned for no version (`later`, "Plus tard"), the number Koklo proposes for a new version (`proposed`, the minor after
  the highest), the first name of the client who validates ("chez Marie") and whether the person may open a version.
- `versions.create` (write, `versions.manage`): opens a version at the Ideas stage, the proposed number when none is
  given, its title and goal optional. Refused when the number is taken (`kit.error.versionExists`) or below the last
  signed version (`kit.error.versionTooLow`). Served by the module, it tells the team in its bell, and a click opens the
  new version's page.

- `versions.elements` (read, `versions.read`, KO-602): the elements planned for a version (`version`), or for none
  (`version` null, "Plus tard"): each with its deliverable, number, title, `change` (`new`; `modified` once KO-604
  writes evolutions), `origin` (`noted` by a team member, `client` an idea the client wrote, `idea` drawn from the idea,
  `kept` when kept for a later version, and `requested`, a change the client asked for, KO-607), `state` (`toFrame`,
  `frozen` once its deliverable is frozen for the version, `unplanned` in "Plus tard") and the window that opens its
  sheet. Where it comes from is read from its first change in the spec's change log.
- `versions.update` (write, `versions.manage`, KO-602, no screen yet): a version's number, title or goal, or moves it
  from the ideas to framing. Refused once signed (`versions.error.signed`), for a number taken, below the last signed
  version or the first one, and for a new number once the version was handed to the client (her validations and
  requests name it by number). A new number writes the elements planned for it again, so their files say it.
- `versions.delete` (irreversible, `versions.manage`, KO-602, no screen yet): deletes an unsigned version; its elements
  move to `moveTo` (another unsigned version, or null for "Plus tard"), each move logged in the spec's change log, in
  the operation's transaction, with `versions.yaml`. The project's last version stays.

- `versions.follow` (write, `versions.read`, KO-603): the version the person's desktop follows in a project (`version`,
  null for the current one), kept per person and per project (`version_follows`) across sessions. Following the current
  version (or null) forgets the choice, so the desktop moves on with the current version once it is signed; a deleted
  version falls back on the current one. `versions.list` gives it back as `followed`, `projects.list` and
  `projects.get` give it as the agency's `version` and `stage` (the client side keeps the current version), and a new
  element written without a version is planned for it unless the client signed it (ADR 0003): `functional.createFeature`
  and any plannable element written through `core/sync`. The desktop passes it to the modules as `host.version`: the
  Versions window opens on it at `/`, "À décider" (`framing.overview` with `version`, its `toFrame` list) speaks of it.

- `versions.diff` (read, `versions.read`, KO-607, ADR 0003): what changes from one version to another (`to`, and
  `from`, the highest version below `to` when left out; none below says `versions.error.noLower`). The API asks each
  module that declares the `versionChanges` participation (`core/kit`) for its part through `ctx.call`, in the
  deliverables' order; this sprint only the Functional spec gives one (`functional.diff`). Each change says its
  deliverable, number, title, group, `new`, `modified` or `retired`, what changed (`criterion` units: how many of how
  many, and the fields: title, summary, description, group), its lines before and after (each `same`, `removed` or
  `added`; null on the side where it does not exist), who asked for it and when, and the window that opens it. A signed
  version reads from its snapshot. It counts the new, modified and retired changes and the deliverables touched.
- `versions.elements` and `versions.diff` give `requested` (the client's first name and when she asked) for an
  element planned through an answer to her change request: the API asks each module's `versionChanges.requested`.
  `versions.get` gives each change request `plannedIn`, the version the answer put it in.

With the module on, the API serves `versions.list` and `versions.create` from the module too (the team told of a new
version); with it off, the platform serves them with the same counts and nothing else changes.

## Screens

The window's pages (`pathInUrl`: the page is in the address):

- `/`: the page of the version the desktop follows, the current one unless the person picked another (KO-603;
  `FinVersionsPrete`, `FinVersionsSoumettre`, `FinVersionsChezMarie`), where the desktop, the notifications and
  "À décider" open the window.
- `/all`: "Toutes les versions" (`FinParToutes`), the sidebar's first entry: the table Version / Contenu / État / Mise en
  ligne with "Plus tard" last, the shared pagination, how versions move forward, and "Nouvelle version" for a person
  with `versions.manage`, which opens the dialog of `FinParNouvelle` (the number proposed by Koklo, a sentence for the
  goal; a number taken or not a number says so under the field). `/all?new=1` opens it with the dialog, as the badge's
  "Nouvelle version" does.
- `/version/$version`: any version by its number. The current version and a signed one keep the page of `/`; any other
  version (`FinParV3`, `FinVersionsSuivante`) says when it was opened and beside which versions, then its goal or what
  it starts from, the card "Elle avance à côté de v0.1.0" with "Suivre v0.3.0 sur le bureau" (it calls
  `versions.follow`; once the desktop follows it, the card says "Le bureau suit v0.3.0." instead), and the table N° / Fonctionnalité / Changement / D'où elle vient / État of its
  elements; a row opens the feature's sheet in the Functional app. Once a lower version exists and the version is out
  of the ideas, its page and the current one's get the tabs "Contenu" and "Changements depuis v0.1.0".
- `/version/$version/changes` (`FinChangements`, KO-607): the tab "Changements depuis v0.1.0". A summary ("3
  changements dans 1 livrable : 2 nouveaux, 1 modifié, aucun retiré. v0.1.0 reste en ligne telle quelle.") and the
  table Livrable › groupe / N° / Élément / Changement / Ce qui change ("1 critère sur 3", "3 critères"), paginated past
  a page; a row opens its before/after. Loading, error with "Réessayer" and empty states. The Design's screens come
  through the same contract (`design.diff`, KO-708): a screen's features are its items ("1 fonctionnalité sur 2"),
  else the first of its own fields that changed ("Les données affichées", "À quoi il sert"…); a row opens the screen's
  sheet in the Design app.
- `/version/$version/changes/$deliverable/$element` (`FinChangementsF020`, `FinChangementsSombre`): the before/after of
  one element. Back to the list, "F-020 · Recevoir un rappel par SMS la veille", where it sits and "demandée par Marie
  le 8 févr.", its change, then its lines in each version ("Dans v0.1.0 · en ligne", "Dans v0.2.0 · en cadrage"): the
  removed line struck on red, the new one bold on green, each named for a screen reader. "Ce que ce changement touche
  aussi" is left out until a module links an element to a feature (KO-1216). A screen whose mockup changed
  (`FinChangementsS11`, KO-810: field `mockup`, "La maquette" in the list) shows its main support's document in each
  version side by side, in the shared sandboxed renderer of `@koklo/ui`, captioned "v0.1.0 · en ligne" and "v0.2.0 · en
  cadrage"; its lines show under them only when something else changed too.
- A signed version (`FinVersionsSignee`, KO-605): the steps say "signée le 9 févr." and "à découper en tickets", the
  card "Signée par Marie le 9 févr." says its content no longer moves and that any change goes to the next version
  (its number, or "une version suivante"), and the tag line (KO-606) says "Version signée : Koklo a posé le repère
  `spec-v0.1.0` sur le dépôt. Les tickets seront reliés à ce contenu." once set, "Version signée · repère en attente"
  until then, that Koklo could not set it after its retries, or that a tag of that name set by hand holds it. Any
  version's page says a `spec-v*` tag of its number set by hand ("Koklo ne l’importe pas"). Where the Tickets app is
  on (KO-901), the card offers "Générer les tickets" while the version has no tickets, to those who hold
  `tickets.manage` (it opens the Tickets app on the breakdown), and "Ouvrir les tickets" once they exist; it reads
  `tickets.overview` by its id, Versions not depending on the Tickets module.
- `/later`: "Plus tard" (`FinParPlusTard`): its chip, what it is for, and the same table with "Sans version".

The sidebar lists "Toutes les versions", then each version with its state in words ("en cadrage", "à cadrer",
"chez Marie", "validée", "en construction"…), then "Plus tard" with its ideas ("1 idée"). Every line opens its page.

The desktop (KO-603, boards `FinParMenu`, `FinParBureauV2`, `FinParSombre`, `FinVersionsSignee`, `FinMarieToutValide`, `FinMarieSigner`):

- The breadcrumb's badge says the followed version ("v0.2.0 · en cadrage") and opens the menu of `FinParMenu`
  (`core/shell`'s `Crumb.versions`): "Plusieurs versions avancent en même temps…" (left out for a single version), one
  line per open version with "N éléments prévus" and its state, the followed one checked, then "Toutes les versions"
  and, with `versions.manage`, "Nouvelle version". Picking one calls `versions.follow` and the desktop reads again. The
  projects of the organization are reached from its name in the breadcrumb; the client side keeps its badge as KO-507
  built it.
- The widget `project` (`versions.read`, first on the desktop): "Portail de réservation · v0.2.0", what the followed
  version stands at ("2 éléments à cadrer", "N livrables figés sur 7", or its features once signed), its goal and
  "Elle avance à côté de v0.1.0, à son rythme." for a version beside the current one, its six steps from the idea
  ("part de v0.1.0", "publiée le 2 févr."), and the box "Versions" of the open versions, the followed one raised: a
  line follows its version, "Toutes" opens `/all`. Loading, error with "Réessayer" and empty (no version) states.
- The Versions tile's line says the followed version and its state ("v0.2.0 en cadrage").

## Extension points

- `progress` (one line per part: `validated` out of `total`): KO-507 fills the groups the client validated; the
  screens join with the Design deliverable.
- `changes`: the client's change requests and the team's answers, which KO-508 fills. Answering one from "Chez
  Marie" offers "Mettre dans" (KO-607): an unsigned version above, or "Une nouvelle version" with `versions.manage`
  (the version is opened first). The answer then calls `functional.answerChange` with `planIn`, its text starts with
  "On l’ajoute à la version suivante…" when empty, and the request's card says "Awa l’a mis dans v0.2.0." with "Voir
  v0.2.0".
- `versionChanges` (`core/kit`): how a deliverable module gives its part of `versions.diff` (`diff`) and the elements
  planned on the client's request (`requested`). The Functional spec declares it; the other deliverables join with
  their modules (KO-1216).
- `receives`: one line per part with content; the screens and the agency's summaries join with their deliverables.

## Not built yet

The move to "en construction" comes with the tickets' creation (KO-902), withdrawing a signature is not planned. The
badge menu's planned go-live line ("mise en ligne prévue le 4 mars") waits for Delivery (KO-1213), and the project
card's ticket counts for a version in construction wait for the Tickets app (KO-1207). Renaming and deleting a version have no screen until a board
draws them. A planned go-live date comes with Delivery (KO-1213):
"Mise en ligne" says "à prévoir" until then.

Each board of this module (`FinVersions*`, `FinParToutes`, `FinParNouvelle`, `FinParV3`, `FinParPlusTard`,
`FinParMenu`, `FinParBureauV2`, `FinParSombre`, `FinChangements`, `FinChangementsF020`, `FinChangementsSombre`,
`FinChangementsS11` (KO-810: the phones and the line under the title are drifts, KO-1247), and
Marie's `FinParMarieGroupe` and `FinParMarieSombre`) is compared by `pnpm e2e:screens` in its demo state (regions and
declared drifts in `docs/screens/index.json`, follow-ups in KO-1207, KO-1211, KO-1213, KO-1215, KO-1216 and KO-1247).
`e2e/journey/validation.spec.ts` runs the review and validation journey against the real API (KO-509), and
`e2e/journey/versions.spec.ts` the versions journey (KO-609): v0.2.0 opened from "Nouvelle version", a change planned
in it from a feature's sheet, Marie's signature of v0.1.0, the `spec-v0.1.0` tag set by the worker on the stack's local
Git, the Changes tab, v0.2.0 frozen and submitted, and Marie validating what changes. A version leaves the ideas only
through `versions.update` for now (KO-1219), which the journey calls itself.
