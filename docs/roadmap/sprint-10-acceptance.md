# Sprint 10 · Acceptance

**Duration**: one week · **Version**: v0.4.0 · **Goal**: a version that is built is tried before it goes live, and Marie
says yes on a precise commit. Koklo proposes the acceptance campaign (`R-1`) from the signed version: one scenario per
acceptance criterion (`TS-016-1`), played by the CI on the staging commit, or by the team when no test carries it, and a
few trials in Marie's words, two per group at most, that she plays on the test version in her "Vos essais" app. What
fails comes back as a return: a defect ("anomalie", blocking or minor) becomes a ticket of the version, a change request
("demande de changement") goes into the next version and blocks nothing; Koklo proposes the class, a person decides.
Koklo writes the release notes without jargon. Once her trials are played, no blocking defect is open and the automatic
scenarios pass, the team sends the acceptance report ("procès-verbal") and only Marie signs it, without reserve, with
reserves, or not yet; her signature is tied to the commit and turns green the `koklo/version` check of the release pull
request. Delivery (sprint 11) takes over from there.

| Ticket  | Title                                                                                           | Size |
| ------- | ----------------------------------------------------------------------------------------------- | ---- |
| KO-1001 | Open the Acceptance app ("Recette") on the version being built                                  | M    |
| KO-1002 | Propose and open campaign R-1: scenarios per criterion, Marie's trials, test version, commit    | L    |
| KO-1003 | Record the results: the CI's run on the staging commit, the scenarios the team plays            | M    |
| KO-1004 | Follow the campaign: overview, journeys by group, a group's checks, a feature's scenarios       | L    |
| KO-1005 | Let Marie play her trials in "Vos essais": overview, a group, a trial, "Ça marche"              | L    |
| KO-1006 | "Ça ne marche pas": Marie's return, the team's view of her trial, the answer she reads          | M    |
| KO-1007 | Classify a return: Koklo proposes, a defect becomes a ticket, a change request the next version | L    |
| KO-1008 | Let Koklo write the release notes, without jargon                                               | M    |
| KO-1009 | Prepare the acceptance report and send it to Marie when it is ready                             | M    |
| KO-1010 | Let only Marie sign the acceptance report: without reserve, with reserves, or not yet           | L    |
| KO-1011 | Turn the release pull request's `koklo/version` check green on the commit Marie accepted        | M    |
| KO-1012 | Show the acceptance on both desktops, in the badges and in Marie's "Avancement"                 | M    |
| KO-1013 | Finish the sprint: dark mode, phone, board comparison, the acceptance journey and the guide     | S    |

Order: KO-1001 then KO-1002 (the app, then the campaign it holds), KO-1003 and KO-1004 (results, then the pages that
show them), KO-1005 and KO-1006 (Marie's trials and her returns), KO-1007 (classifying them), KO-1008 to KO-1010 (notes,
report, signature), KO-1011 (the check on GitHub), KO-1012 (the desktops), KO-1013 last. KO-1005 can start once KO-1002
is merged, in parallel with KO-1003 and KO-1004.

Follow-ups found while building this sprint take the numbers after its own tickets, from **KO-1050** up (the `KO-12nn`
range is full up to KO-1300, and sprint 13's took KO-1313 and KO-1314); they go in
[later-sprints.md](later-sprints.md#follow-ups) like the earlier ones.

**Decisions taken for this sprint** (reversible, to confirm with Jo):

- **Acceptance is work tracking, in tables, not in the spec**, like the tickets: a campaign, its results, Marie's trials
  and returns, the release notes and the report change many times a day and must not commit nor go through the Review.
  So `acceptance_*` tables; the campaign refers to the spec by its ids (`F-016`, its criteria) and to the signed version
  (`spec-v0.1.0`). **No acceptance tag**: the only tags stay `spec-vX.Y.Z` (Koklo, on signing the version) and `vX.Y.Z`
  (release-please, on `main`). The signed report lives in Koklo's tables and in the `koklo/version` check run on the
  commit; `versions.yaml` keeps the state `acceptance` until Delivery sets `delivered`.
- **Scenarios are computed from the signed version, not invented and not read from a Quality deliverable.** The Quality
  deliverable (sprint 15) does not exist yet: the campaign takes the features of the signed snapshot and their
  acceptance criteria (`functional.signedSpec`), one scenario per criterion, numbered `TS-<feature>-<criterion>`
  (`TS-016-1` for the first criterion of F-016), grouped by the Functional spec's groups, which the boards call
  "Parcours". When Quality exists, its scenarios may replace or complete these (a later decision, not this sprint's).
  The same signed version always gives the same scenarios.
- **A scenario's tag is its criterion's.** A test carrying `@TS-016-1` proves criterion 1 of F-016; a test carrying only
  the feature's `@TS-016` (as sprint 9's agents were asked) proves every criterion of F-016 at once. The tickets' check
  counts both as `@TS-016` already (its pattern reads the feature's number); from this sprint the brief asks the agents
  for the criterion's tag. A scenario no test carries is **played by the team** ("Équipe"), who records passed or failed
  with a word of explanation.
- **Automated results are per commit.** The CI job that deploys the test environment reports its run for the commit it
  deployed (`acceptance.reportRun`, same test list and the same tag counting as `tickets.reportTests`, with the command
  `koklo acceptance report --junit`); the tickets' reports are not reused, since they tested a branch, not the commit
  Marie tries. **The campaign follows the latest commit reported on the test environment until the report is sent to
  Marie**, then it is frozen on that commit (a newer run is kept and shown, but the report must be withdrawn and sent
  again to take it). Marie's trials and the team's results stay when the commit moves, except those of a feature a
  defect's ticket touched since: they go back to "À rejouer".
- **Marie's trials are few and in her words** (the "cadrage libre" principle): Koklo proposes at most two trials per
  group, each with at most four steps ("Comment faire") and what should happen ("Ce qui doit se passer", from the
  features' criteria, in plain words), about three minutes each. The team edits, removes or adds trials before and
  during the campaign. Without an AI key, one trial per group is made from its first feature's title and criteria. Koklo
  never adds a criterion nor a feature.
- **Koklo proposes, a person classifies.** A return is "À classer" until a member of the team picks "Anomalie bloquante"
  (a criterion of the signed version fails: it blocks the report), "Anomalie mineure" (a flaw, no criterion fails: a
  ticket that does not block), or "Demande de changement" (not in the signed version: planned for the next version, does
  not block). Koklo's proposal (with an AI key) says which and why in one or two sentences. A defect becomes a ticket of
  the version (`TK-115`) in its last sprint, flagged as an acceptance defect; the return closes when its ticket is done.
  A change request is planned in the next unsigned version (`v0.2.0`), else in "Plus tard".
- **The report is ready when** (the board's four lines): Marie's trials are all played, no blocking defect is open, the
  automatic scenarios (and those the team plays) pass on the campaign's commit, and the release notes exist. Then the
  team sends it ("Envoyer le procès-verbal à Marie", irreversible: it tells her). **Only Marie signs it**, with
  `acceptance.sign` (client only) and the operation flagged `humanOnly` (sprint 9's decision: "the acceptance report's
  signature later"): no agent, not even hers, and not Koklo's. Her decision is one of three: "Je valide la version, elle
  peut être mise en ligne" (without reserve), "Je valide, avec des réserves à corriger après" (her reserves become minor
  defects, the version may go live), "Je ne valide pas encore" (with her words: the report goes back to the team, a
  return to classify, and the next sending opens campaign R-2 on the same version).
- **The signature is tied to the commit.** It records the campaign, the commit, what she read (a fingerprint of the
  report's content, as `versions.approve` does for a version), her decision and the time. Koklo then publishes the check
  run `Koklo · recette signée` (`koklo/version`) through the GitHub App's `publishCheck`: green on the accepted commit,
  red on any other head commit of a pull request towards the repository's default branch ("Ce commit n’a pas de
  procès-verbal signé"), in progress while a campaign runs on it. Branch protection can require it (the guide says how).
  Publishing needs the worker's git port, so this sprint builds the worker's generic `check-run` job; KO-1287 (the
  screen check run) then only queues it.
- **The boundary with Delivery (sprint 11)**: Acceptance publishes the signature, the check and the release notes;
  Delivery tracks the deployment through GitHub read-only, reads `koklo/version` and sets `delivered`. Until then
  "Ouvrir Livraison" opens Delivery's coming-up app, and Marie's thanks page names the production address without a
  date.
- **The reading budget.** An open desktop already makes about 266 reads a minute against a person's limit of 300
  (KO-1282). Acceptance adds no polling anywhere: one module event `acceptance.changed` (no payload, KO-007) per write,
  one for a whole CI run whatever its number of tests, reaching only the Acceptance queries (KO-1280); the sidebar, the
  overview and the desktop's card share one read (`acceptance.overview`, one query key); Marie's windows read her own
  operation once per event. The acceptance journey counts the calls and fails with the count when a person's busiest
  minute goes above 240 (80 % of the limit, KO-1282's target), not on a refused read.
- **Who does what**: `acceptance.read` for the agency's roles; `acceptance.manage` (open the campaign, record results,
  classify, edit the notes, send the report) for the Owner, the Admin and the Developer, not the Designer (the product
  space's `DESIGNER_NOT_CODE`); `acceptance.comment` (add a return found while reviewing) for every agency role;
  `acceptance.clientRead` and `acceptance.clientTry` (her trials and her returns) and `acceptance.sign` for the client
  only (`clientOnly`). One operation, three doors: every operation is on the screen, over MCP and to Koklo's agent, in
  the person's permissions; a local agent over MCP does what the server agent does (reporting a run, recording a result,
  classifying, drafting the notes), never the signature.
- **One window, one block** (docs/guides/ux-rules.md#one-window-one-block) wins over the boards, which still draw the
  floating left bar and cap the content: the sidebar is inside the window, the content takes its whole width, Koklo
  stays a separate floating panel. Each moved part is a `drift` (`one-window-rule`, `full-width-rule`) or a `shift`,
  listed in the pull request.
- The module stays previewed (`KOKLO_PREVIEW_MODULES`: `acceptance` requires `versions` and `tickets`), so `develop`
  stays releasable; KO-1013 says whether it leaves preview with the rest of v0.4.0 once Delivery is built.

**Data**:

- Tables of the `acceptance` module (one migration per ticket that adds one, `pnpm db:generate`):
  - `acceptance_campaigns`: project, version (`0.1.0`), `number` (unique per project, `R-` + number), `state` `open` |
    `sent` | `signed` | `refused`, the test environment (name, address, a note for the client), the repository and the
    current `commit`, `starts_on`, `ends_on`, `opened_by`, `opened_at`, `frozen_at` (the report sent).
  - `acceptance_scenarios`: campaign, feature id, criterion number, `scenario_id` (`TS-016-1`), the criterion's text as
    signed, group id, `played_by` `ci` | `team`, `result` `to_play` | `passed` | `failed`, the commit and run it comes
    from, recorded by and at, the team's note (200 characters at most).
  - `acceptance_runs`: campaign, repository, commit, reported by (agent token or person), at, counts, and counts by tag
    (`@TS-016-1` → tests, passing).
  - `acceptance_trials`: campaign, `number` (`E-07`), group id, feature ids, title, steps, expected results, minutes,
    position, `state` `to_do` | `works` | `returned` | `to_replay`, played at, the commit it was played on, `named_by`
    `koklo` | `rules` | `team`.
  - `acceptance_returns`: campaign, title, the words as written (2000 characters at most), `found_by` (person), origin
    (`trial` with its trial, or `review`), `class` `to_classify` | `blocking` | `minor` | `change`, Koklo's proposal
    (class and reason), the ticket (`TK-115`) or the version it was planned in, classified by and at, the note to the
    client, created at.
  - `acceptance_attachments`: return, PNG or JPEG, 2 MB at most (kept apart so lists never read it, as
    `tickets_screen_captures`, until KO-1291 gives the organization's file storage).
  - `acceptance_release_notes`: campaign, one line per group, the "Pour la suite" line, `written_by` `koklo` | `rules` |
    `team`, edited by and at.
  - `acceptance_reports`: campaign, commit, the content Marie reads (tried, result, returns, notes) and its
    `fingerprint`, sent by and at, `decision` `accepted` | `reserves` | `refused`, her reserves or her words, signed by
    and at, `withdrawn_at`.
- Platform and other modules:
  - `project_versions` gains `accepted_at` and `accepted_commit` (migration in `core/db`), set by
    `versions.markAccepted`; `versions.markAcceptance` moves a version from `construction` to `acceptance` (existing
    state).
  - `tickets_tickets` gains `defect` (`blocking` | `minor`, null for a ticket of the breakdown) and `return_id`.
- No spec kind and no format change: acceptance is not in the repository.

---

### KO-1001 · Open the Acceptance app ("Recette") on the version being built

**Module** `acceptance` (new) · **Size** M · **Status** In review · **Depends on** KO-913

**Screens**: `FinRecette` (frame, sidebar), `FinRecettePret` (sidebar "prêt").

**Why**: once the version is built, the team tries it in its own app, next to the Tickets it comes from.

**To build**

- The module `modules/acceptance` (Kit module, previewed, `requires: ["versions", "tickets"]`), permissions
  `acceptance.read`, `acceptance.manage`, `acceptance.comment`, `acceptance.clientRead`, `acceptance.clientTry` and
  `acceptance.sign` (the last three `clientOnly`, the agency's roles never hold them; `acceptance.manage` kept from the
  Designer by `DESIGNER_NOT_CODE`); its app icon (green, the rocket `rocket_launch`, as the dock of the boards), its
  catalogs (fr, en), its agent instructions and its window, following "one window, one block". It replaces the
  `/dev/shell` demo's stand-in `acceptance` app and takes the journey's place after Tickets
  (`desktop: { page: "journey" }`).
- The sidebar: "Recette" / "Essayer la version avant la mise en ligne", then "Campagne R-1" with "Vue d’ensemble" and
  one entry per group with its checks passed ("Prestations", "9 sur 9"; "Réservation d’un créneau", "39 sur 40"), then
  "Pour finir": "Retours" with "2 ouverts", "Notes de version", "Procès-verbal" with "pas prêt", "prêt" or "signé".
  Before a campaign exists the sidebar holds only "Campagne proposée".
- The window opens on the campaign's overview (KO-1004) when one is open, else on the proposal (KO-1002); while the
  version is not built yet it says "La recette commence quand la version est construite." with "Ouvrir les tickets";
  with no signed version, "Aucune version signée pour l’instant." with "Ouvrir Versions". It opens from the dock, from
  Koklo, from search ⌘K and from a link (`/p/$projectId/acceptance/…`, `pathInUrl`).
- Read operation `acceptance.overview`: the version followed (the one the desktop follows when it is built or in
  acceptance, else the lowest one in construction), its campaign (number, state, dates, environment, commit), counts by
  group (checks passed and total, played by), the returns open, the report's readiness. One query key, shared by the
  sidebar, the overview and the desktop's card (KO-1012).

**Acceptance criteria**

- Given v0.1.0 in construction with all its tickets done and no campaign, when Awa opens Recette, then the window opens
  on "Campagne proposée".
- Given v0.1.0 in construction with tickets still open, then the window says the acceptance starts once the version is
  built, and offers to open the Tickets.
- Given a Designer, then the app opens read-only; given a client, then `acceptance.overview` is refused.
- Given the sidebar, the overview and the desktop open together and one `acceptance.changed`, then `acceptance.overview`
  is read once.

**States to cover**: loading, error, no signed version, version not built, insufficient permissions, dark, narrow window
(sidebar collapses).

**Operations**: `acceptance.overview` (read, `acceptance.read`).

**Data**: first migration: `acceptance_campaigns`.

**Out of scope**: the campaign's proposal (KO-1002), the pages (KO-1004).

**Built** (in review): the previewed module `modules/acceptance` (requires `versions` and `tickets`; on in development
and staging, registered in the API and the worker), its first migration (`acceptance_campaigns`), `acceptance.overview`
and the window (routes `/`, `/proposal`, `/campaign`; no signed version, version not built with "Ouvrir les tickets",
loading, error, refusal, read-only line for a Designer), read through `readOf(host)` so the sidebar, the pages and the
desktop's card share one query key. Differences from the plan: the campaign keeps the signed version's groups (id,
title, description) in a `groups` column, taken when it opens, so its pages never read the spec again for a title (the
signed version never changes); "built" is computed from `tickets.overview` (in construction with every ticket done, or
further on), and the version followed is the desktop's when it is in construction or acceptance, else the lowest one in
acceptance or construction, else the lowest signed one (a validated version is "not built": its tickets are not
created). The kit's space templates now withhold `acceptance.read`, `acceptance.manage` and `acceptance.comment` from
the client's roles (`AGENCY_ACCEPTANCE`), give the client `acceptance.clientTry` and `acceptance.sign` (the viewer only
`acceptance.clientRead`), keep `acceptance.manage` from the Designer (`DESIGNER_NOT_CODE`), and add `acceptance` to both
templates' default modules, with a core migration for the spaces made before (`0042_acceptance-in-spaces`). The groups'
lines and `Retours`, `Notes de version`, `Procès-verbal` are shown, not clickable, until their pages (KO-1004, KO-1007
to KO-1009); the overview page holds only its title and the campaign's line until KO-1004, so `FinRecette` stays pending
(its comparison moves to KO-1004). The `/dev/shell` demo opens the real window with `?open=acceptance`
(`&acceptance=open|notbuilt|none|loading|failed`); elsewhere the desktop keeps the stand-in's coming-up tile. The
client's `Vos essais` stays the `client-trials` coming-up app until KO-1005.

---

### KO-1002 · Propose and open campaign R-1: scenarios per criterion, Marie's trials, test version, commit

**Module** `acceptance`, `apps/api` (versions), `functional` · **Size** L · **Status** In review · **Depends on** KO-1001

**Screens**: `FinRecette` (what the campaign holds once open); no board draws the proposal: it is built with the app's
parts (title, card, tables) and checked by hand, like Tickets' "Découpage proposé".

**Why**: nobody writes ninety scenarios and twelve trials by hand; Koklo proposes them from what Marie signed, the team
adjusts, and Marie gets her trials in one click.

**To build**

- The proposal, pure and tested in the module's domain: from the signed snapshot (`functional.signedSpec` at the
  version: groups, features, criteria in order), one scenario per criterion (`TS-016-1`…), grouped by group in the
  spec's order; and Marie's trials (see Decisions): Koklo proposes them in `prepare` with `askKoklo` when the
  organization has an AI key (at most two per group, at most four steps, expected results taken from the criteria in
  plain words, the title in her words: "Payer l’acompte de 10 €", "Annuler et être remboursée"); the answer is checked
  (non-empty, 80 characters a title, at most two per group, each naming features of its group) and falls back on the
  rules. Without a key, one trial per group from its first feature.
- `acceptance.propose` (write, `acceptance.manage`, asks Koklo; the Kit reserves `<module>.propose` for
  `defineProposal`, so name it `acceptance.proposeCampaign` if it collides) stores the proposal; the page "Campagne
  proposée": heading "Recette de v0.1.0", the card "Koklo propose la campagne R-1" / "84 scénarios, un par critère, et
  12 essais pour Marie, deux par groupe au plus.", the trials' table ("Essai", "Groupe", "Durée"), each editable (title,
  steps, expected, minutes) or removable, "Ajouter un essai"; the test version (name and address taken from the
  Technical deliverable's environment that is neither development nor production, read through `ctx.call`, else typed),
  the note Marie reads on it ("comme le vrai site, mais rien n’y est payé pour de vrai"), the end date (a week by
  default), the repository and the commit (the latest run reported on the test environment, KO-1003, else typed: 7 to 40
  hexadecimal characters), and "Ouvrir la campagne R-1".
- `acceptance.open` (irreversible: it tells Marie; over MCP it waits for the person's confirmation) creates the
  campaign, its scenarios and trials in one transaction, numbers them (`R-1`, `E-01`…), calls `versions.markAcceptance`
  (new, `apps/api`, permission `versions.build`, three doors: `construction` → `acceptance`, so the badge reads "v0.1.0
  · en recette"), tells Marie (bell and email, "Votre site est prêt à essayer") and emits `acceptance.changed`. Refused
  while a ticket of the version is not done (`acceptance.error.notBuilt`, naming how many), when the version is not in
  construction, or when a campaign is already open (`acceptance.error.alreadyOpen`, 409).
- `acceptance.editTrial`, `acceptance.addTrial`, `acceptance.removeTrial` (write, `acceptance.manage`) change the trials
  during the campaign too; a trial Marie already played cannot be removed.
- The tickets' brief (`tickets.brief`) now names the criterion's tag: "9 scénarios, un par critère, étiquetés @TS-016-1,
  @TS-016-2…" (the scenarios line keeps the feature's tags for tickets written before).

**Acceptance criteria**

- Given v0.1.0 signed with 28 features and 84 criteria in 6 groups, when the proposal is made, then it holds 84
  scenarios `TS-001-1`… in the groups' order and at most 12 trials, at most two per group.
- Given the same signed version twice, then the scenarios are the same (only the trials' words may differ with Koklo).
- Given Koklo's model failing or no AI key, then the trials are made by the rules and the page says nothing is lost.
- Given "Ouvrir la campagne R-1", then R-1 exists on the commit given, v0.1.0 reads "en recette", Marie is told, and a
  second call is refused.
- Given an agent over MCP calling `acceptance_open`, then it waits for its person's confirmation in Koklo.

**States to cover**: proposing (skeleton rows), no AI key, error, no Technical deliverable (the address typed), tickets
still open, insufficient permissions, dark.

**Operations**: `acceptance.proposeCampaign` (write, `acceptance.manage`, asks Koklo), `acceptance.proposal` (read,
`acceptance.read`), `acceptance.open` (irreversible, `acceptance.manage`), `acceptance.addTrial`,
`acceptance.editTrial`, `acceptance.removeTrial` (write, `acceptance.manage`), `versions.markAcceptance` (write,
`versions.build`).

**Data**: `acceptance_scenarios`, `acceptance_trials` (migration); the proposal kept on `acceptance_campaigns` until
opened (or its own row, the ticket's choice).

**Out of scope**: scenarios from the Quality deliverable (sprint 15), a campaign for a version not built.

**Built** (in review): `acceptance.proposeCampaign`, `acceptance.proposal`, `acceptance.open`, `acceptance.addTrial`,
`editTrial`, `removeTrial` and `versions.markAcceptance` on the three doors; migration `0001_scenarios-and-trials`
(`acceptance_proposals`, `acceptance_scenarios`, `acceptance_trials`); the page `Campagne proposée` (card, rules'
notice, trials' table with the edit dialog and removal, the test version's form, the confirmation before opening), and
`tickets.brief` tagging each criterion `@TS-016-1`. Differences from the plan: the proposal is its own row
(`acceptance_proposals`, the ticket's choice), its trials rows linked to it, so the same trial operations edit them
before and after the opening (the opening links them to the campaign); proposing again replaces a proposal nobody
opened. The scenarios' ids are `TS-016-1` (the brief's tag without `@`). The window asks for the proposal by itself
when a manager opens the page on a built version without one. Marie's email goes to the client's joined people by
address (`projects.people` gives no user id), so it is written in the organization's language and carries no button to
`Vos essais` (KO-1051); her bell goes to whoever holds `acceptance.clientTry`. The commit is typed until KO-1003
reports runs. Nothing changed in `functional`: `functional.signedSpec` already gave what the proposal needs. With
`KOKLO_LLM=fake` no answer is recorded for the trials: the rules word them (KO-1052). `FinRecette` stays pending
(KO-1004).

---

### KO-1003 · Record the results: the CI's run on the staging commit, the scenarios the team plays

**Module** `acceptance`, `apps/cli`, `tickets` (shared counting) · **Size** M · **Status** In review · **Depends on**
KO-1002

**Screens**: `FinRecetteScenarios` (the results of one feature's scenarios).

**Why**: the CI plays every criterion that has a test on the very commit Marie tries, and the team knows what is left to
play by hand.

**To build**

- `acceptance.reportRun` (write, `acceptance.manage`; an agent token or the CI's token): the repository, the commit and
  the tests as a list (name, outcome, tags), the same input and counting as `tickets.reportTests` (`tagsOfTest`, moved
  to a shared place or exported by the tickets module; the criterion's tag `@TS-016-1` read besides the feature's).
  Stored in `acceptance_runs`; when the campaign is not frozen, the commit becomes the campaign's and the scenarios'
  results are recomputed: a scenario is `passed` when every test carrying its tag (or its feature's) passes, `failed`
  when one fails, `to_play` with no test (then `played_by` `team`). A run on another repository than the campaign's is
  refused. One event for the whole run.
- `koklo acceptance report --junit <file> [--project <id or name>] [--sha <commit>] [--repository <owner/name>]`
  (apps/cli): parses JUnit XML (test cases, failures, errors, skipped, the `@TS-…` tags of their names and properties)
  and calls `acceptance.reportRun` with `KOKLO_TOKEN` and `KOKLO_URL`. The same parser serves
  `koklo tickets report TK-110 --junit <file>`: this folds in KO-1288.
- `acceptance.recordResult` (write, `acceptance.manage`): the team marks a scenario it plays `passed` or `failed`, with
  a note (200 characters) required when it fails; a failed scenario opens a return "À classer" (KO-1007) naming it.
- A moved commit (see Decisions): trials and team results stay, except those whose features carry a defect ticket done
  since the commit they were played on, which go back to "À rejouer".
- The guide's CI step: the job that deploys the test environment runs the tests and `koklo acceptance report`.

**Acceptance criteria**

- Given a run of 120 tests on `a3f9c21`, 84 of them tagged with the campaign's criteria and all passing, then the 84
  scenarios read "Passe" and the campaign's commit is `a3f9c21`.
- Given a test tagged `@TS-016` only, then the six scenarios of F-016 follow its outcome.
- Given a scenario without test, then it reads "À jouer", played by "Équipe", and Karim marks it passed.
- Given a JUnit file with a failure on `@TS-041-2`, then that scenario fails and a return waits to be classified.
- Given a run after the report was sent, then it is kept, the campaign stays on its commit, and the report page says a
  newer commit was tried.

**States to cover**: no run yet ("La CI n’a encore rien rejoué sur l’environnement de recette."), run on another
repository, moved commit, insufficient permissions.

**Operations**: `acceptance.reportRun` (write, `acceptance.manage`), `acceptance.recordResult` (write,
`acceptance.manage`).

**Data**: `acceptance_runs` (migration).

**Out of scope**: reading GitHub's check runs as results (the CI reports them), test coverage.

**Built** (in review): `acceptance.reportRun` and `acceptance.recordResult` on the three doors, migration
`0002_runs-and-returns` (`acceptance_runs`, `acceptance_returns`), `koklo acceptance report --junit` and
`koklo tickets report TK-110 --junit` (KO-1288 folded in) over one JUnit parser in `apps/cli`, the guide's CI steps
(`docs/guides/agents-over-mcp.md`), and `acceptance.overview` giving the campaign's latest run (`run`) and its open
returns. Differences from the plan: the test's shape (`reportedTest`) and the tag reading (`scenarioTagsOf`, which keeps
a criterion's `@TS-016-1` whole, and `featureTagOf`) moved to `@koklo/kit`, so the tickets' counting (unchanged: a
criterion's tag counts as its feature's) and the acceptance's share them. `acceptance_returns` is created here, not
with KO-1006, because a failed scenario must open a return `À classer` (the CI's as well as the team's, one open return
per scenario): it holds the title, the words, who found it, the origin (`trial`, `scenario`, `review`: `scenario` is
new), the features it touches, the class and `closed_at`; Koklo's proposal, the ticket and the note to the client are
KO-1006 and KO-1007's columns. Before any run a scenario is nobody's yet: the team may record it (it becomes `team`), and
only a scenario a test carried in the latest run is refused to the team (`acceptance.error.playedByCi`). A moved commit
sends back to `À rejouer` the trials and team results of a feature whose defect return was closed since they were played
(returns close with their ticket in KO-1007, so this starts working then; it is unit-tested). After the report is sent a
run is kept and `overview.run` shows its newer commit, for the report page (KO-1009) to say so. The CI reports with a
person's agent token holding `acceptance.manage` (there is no CI token yet: KO-1053). `koklo tickets report` takes the
head commit as `--head`, like `koklo tickets screen push`, or `--sha`. Both commands exit 2 when a test or a scenario
fails.

---

### KO-1004 · Follow the campaign: overview, journeys by group, a group's checks, a feature's scenarios

**Module** `acceptance` · **Size** L · **Status** In review · **Depends on** KO-1003

**Screens**: `FinRecette`, `FinRecettePret` (the ready card), `FinRecetteParcours`, `FinRecetteScenarios`.

**Why**: the lead sees at once where the campaign stands, which journey fails and what is left to play.

**To build**

- The overview: title "Recette de v0.1.0", "Campagne R-1 sur l’environnement de recette · commit a3f9c21 · du 25 févr.
  au 3 mars"; the card that says what is left: "5 essais de Marie à faire, 1 anomalie bloquante ouverte" / "Le
  procès-verbal part chez Marie dès que les deux sont réglés." with "Voir les retours", or, once ready, "Tout est joué,
  aucune anomalie bloquante" / "Koklo a préparé le procès-verbal et les notes de version." with "Envoyer le
  procès-verbal à Marie" (KO-1009); the line "90 vérifications passées sur 96 · 1 échoue · 5 à jouer" and its bar (black
  while running, green when all pass); "Parcours": the table "Groupe", "Vérifications" ("39 sur 40"), "Joué par"
  ("Automatique et Marie", "Automatique", "Équipe et Marie"…), "État" ("Passé" green, "En cours", "Échec" red), "1–6 sur
  6" and the pager past 10. A check is a scenario or a trial of Marie (84 + 12 = 96).
- A group: breadcrumb "Campagne R-1 › Rappels", the back button, "Rappels", "9 sur 11 passent · Ce qui évite les
  rendez-vous oubliés." (the group's description), "Rechercher" (`/`); the table "Vérification", "Joué par", "Version",
  "Résultat": one row per feature ("Recevoir un rappel par SMS · 4 scénarios", "Automatique", "v0.1.0", "4 sur 4
  passent" green) and one per trial ("Essai de Marie : Recevoir le rappel la veille", "Marie", "Échoue · TK-115" red;
  "Essai de Marie : Ne plus recevoir de rappels", "À jouer"); 10 a page, "1–5 sur 5".
- A feature's scenarios: breadcrumb "Campagne R-1 › Paiement de l’acompte › F-016", "Payer un acompte", "F-016 · 6
  scénarios joués automatiquement le 25 févr. sur le commit a3f9c21"; the table "Scénario" (`TS-016-1`, monospace), "Ce
  qui est vérifié" (the criterion's text), "Résultat" ("Passe" green, "Échoue" red, "À jouer" with "Passé" / "Échoué"
  for the team on a scenario it plays); the footnote "Chaque scénario porte l’étiquette de son critère dans les tests.
  La CI les rejoue à chaque mise en ligne sur l’environnement de recette.".
- A trial's row opens the trial's page (KO-1006); the pages follow `acceptance.changed` (KO-1280: only Acceptance's
  queries read again).

**Acceptance criteria**

- Given 90 checks passed out of 96, 1 failing and 5 to play, then the overview reads "90 vérifications passées sur 96 ·
  1 échoue · 5 à jouer" and Rappels reads "Échec".
- Given every check passed and no blocking defect, then the card reads "Tout est joué, aucune anomalie bloquante" with
  "Envoyer le procès-verbal à Marie".
- Given Rappels, then its five rows show three features with their scenarios passed and two trials of Marie, one failing
  with its ticket.
- Given F-016, then its six scenarios show with the criteria's texts as signed.

**States to cover**: no run yet, nothing failing, loading, error, dark, phone (tables become rows).

**Operations**: `acceptance.group` (read, `acceptance.read`), `acceptance.feature` (read, `acceptance.read`),
`acceptance.search` (read, `defineSearch`, also search ⌘K).

**Data**: none new.

**Out of scope**: history of earlier runs (the latest per commit only), charts.

**Built** (in review): `acceptance.group`, `acceptance.feature` and `acceptance.search` (groups, features, scenarios and
trials, also in ⌘K) on the three doors; the overview page (title, campaign line, the card of what is left or the ready
card, the checks' line and bar, `Parcours`), a group's page (`/group/$group`, with `Rechercher` and `/`) and a feature's
scenarios (`/feature/$feature`, `Passé` / `Échoué` for the team, a reason asked for `Échoué`), the sidebar's groups
opening their page; `/dev/shell` demos `?open=acceptance&acceptance=open|ready|group|feature`; the four boards
compared and passing. Differences from the plan: `acceptance.overview` now also gives `totals` (passed, failed, to play over every
check, trials included), `allPlayed`, the open and blocking returns (read from `acceptance_returns`, created in
KO-1003) and the client's name; the campaign keeps each group's features (`CampaignGroup.features`, in the campaign's
json, no migration) at opening so a group's page lists them without reading the tickets again. "Voir les retours" and
"Envoyer le procès-verbal à Marie" show disabled until their pages (KO-1007, KO-1009: drifts declared on the boards),
and the ready card's lead ("Koklo a préparé le procès-verbal et les notes de version.") is the board's words though the
notes are KO-1008's. A trial's row opens nothing until the trial's page (KO-1006), and its result reads "Échoue" without
`· TK-115` until returns carry their ticket (KO-1006, KO-1007). A group's pager shows even on one page, as on its board;
the overview shows `1–6 sur 6` alone until past 10. The feature's table spans the window where the board draws it 960 px
wide (reported). "À jouer" is muted, as on `FinRecetteParcours`.

---

### KO-1005 · Let Marie play her trials in "Vos essais": overview, a group, a trial, "Ça marche"

**Module** `acceptance` (client app), `apps/web` · **Size** L · **Status** In review · **Depends on** KO-1002

**Screens**: `FinMarieEssaisAccueil`, `FinMarieEssaisGroupe`, `FinMarieEssai`.

**Why**: Marie tries her site on the test version, a few minutes at a time, in her words, and says what she saw.

**To build**

- The client app "Vos essais" / "Sur la version de test", the client view of the acceptance module (`client`, permission
  `acceptance.clientRead`, stage `acceptance`, `dynamicSidebar`); it takes the place of `client-trials`, the coming-up
  app of `apps/web/src/os/client-modules.ts` (rename or remove it so the module's view replaces it). Sidebar "Vue
  d’ensemble", then "Ce que fera votre site" with each group and "1 sur 2" (trials played out of total).
- The overview: "Vos essais", "Sur la version de test, jusqu’au 3 mars · 7 essais faits sur 12"; the card "La version de
  test" / "recette.salon-lumiere.fr · comme le vrai site, mais rien n’y est payé pour de vrai" (the campaign's address
  and note) with "Ouvrir" (a new tab); "Ce que fera votre site": the table "Groupe", "Essais" ("1 sur 2 faits"), "État"
  ("Fait" green, "À faire", "Retour envoyé" blue); "1–6 sur 6".
- A group: breadcrumb "Vos essais › Paiement de l’acompte", back, "Paiement de l’acompte", "1 sur 2 faits · L’acompte de
  10 €, le reçu et le remboursement." (the group's summary as she read it); the table "Essai" (title, "Environ 3
  minutes"), "État" ("Ça marche · idée envoyée", "À faire", "Retour envoyé", "À rejouer"); 10 a page.
- A trial: breadcrumb "Vos essais › Paiement de l’acompte › Annuler et être remboursée", back, "2 sur 2 dans Paiement de
  l’acompte · À faire" with previous and next, the title, "Environ 3 minutes, sur la version de test", "Comment faire"
  (numbered steps: "Ouvrez la version de test : recette.salon-lumiere.fr.", "Annulez depuis l’e-mail de confirmation,
  plus de 24 h avant.", "Regardez si tout se passe comme écrit ci-dessous."), "Ce qui doit se passer" (checked lines:
  "Le rendez-vous est annulé et le créneau se libère.", "Un e-mail confirme le remboursement des 10 €."), "Ça marche",
  "Ça ne marche pas" (KO-1006) and "Un mot pas clair ?" (Koklo explains, as on her other pages).
- `acceptance.trials` (read, `acceptance.clientRead`): her campaign's trials by group with their state, never a
  scenario, a ticket, a person of the team or a commit. `acceptance.markWorks` (write, `acceptance.clientTry`,
  `humanOnly`: it is her own answer, so no agent gives it, not even hers) records "Ça marche" with the commit it was
  played on; it can be changed to "Ça ne marche pas" until the report is sent.
- Her trial whose return was classified as a change request reads "Ça marche · idée envoyée" (the site works as signed,
  her idea went to the next version); the team's view still shows what she answered (board FinRecetteClasser). The
  boards differ on this, the rule is this decision.

**Acceptance criteria**

- Given 7 trials played out of 12, then the overview reads "7 essais faits sur 12" and Rappels reads "Retour envoyé".
- Given "Ça marche" on "Annuler et être remboursée", then it reads "Ça marche" in its group, the team's overview counts
  one more check passed, without reloading.
- Given Marie, then `acceptance.overview` and `acceptance.group` are refused; given a team member, then
  `acceptance.trials` answers only through the client preview (`clientOnly`).
- Given an agent token of Marie's, then `acceptance.markWorks` is refused (`kit.error.humanOnly`).

**States to cover**: no campaign yet (the coming-up screen stays), all done (KO-1010), trial to replay, loading, error,
dark, phone.

**Operations**: `acceptance.trials` (read, `acceptance.clientRead`), `acceptance.markWorks` (write,
`acceptance.clientTry`, `humanOnly`).

**Data**: `acceptance_trials` (state, played at, commit).

**Out of scope**: her returns (KO-1006), the signature (KO-1010).

**Built** (in review): `acceptance.trials` and `acceptance.markWorks` on the three doors (`markWorks` human-only:
refused to any agent token, hers included, and absent from MCP), and the module's client view `Vos essais` (stage
`acceptance`, routes `/`, `/group/$group`, `/group/$group/$trial`, the groups and their trials played in the sidebar):
the overview, a group's trials and a trial with its previous and next (keys k and j), `Ça marche`, and
`Un mot pas clair ?` opening Koklo. The client desktop's coming-up app `client-trials` is renamed `acceptance`, so the
module's view takes its place once the module is on in her space and the coming-up screen stays before the acceptance
stage; with a version in acceptance but no campaign yet, her window says her trials are coming.
`/dev/shell?who=marie&stage=recette&open=acceptance` demos it; `FinMarieEssaisAccueil`, `FinMarieEssaisGroupe`,
`FinMarieEssai` and `FinMarieEssaisSombre` are compared and pass. Differences from the plan: her operations read and
write the campaign's rows across the spaces (`ctx.db.unscoped()`, naming the organization and the project of the call),
since the campaign lives in the project's space, which hers do not include (as `tickets.progress`); her campaign is the
latest of the version she follows (`ctx.spec.versions()`), and a trial is named by its place in its group in her
addresses (`/group/acompte/2`), by its key (`E-06`) in `acceptance.markWorks`. "Faits" counts the trials she played (it
works, her idea or her return was sent), so Rappels reads `1 sur 2 faits` and `Retour envoyé`, as on the board; a group
is `Fait` once all its trials are played and none waits on a return. `Ça marche · idée envoyée` comes from her latest
return's class (`change`), which KO-1006 reads in; until then it shows only in the demo. `Ça marche` may be given again
on a trial she returned (it replaces her state, not her return). `Ça ne marche pas` shows disabled until its dialog
(KO-1006, a drift on `FinMarieEssai`); her badge reads `à essayer` without the version and the overview's range sits 3
px off the board's under the shared Table (drifts KO-306 and KO-1300, as on her `Avancement`). No follow-up.

---

### KO-1006 · "Ça ne marche pas": Marie's return, the team's view of her trial, the answer she reads

**Module** `acceptance` · **Size** M · **Status** In review · **Depends on** KO-1005, KO-1004

**Screens**: `FinMarieEssaiRetour`, `FinMarieEssaiReponse`, `FinRecetteAnomalie`.

**Why**: Marie says in one sentence what went wrong, the team sees it on her trial at once, and she knows what happens
next.

**To build**

- The dialog "Ça ne marche pas" / the trial's title, "Dites ce que vous avez vu", the text (2000 characters), "Ajouter
  une capture d’écran" (PNG or JPEG, 2 MB), "L’équipe d’Atelier Lumière reçoit votre message et vous répond ici.",
  "Annuler" / "Envoyer à l’équipe". `acceptance.sendReturn` (irreversible: it tells the team; `acceptance.clientTry`,
  `humanOnly`) creates the return "À classer" (origin: the trial), marks the trial "Retour envoyé", tells the team
  (bell, "Marie a envoyé un retour sur E-07") and emits `acceptance.changed`.
- Her trial after sending: the box "Vous avez écrit : « Le rappel est arrivé à 17 h, pas à 18 h. »" and the answer that
  follows the classification: "L’équipe corrige. Vous pourrez réessayer dès que ce sera fait." (a defect), "C’est noté
  pour la version suivante. Votre site peut être mis en ligne sans." (a change request), "L’équipe regarde votre
  message." (not classified yet), with the team's note when it wrote one; once the defect's ticket is done, the trial
  reads "À rejouer" and "Corrigé : vous pouvez réessayer.".
- The team's view of a trial (from a group, the Retours or a link): breadcrumb "Campagne R-1 › Rappels › E-07", back,
  "Essai de Marie : Recevoir le rappel la veille", "E-07 · Rappels · joué par Marie le 27 févr."; the card with her
  avatar "Marie a répondu « Ça ne marche pas » et a écrit :" and her words (and her capture); the classification's
  banner (KO-1007: "Anomalie bloquante · TK-115, Moussa, en cours" / "Le rappel doit partir à 18 h : c’est un critère
  validé de la version. La mise en ligne attend la correction.", red with the bug glyph), else the classifying card; "Ce
  qui doit se passer" with its lines.
- `acceptance.trial` (read, `acceptance.read`): the trial, its answer, its return and classification.

**Acceptance criteria**

- Given Marie sends "Le rappel est arrivé à 17 h, pas à 18 h." on E-07, then Awa's Retours lists it "À classer", her
  bell says so, and E-07 reads "Retour envoyé" for Marie.
- Given the return classified as a blocking defect, then Marie reads "L’équipe corrige…" and, once TK-115 is done, "À
  rejouer".
- Given a capture of 3 MB, then it is refused with the limit.
- Given Marie's agent, then `acceptance.sendReturn` is refused.

**States to cover**: not classified yet, defect, change request, fixed (to replay), capture refused, sending failed (her
text kept), dark, phone.

**Operations**: `acceptance.sendReturn` (irreversible, `acceptance.clientTry`, `humanOnly`), `acceptance.trial` (read,
`acceptance.read`).

**Data**: `acceptance_returns`, `acceptance_attachments` (migration).

**Out of scope**: classifying (KO-1007), a conversation of several messages (she writes again on a new return).

**Built** (in review): `acceptance.sendReturn` (irreversible, `acceptance.clientTry`, human-only: refused to any agent
token, hers included, and absent from MCP) and `acceptance.trial` (read, `acceptance.read`) on the three doors,
migration `0003_returns-from-the-client` (`acceptance_attachments`: the return, PNG or JPEG, its base64; and
`acceptance_returns.client_note`, the team's note to her, written by KO-1007). Her return lands in the campaign's space
"À classer" with its trial, features and finder; the trial reads "Retour envoyé" on the campaign's commit; the team's
bell says "Marie a envoyé un retour sur E-07" and opens `/trial/E-07`; one `acceptance.changed`. Her window: the dialog
"Ça ne marche pas" (words up to 2000 characters, "Ajouter une capture d’écran" checked before sending, her words kept
and the reason said when sending fails or is refused), then the blue box "Vous avez écrit : « … »" with the answer that
follows the class (looking, fixing, next version, fixed once the ticket is done or the trial is back to replay) and the
team's note. `acceptance.trials` now gives each trial its `answer` and the agency's name, and `Ça marche · idée envoyée`
from her latest return's class. The team's page `/trial/$trial` (from a group's trial row or the bell): the breadcrumb,
"Essai de Marie : …", "E-07 · Rappels · joué par Marie le 27 févr.", her answer with her initials, words and capture,
the class's banner, and "Ce qui doit se passer".
`/dev/shell?who=marie&stage=recette&open=acceptance&at=/group/rappels/1` and
`/dev/shell?open=acceptance&acceptance=trial` demo them; `FinMarieEssaiRetour`, `FinMarieEssaiReponse` and
`FinRecetteAnomalie` are compared and pass, and `FinMarieEssai`'s buttons are compared now (no drift left). Differences
from the plan: a capture is read up to twice its limit so that a 3 MB one is refused with the limit in her words
(`acceptance.error.captureTooLarge`, "2 Mo"), larger ones as an invalid input; its type is checked from its first bytes,
not only its name. The banner says the class and why it blocks or not; its ticket, who fixes it and Koklo's reason are
KO-1007's (FinRecetteAnomalie's banner region is a drift until then). Before any class, the team's page shows "À
classer" in the banner, the classifying card being KO-1007's. No follow-up.

---

### KO-1007 · Classify a return: Koklo proposes, a defect becomes a ticket, a change request the next version

**Module** `acceptance`, `tickets`, `functional` · **Size** L · **Status** In review · **Depends on** KO-1006

**Screens**: `FinRecetteRetours`, `FinRecetteClasser`, `FinRecetteAnomalie` (the banner).

**Why**: a return is either something to fix in this version or something to add in the next one; deciding quickly and
right is what keeps the going-live date.

**To build**

- "Retours": title "Retours", "Une anomalie se corrige dans cette version. Une demande de changement part dans la
  suivante.", "Rechercher"; the table "Retour" (title), "Type" (chips "Anomalie bloquante" red, "Anomalie mineure" grey,
  "Demande de changement" violet, "À classer" amber), "Trouvé par" ("Marie · essai E-07", "Léa · relecture des écrans"),
  "Suite" ("TK-115 · Moussa · en cours", "TK-116 corrigé le 27 févr.", "Koklo propose : demande de changement", "Dans
  v0.2.0"); "1–3 sur 3" and the pager past 10. The sidebar's count says the returns open (to classify, or a defect whose
  ticket is not done).
- "Ajouter un retour" (`acceptance.addReturn`, `acceptance.comment`): a member of the team records what she found
  (title, words, the group), origin `review`.
- Classifying (board FinRecetteClasser): the return's page shows her words, then the violet card "Koklo propose :
  demande de changement" / "Choisir le montant de l’acompte n’était pas dans la version validée. Ce n’est pas un
  problème du site : l’envie part dans v0.2.0 sans bloquer la mise en ligne." (Koklo's proposal, computed once in
  `prepare` with `askKoklo` from her words, the trial's features and criteria; without a key, no proposal and the card
  reads "À classer"), the segment "Anomalie bloquante" / "Anomalie mineure" / "Demande de changement" (Koklo's choice
  preselected) and the button that follows the choice: "Créer le ticket" for a defect, "Mettre dans v0.2.0" for a change
  (the next unsigned version; "Mettre dans Plus tard" without one); an optional note to Marie.
- `acceptance.classify` (write, `acceptance.manage`): a defect calls `tickets.createDefect` (new, `tickets.manage`,
  three doors) which adds a ticket to the version's last sprint (`TK-115`, the next number, titled after the return,
  `defect` blocking or minor, carrying the trial's features, state "À faire"), so the Tickets app shows it, with the
  line "Anomalie de recette" on its card and first in "À regarder maintenant" when blocking; a change calls
  `functional.planRequest` (new, `functional.write`, three doors) which plans it in the target version as the Functional
  spec plans an answered change (`planIn` of `functional.answerChange`), marked "demandée par Marie pendant ses essais".
  A classification can change while its ticket is not started; the log says who classified what.
- A return closes when its ticket is done (KO-1003 then replays the trial); a blocking defect keeps the report not
  ready.

**Acceptance criteria**

- Given E-05's return and an AI key, then Koklo proposes "Demande de changement" with its reason, and "Mettre dans
  v0.2.0" plans it in v0.2.0, where Versions lists it as asked by Marie.
- Given E-07's return classified "Anomalie bloquante", then TK-115 exists in the last sprint, blocking, and the report
  reads "TK-115 en cours".
- Given TK-115 moved to "Terminé", then the return reads "TK-115 corrigé le …" and E-07 reads "À rejouer" for Marie.
- Given no AI key, then the card reads "À classer" and the team classifies all the same.
- Given a Designer, then she adds a return but cannot classify it.

**States to cover**: no return ("Aucun retour pour l’instant."), proposing, no AI key, no next version, search without
result, loading, error, insufficient permissions, dark, phone.

**Operations**: `acceptance.returns` (read, `acceptance.read`), `acceptance.return` (read), `acceptance.addReturn`
(write, `acceptance.comment`), `acceptance.proposeClass` (write, `acceptance.manage`, asks Koklo), `acceptance.classify`
(write, `acceptance.manage`), `tickets.createDefect` (write, `tickets.manage`), `functional.planRequest` (write,
`functional.write`).

**Data**: `acceptance_returns` (class, proposal, ticket, planned version); `tickets_tickets` + `defect`, `return_id`
(migration).

**Out of scope**: splitting a return into several tickets (the team writes the second ticket), estimating the fix.

**Built** (in review): `acceptance.returns`, `acceptance.return`, `acceptance.addReturn`, `acceptance.proposeClass`
(asks Koklo) and `acceptance.classify` on the three doors, with `tickets.createDefect`, `tickets.defects` (read, what
the returns show of their tickets) and `functional.planRequest`; migrations `acceptance 0004_classified-returns`
(the return's group, Koklo's proposal, ticket, planned version, who classified it; the group filled in for the returns
already there), `tickets 0004_acceptance-defects` (`defect`, `return_id`) and `functional
0006_acceptance-change-requests` (`origin` of a change request: `validation` or `acceptance`). The pages `/returns`
(FinRecetteRetours, the sidebar's `Retours` now opens it), a trial opened from them (`/trial/E-05?from=returns`, trail
`Retours › E-05`, FinRecetteClasser) and a return found in review (`/return/$id`); the class's banner now names the
ticket, who holds it and its state, with Koklo's reason when the team followed it (FinRecetteAnomalie's banner is
compared, no KO-1007 drift left). In Tickets, a defect's card reads "Anomalie de recette" and a blocking one comes first
in "À regarder maintenant". `&acceptance=returns` and `&acceptance=classify` demo the boards; the three boards are
compared and pass. `KOKLO_LLM=fake` now answers a return's class (a wish is a change request, a time or amount that
differs blocks, else minor) and the trials (one per group from its first feature; KO-1052's salon trials stay to do).
Differences from the plan: a return closes when its ticket is done through the event `tickets.defectChanged` (the board
move and the merged pull request both emit it) and the subscription `acceptance.close-fixed-return`, run by the worker,
so it is asynchronous; the ticket done puts her trial back to "À rejouer" at once. A class changes only between the two
defects while the ticket is to do; a defect with a ticket never becomes a change request and a planned change stays
planned (`acceptance.error.classLocked`), withdrawing them is KO-1054. A change request always becomes a new feature of
the return's group, as an answered request of origin `acceptance` with the note as its answer, so Versions lists it as
asked by Marie; showing "pendant ses essais" there is KO-1055. Koklo is asked once, when the return's page first opens.
The note to Marie sits behind a round button in Koklo's card (a declared difference on FinRecetteClasser), and "Ajouter
un retour" sits under the table, where the board draws nothing. Follow-ups: KO-1054, KO-1055.

---

### KO-1008 · Let Koklo write the release notes, without jargon

**Module** `acceptance` · **Size** M · **Status** In review · **Depends on** KO-1007

**Screens**: `FinRecetteNotes`.

**Why**: Marie and her team read what the version does in their words, and the same text goes with the report and,
later, on her site's page.

**To build**

- The page: title "Notes de version 0.1.0", "Écrites par Koklo, sans jargon, pour Marie et l’équipe du salon",
  "Modifier"; one row per group ("Prestations" / "Vos clientes voient toutes vos prestations, avec leur durée et leur
  prix."; "Paiement de l’acompte" / "Un acompte de 10 € confirme le rendez-vous. Il est remboursé si elles annulent plus
  de 24 h avant.") and "Pour la suite" ("Choisir le montant de l’acompte, la fidélité et le prénom dans le SMS arrivent
  dans la version 0.2.0.", from the change requests planned and the next version's features); the footnote "Elles
  partent avec le procès-verbal, puis s’affichent dans Votre site après la mise en ligne.".
- `acceptance.writeNotes` (write, `acceptance.manage`, asks Koklo): one sentence per group, in the client's language,
  from the signed features and criteria (never a ticket, a commit, a tool or a feature number), checked (one per group,
  200 characters at most, no `F-`, `TK-`, `@TS-`) and by the rules without a key (the groups' summaries as she read
  them). Written when the campaign opens, rewritten on request ("Réécrire"); "Modifier" edits the lines by hand
  (`acceptance.editNotes`), and Koklo then never rewrites them without being asked.
- `acceptance.notes` (read, `acceptance.read`; `acceptance.clientNotes` for Marie, `acceptance.clientRead`): Delivery
  (sprint 11) reads them for "Votre site".

**Acceptance criteria**

- Given six groups, then the notes hold six lines and "Pour la suite", with no feature number or technical word.
- Given Koklo answering "F-016 permet…", then the line is refused and the rules write it.
- Given Awa's edit, then the notes read "Écrites par Koklo, revues par Awa" and a new campaign keeps her words unless
  rewritten.

**States to cover**: writing (skeleton rows), no AI key, nothing for later (no "Pour la suite"), loading, error, dark.

**Operations**: `acceptance.writeNotes` (write, `acceptance.manage`, asks Koklo), `acceptance.editNotes` (write,
`acceptance.manage`), `acceptance.notes` (read, `acceptance.read`), `acceptance.clientNotes` (read,
`acceptance.clientRead`).

**Data**: `acceptance_release_notes` (migration).

**Out of scope**: publishing them on GitHub's release (Delivery), a changelog for developers (release-please writes it).

**Built** (in review): `acceptance.writeNotes` (asks Koklo), `acceptance.editNotes`, `acceptance.notes` and
`acceptance.clientNotes` on the three doors, migration `0005_release-notes` (`acceptance_release_notes`: the campaign,
one line per group, whom they are for, `Pour la suite` and the version it names, `written_by` `koklo` | `rules` |
`team`, edited by and at; the editor is exported and erased with her). The page `/notes` (FinRecetteNotes, the
sidebar's `Notes de version` now opens it): the title, who wrote them for whom, `Modifier`, one row per group and
`Pour la suite`, the footnote; skeleton rows while Koklo writes, `Modifier` edits every line and `Pour la suite` by hand
with `Réécrire avec Koklo` beside `Enregistrer` and `Annuler`. Each Koklo line is checked (one per group, 200
characters, no `F-`, `TK-`, `TS-` or `@TS-` number); a line that fails, and every line without AI, is the group's
description as Marie signed it, its title without one. `Pour la suite` is composed in the client's language from the
change requests planned from her returns in the next version, then that version's new features (`functional.diff`),
five at most; no next version or nothing in it, no row. `&acceptance=notes` demos the board; FinRecetteNotes is
compared and passes. `KOKLO_LLM=fake` answers the notes (each group's description, for "Marie et son équipe").
Differences from the plan: the notes are written the first time the team opens their page (or when KO-1009 asks), not
when the campaign opens, since `acceptance.open` would otherwise wait for the model; a member without
`acceptance.manage` (the Designer) who opens the page first sees "Pas encore de notes de version". Whom they are for
("Marie et l’équipe du salon") is Koklo's words, checked like a line, else "Marie et son équipe", because the client's
trade is known to no module. Marie reads them (`acceptance.clientNotes`) only once the report was sent to her, since
they go with it; they freeze at the same moment (`acceptance.error.notesFrozen`). A team member's line is limited to 200
characters too. No follow-up.

---

### KO-1009 · Prepare the acceptance report and send it to Marie when it is ready

**Module** `acceptance` · **Size** M · **Status** In review · **Depends on** KO-1007, KO-1008

**Screens**: `FinRecettePVPasPret`, `FinRecettePret` (the send button).

**Why**: the team sees exactly what stops the report, and Marie receives it only when there is nothing left to fix.

**To build**

- The page "Procès-verbal de recette", "Prêt quand les essais de Marie sont faits et qu’aucune anomalie bloquante n’est
  ouverte"; the card "Ce que Marie signe", "Portail de réservation · version 0.1.0", rows "Ce qui a été essayé" ("La
  version 0.1.0 du portail, sur la version de test, du 25 févr. au 3 mars"), "Résultat" ("90 vérifications passées sur
  96 pour l’instant"), "Retours" ("1 problème à corriger, 1 corrigé, 1 demande"), "Signature" ("Marie Lefèvre, Salon
  Lumière": the client's name and her organization; the board's "gérante du Salon Lumière" needs a job title no profile
  holds, follow-up KO-1050); the four conditions with a clock or a green check and their value: "Les 12 essais de Marie
  sont faits" ("7 sur 12"), "Aucune anomalie bloquante ouverte" ("TK-115 en cours"), "Les vérifications automatiques
  passent" ("84 sur 84"), "Les notes de version sont prêtes" ("Écrites par Koklo"); the footnote "Pour l’équipe : la
  signature est liée au commit a3f9c21 et passe au vert le contrôle koklo/version de la pull request de mise en ligne."
  with "Voir les retours" (not ready) or "Envoyer le procès-verbal à Marie" (ready).
- The readiness, pure in the domain (`reportReadiness`): the four conditions on the campaign's commit (see Decisions), a
  scenario the team plays counting with the automatic ones.
- `acceptance.sendReport` (irreversible, `acceptance.manage`; over MCP it waits for the person's confirmation): refused
  while not ready (`acceptance.error.notReady`, naming the first condition missing); freezes the campaign on its commit,
  stores the report's content and its fingerprint, tells Marie (bell, email "Votre procès-verbal est prêt à signer") and
  her desktop's "Ce qui attend votre avis". `acceptance.withdrawReport` (write) takes it back before she signs (a newer
  commit to try, a late defect).

**Acceptance criteria**

- Given 7 trials out of 12 and TK-115 open, then two conditions wait, the footnote names the commit and "Envoyer le
  procès-verbal à Marie" is not offered (and refused over MCP).
- Given everything played and passing and no blocking defect, then the report is sent, the campaign is frozen on
  `a3f9c21`, and Marie is told.
- Given a minor defect still open, then the report is ready all the same, and its "Retours" row names it.
- Given the report withdrawn, then Marie's signature is no longer offered and the campaign follows the commits again.

**States to cover**: not ready, ready, sent (waiting for Marie), withdrawn, newer commit tried, loading, error, dark.

**Operations**: `acceptance.report` (read, `acceptance.read`), `acceptance.sendReport` (irreversible,
`acceptance.manage`), `acceptance.withdrawReport` (write, `acceptance.manage`).

**Data**: `acceptance_reports` (migration).

**Out of scope**: her signature (KO-1010), a PDF of the report.

**Built** (in review): `acceptance.report`, `acceptance.sendReport` (irreversible: over MCP it waits for its person's
confirmation) and `acceptance.withdrawReport` on the three doors, migration `0006_acceptance-reports`
(`acceptance_reports`: the campaign and its round `number`, the commit, the content she reads and its SHA-256
`fingerprint` over a key-sorted JSON, sent by and at, `withdrawn_at`, and the columns of her decision that KO-1010
fills; the sender is exported and erased with her). `reportReadiness` holds the four conditions in the domain; the page
`/report` (FinRecettePVPasPret, the sidebar's `Procès-verbal` now opens it and reads `pas prêt`, `prêt`, `envoyé` or
`signé`): `Ce que Marie signe` with the product and version, the four rows, the four conditions with a clock or a green
check and their value, the footnote naming the commit, `Voir les retours` while not ready, `Envoyer le procès-verbal à
Marie` once ready; sent, when it left and `Reprendre le procès-verbal`, with the newer commit the CI played since. On the
overview, `Envoyer le procès-verbal à Marie` now opens the report and `Voir les retours` the returns
(FinRecettePret's button is compared, no KO-1009 drift left). Sending freezes the campaign (`sent`), tells her in the
bell (path `/` of `Vos essais`) and by email ("Votre procès-verbal est prêt à signer"), and puts "Votre procès-verbal est
prêt à signer" on her desktop's card (an `attention` of her client view, read from `acceptance.trials`). `&acceptance=report`
demos the board; FinRecettePVPasPret is compared and passes. Differences from the plan: a return nobody classified yet
keeps the report not ready too (it may be a blocking defect: "1 retour à classer" on the second condition); the
checks' condition counts the scenarios (the CI's and the team's), while the card's `Résultat` counts every check,
trials included, as the board's "90 sur 96" and "84 sur 84" do. Withdrawing takes the latest run the CI reported
meanwhile at once (the run's application moved to `takeRun`), rather than waiting for the next one. The row `Ce qui a été
essayé` reads "La version 0.1.0, sur la version de test, du … au …": the board's "du portail" names the product in
words no module holds (a drift on the board), and `Signature` is the KO-1050 drift the plan names. The overview computes
readiness from what it already reads plus the notes' row, with no call to Tickets. No follow-up.

---

### KO-1010 · Let only Marie sign the acceptance report: without reserve, with reserves, or not yet

**Module** `acceptance`, `apps/api` (versions), `core/mail` · **Size** L · **Status** In review · **Depends on** KO-1009

**Screens**: `FinMarieEssaisFaits`, `FinMariePVSigner`, `FinMariePVSigne`, `FinRecetteSigne`.

**Why**: Marie decides whether her site goes live; nobody else can say yes for her, and her yes is on the exact version
she tried.

**To build**

- Her overview once everything is played: the green card "Tous vos essais sont faits" / "Signez le procès-verbal : votre
  site pourra être mis en ligne." with "Signer le procès-verbal" (only once the report was sent; before that "Vos essais
  sont faits. L’équipe prépare le procès-verbal.").
- The dialog "Signer le procès-verbal" / "Portail de réservation · version 0.1.0", the table "Vos essais" ("12 faits, du
  25 févr. au 3 mars"), "Ce qui a été corrigé" ("Le rappel part bien la veille à 18 h", from the defects fixed in her
  words), "Pour la suite" ("Choisir le montant de l’acompte, dans la version 0.2.0"); "Votre décision": "Je valide la
  version, elle peut être mise en ligne", "Je valide, avec des réserves à corriger après", "Je ne valide pas encore"
  (the last two ask her words); "Pas encore" / "Signer".
- `acceptance.sign` (irreversible, `acceptance.sign`, client only, `humanOnly`: refused to any agent on every door and
  left out of MCP's `tools/list`): checks the report is the one sent and unchanged (its fingerprint), records her
  decision with the commit. Without reserve or with reserves: the campaign is `signed`, `versions.markAccepted` (new,
  `apps/api`, platform only through `ctx.call`: sets `accepted_at` and `accepted_commit`) makes the badge read "v0.1.0 ·
  recette signée" (hers "v0.1.0 · bientôt en ligne"), her reserves become minor defects (KO-1007's
  `tickets.createDefect`), the check run is queued (KO-1011), the team is told, a copy of the report leaves by email to
  Marie and to the project's Owner (`core/mail`, in each reader's language). Not yet: the campaign is `refused`, her
  words become a return to classify, and the next `acceptance.sendReport` opens R-2 on the same version (same scenarios
  and trials, results kept).
- Her thanks page: breadcrumb "Vos essais › Procès-verbal", the seal, "Merci Marie, votre site peut être mis en ligne",
  "L’équipe le met en ligne sur reserver.salon-lumiere.fr. Vous serez prévenue, et une copie du procès-verbal part par
  e-mail." (the production address from the Technical deliverable; the board's date "le 4 mars" comes with Delivery,
  sprint 11: a drift until then), "Retour au bureau".
- The team's report once signed: "Signé le 3 mars", "Résultat" "Les 96 vérifications passent, dont les 12 essais de
  Marie", "Retours" "2 problèmes corrigés, 1 demande gardée pour la version 0.2.0", "Signature" "Signé par Marie Lefèvre
  le 3 mars, sans réserve" ("avec des réserves" and her words otherwise), the four conditions green ("TK-115 corrigé"),
  and "Ouvrir Livraison" (Delivery's coming-up app until sprint 11); the sidebar reads "signé".

**Acceptance criteria**

- Given the report sent, when Marie chooses "Je valide la version, elle peut être mise en ligne" and signs, then the
  campaign is signed on `a3f9c21`, the badge reads "recette signée", and an email copy is queued.
- Given an Owner's agent, or Marie's, calling `acceptance_sign`, then it is refused with `kit.error.humanOnly` and
  `tools/list` does not offer it; given Awa on the screen, then it is refused (`acceptance.sign` is the client's).
- Given "Je valide, avec des réserves à corriger après" and two reserves, then two minor defects exist and the version
  may go live.
- Given "Je ne valide pas encore" with her words, then a return waits to be classified and the next sending is R-2.
- Given the report withdrawn while her dialog is open, then her signature is refused and she reads why.

**States to cover**: not sent yet, signing, signed without reserve, with reserves, refused, report changed meanwhile,
email server down (the signature stands, the email is retried), dark, phone.

**Operations**: `acceptance.clientReport` (read, `acceptance.clientRead`), `acceptance.sign` (irreversible,
`acceptance.sign`, `humanOnly`), `versions.markAccepted` (write, platform).

**Data**: `acceptance_reports` (decision, signature); `project_versions` + `accepted_at`, `accepted_commit` (migration).

**Out of scope**: an electronic signature with legal proof beyond Koklo's record (a later decision with Jo), going live
(Delivery).

**Built** (in review): `acceptance.clientReport` (her report as it was sent, without its commit, with where the site
goes live; null before it is sent, once withdrawn and after she declined it), `acceptance.sign` (irreversible,
`acceptance.sign`, `humanOnly`: refused to any agent token on every door, not on MCP; the fingerprint she read, her
decision and her words) and `versions.markAccepted` (platform, `humanOnly`, write: `accepted_at` and `accepted_commit` on
`project_versions`, migration 0043; idempotent for the same commit). `acceptance_reports` gains `copy_to` (the Owners
when it was sent, migration 0007), and the report's content now holds the production address (from the Technical
deliverable) and the one version the change requests went to. Accepted, with or without reserves: the campaign is
`signed`, the version accepted on the report's commit, the team told (bell, `/report`), and a notice copy queued by
email to her and to the Owners (`ctx.mail`, retried when the server is down; each in their language). With reserves:
each line of her words (ten at most) becomes a minor return; the Tickets module makes their tickets on the new event
`acceptance.reservesSigned` (subscription `tickets.ticket-reserves`, reusing `tickets.createDefect`'s code) and tells
back each ticket through `tickets.defectChanged`, which now writes the ticket on its return. Not yet: her words become a
return to classify. Her side: the green card `Tous vos essais sont faits` once she played every trial (`Signer le
procès-verbal` once sent, "L’équipe prépare le procès-verbal" before, `Voir le procès-verbal` once signed), the dialog
`Signer le procès-verbal` (her trials, what was fixed, what comes next, the three choices, her words for the last two;
it says why when the report was withdrawn or changed) and her thanks at `/report` (`/report/declined` after a refusal).
The team's report once signed says `Signé le 3 mars`, the signature in its row and `Ouvrir Livraison`; the card's
values are now muted as on the boards, `Résultat` reads "Les 96 vérifications passent, dont les 12 essais de Marie" and
`Retours` "2 problèmes corrigés, 1 demande gardée pour la version 0.2.0". Demos `&acceptance=signed`, `&trials=done`,
`&trials=signed`; FinRecetteSigne, FinMarieEssaisFaits, FinMariePVSigner and FinMariePVSigne are compared and pass (drifts:
the badges' words, KO-1012's; "le 4 mars", Delivery's; the browser's radio buttons). Differences from the plan: a
refusal does not leave the campaign `refused` waiting for the next sending: it goes on at once as R-2 on the same row
(state `open`, same scenarios, trials and results), so that the team can classify her return and record the fix, which
every write refuses on a campaign that is not open. Her reserves' tickets come from a subscription, not from
`ctx.call("tickets.createDefect")`: a call runs with her rights, and she may not manage tickets. Reaching Tickets from a
subscription needed one kit change: a subscription may say `optional` when its event's module may not be installed
(Tickets without Acceptance). `versions.markAccepted` takes `acceptance.sign` as its permission and is human-only;
nothing yet stops her calling it by itself (KO-1056). The copy by email is a notice, not the laid-out report (KO-1057).
The check run of the release pull request is KO-1011's, and the badges' words ("recette signée", "bientôt en ligne")
KO-1012's. Follow-ups: KO-1056, KO-1057.

---

### KO-1011 · Turn the release pull request's `koklo/version` check green on the commit Marie accepted

**Module** `acceptance`, `apps/worker`, `apps/api` (webhooks), `connectors/github` · **Size** M · **Status** In review
· **Depends on** KO-1010

**Screens**: none (GitHub's checks of the pull request); the footnote of `FinRecettePVPasPret` and `FinRecetteSigne`.

**Why**: the repository refuses to ship a commit Marie did not accept, without anyone checking by hand.

**To build**

- The worker's generic `check-run` job (queued after a write commits, with the repository, the commit, the check's name
  and id, its state, title and summary keys and parameters): publishes through `publishCheck` with the installation's
  git port (`gitFor`, as the `version-tag` job), in the project's content language, retried on GitHub's errors. KO-1287
  reuses it for `koklo/screen`.
- `Koklo · recette signée` (`koklo/version`): on signing, `success` on the accepted commit ("Procès-verbal signé par
  Marie Lefèvre le 3 mars pour v0.1.0"); in progress on the campaign's commit while it runs ("Recette en cours");
  `failure` on the head commit of any open pull request towards the repository's default branch whose head is not the
  accepted commit ("Ce commit n’a pas de procès-verbal signé (recette signée sur a3f9c21)"). The acceptance module takes
  the normalized `pull_request` webhooks the API already routes (`applyGithubEvent`, as the tickets module) for the
  campaign's repository and queues the job on `opened`, `synchronize` and `reopened`.
- The guide (`docs/guides/agents-over-mcp.md` or a new `acceptance.md`): the CI step, requiring `koklo/version` in the
  production branch's protection, and why Koklo never tags (release-please tags `vX.Y.Z`).

**Acceptance criteria**

- Given Marie signed on `a3f9c21`, when the release pull request's head is `a3f9c21`, then `koklo/version` is green.
- Given a commit pushed on the release pull request after the signature, then its head commit's `koklo/version` is red,
  naming the accepted commit.
- Given GitHub down, then the job is retried and nothing the person did fails.
- Given the registry, then no operation of the module tags, merges or deploys (a test over its operations and sources).

**States to cover**: repository without the GitHub App (the report page says the check cannot be published), GitHub
unreachable, campaign refused (no green).

**Operations**: none new on the doors (a worker job and a webhook participation).

**Data**: the job's queue (pg-boss), no table.

**Out of scope**: deployment tracking and `delivered` (Delivery, sprint 11), GitLab.

**Built** (in review): a Kit port `ctx.checks` (`publish`, `available`; optional on the context) that a module uses to
ask for a check run on a commit of its project: the API queues it once the write committed (`later`, as the emails) on
the new `check-run` pg-boss queue (`core/sync`, ten tries with backoff, no singleton so that a newer state is never
dropped), and the worker's generic `check-run` job publishes it through the project's git port (`SpecGit.publishCheck`,
new: the GitHub App's provider on a repository of the same installation, nothing with `GIT_MODE=local`), its title and
summary rendered in the project's content language and its dates as a day in UTC; a lasting refusal (no installation,
access removed) or a short commit skips it, a GitHub that does not answer throws so that pg-boss retries. KO-1287 only
queues it (its ticket says so now). The acceptance's rules (`domain/version-check.ts`): green on the accepted commit
("Procès-verbal signé par Marie Lefèvre le 3 mars pour v0.1.0"), running on the commit an open or sent campaign tries,
red on any other head ("Ce commit n’a pas de procès-verbal signé (recette signée sur a3f9c21)"), nothing for a
repository that never had a campaign; a refusal (R-2 open) never turns green. Queued on signing (accepted or with
reserves), on opening, when a run moves the campaign's commit, and on the `pull_request` webhooks (`opened`,
`synchronize`, `reopened`) towards the repository's default branch, which the API's `/webhooks/github` hands to the module
(`deliverToAcceptance`, the default branch read from the payload, the signer's name through the project's people). The
report page's footnote says when the repository is not linked to the GitHub App (`checkPublished`). The guide
(`agents-over-mcp.md`) says how to require `koklo/version` and why Koklo never tags; a test over the registry and the
module's sources checks it never tags, merges nor deploys. Differences from the plan: the check run's **name** is
`koklo/version` (what a branch protection requires, the same in every language) and `Koklo · recette signée` its title;
a check is published on a full commit only (GitHub refuses a short one): a campaign reported with a short SHA gets its
check on the pull request's next event (KO-1058). Follow-ups: KO-1058.

---

### KO-1012 · Show the acceptance on both desktops, in the badges and in Marie's "Avancement"

**Module** `acceptance` (widgets), `tickets` (progress), `apps/web` · **Size** M · **Status** In review · **Depends on**
KO-1005, KO-1009

**Screens**: `FinBureauRecette`, `FinMarieEssais`.

**Why**: whoever opens the project sees where the acceptance stands and what waits for them, without opening the app.

**To build**

- The project desktop at stage `acceptance` (board FinBureauRecette): the stage card, a module widget (Kit `widgets`, as
  Versions and Framing do) reading `acceptance.overview`: "Portail de réservation · v0.1.0", "90" "vérifications passées
  sur 96", "Une anomalie bloquante reste ouverte. Marie a fait 7 essais sur 12.", the steps "Recette" "campagne R-1"
  after "Construction" "14 tickets terminés"; "À décider": "Corriger l’anomalie bloquante" / "Recette › Retours · le SMS
  part à 17 h au lieu de 18 h" and "Classer la demande de Marie" / "Recette › Retours · choisir le montant de
  l’acompte"; the "Cliente" card "Marie essaie la version de test" / "7 essais sur 12. Un retour envoyé ce matin."; the
  tiles' lines "Recette" "90 sur 96 passés", "Tickets" "1 anomalie ouverte", "Versions" "v0.1.0 en recette". "Livraison"
  keeps its coming-up line until sprint 11 (the board's "En ligne en recette" is a drift).
- Marie's desktop (board FinMarieEssais): "Votre site est prêt à essayer sur la version de test. Vous avez fait 7 essais
  sur 12.", the step "Vos essais" "7 essais sur 12" after "Construction" "terminée"; "Ce qui attend votre avis": "Faire
  5 essais sur la version de test" / "7 faits sur 12 · 3 minutes chacun environ" with "Continuer", "Signer le
  procès-verbal" / "Possible quand vos 12 essais sont faits" (active once sent); the card "Version de test", "7 sur 12",
  "essais faits" and the campaign's note; the tiles "Vos essais" "7 essais sur 12", "Avancement" "Construction finie",
  "Votre site" "Après vos essais".
- Her "Avancement" (KO-912): the step "Vos essais" reads the campaign's dates ("du 25 févr. au 3 mars") instead of the
  estimate once a campaign is open (`tickets.progress` asks `acceptance.clientWindow` through `ctx.call` when the module
  is on), and "Mise en ligne" stays an estimate for Delivery.
- The badges: the agency's "v0.1.0 · en recette", then "recette signée"; hers "à essayer", then "bientôt en ligne".

**Acceptance criteria**

- Given R-1 with 90 checks out of 96 and TK-115 open, then the project desktop shows the card and the two decisions,
  each opening the Retours.
- Given Marie with 7 trials out of 12, then her desktop asks "Faire 5 essais sur la version de test", and "Signer le
  procès-verbal" stays inactive until the report is sent.
- Given R-1 open from 25 Feb to 3 Mar, then her Avancement reads the trials' dates from the campaign.
- Given the desktop open with the app, then one `acceptance.changed` reads `acceptance.overview` once.

**States to cover**: no campaign (the construction's desktop as before), signed, refused, loading, error, dark, phone.

**Operations**: `acceptance.clientWindow` (read, `acceptance.clientRead`: the campaign's dates and counts for her
desktop and her Avancement).

**Data**: none new.

**Out of scope**: Delivery's tile and "Votre site" (sprint 11).

**Built** (in review): `acceptance.overview` gives the client's trials played and in all, and `decide`: the blocking
defects to fix, then the returns to classify, oldest first, three at most, with their titles. The project desktop at the
acceptance (board FinBureauRecette, compared): the Versions project card reads `acceptance.overview` by its id while the
followed version is in acceptance and the app is on ("90" "vérifications passées sur 96", "Une anomalie bloquante reste
ouverte. Marie a fait 7 essais sur 12.", "signée le 9 févr.", "14 tickets terminés", "campagne R-1"); Framing's "À
décider" lists the overview's `decide` ("Corriger l’anomalie bloquante", "Classer la demande de Marie", "Recette ›
Retours · <title>"), each opening its return in Acceptance; the Recette and Tickets tiles say "90 sur 96 passés" and "1
anomalie ouverte" (`apps/web/src/os/acceptance-tile.ts`), Versions "v0.1.0 en recette", and once Marie signed the
badge, its menu and the tile say "recette signée" (`versions.list` gives `accepted`). All of them read the overview with
the very input of the Acceptance window (`{ projectId, versionId }` of the followed version): one shared read, read once
per `acceptance.changed`. Marie's desktop (board FinMarieEssais, compared) reads the new `acceptance.clientWindow` (her
campaign's days and state, her trials played out of all, minutes a trial takes, the test version's note) as a shared
read: the lead "… Vous avez fait 7 essais sur 12.", the steps "terminée" and "7 essais sur 12", the card "Version de
test" "7 sur 12" "essais faits" with the note (a `figure` on the shell's aside), the tiles "Construction finie", "7
essais sur 12", "Après vos essais"; her badge says "bientôt en ligne" once she signed (`desktop.get` gives `accepted`).
Her waiting card reads `acceptance.clientWindow` too: "Faire 5 essais sur la version de test" / "7 faits sur 12 · 3
minutes chacun environ" with "Continuer", and "Signer le procès-verbal" / "Possible quand vos 12 essais sont faits"
shown muted and inactive (a new `disabled` on the Kit's attention item and the shell's waiting item: not a button, the
muted ink, no opacity) until the report is sent, when KO-1009's "Lire et signer" takes its place. Her Avancement's "Vos
essais" reads the campaign's days ("du 25 févr. au 3 mars") through `ctx.call("acceptance.clientWindow")` (the estimate
without a campaign or the module); "Mise en ligne" stays an estimate. Demo states `acceptanceDesk`
(`/dev/shell?versions=recette&acceptance=open`) and `client-desktop-trials` (`?who=marie&stage=recette`). Differences
from the plan: no new Acceptance widget: a second project card or "À décider" would have doubled the desktop's, so
Versions' card and Framing's "À décider" read `acceptance.overview` by its id, as Versions reads `tickets.overview`
(reversible: an Acceptance widget can take their place once widgets can replace one another). The attention asked
`acceptance.sign`, which the client desktop never granted (its role's verbs were `read`, `clientRead`, `comment`,
`validate`): it now asks `acceptance.clientTry`, and a Client's desktop also holds `clientTry` and `sign` (a Viewer
neither; the server decides again on every call), so KO-1009's "Lire et signer" line shows for real now. A title in
"Recette › Retours · …" starts in lower case unless it opens with an acronym. The tiles' line may hold 120px (110 before)
so that "1 anomalie ouverte" stays on one line as the board draws it. Drifts: the "Cliente" and "Agents au travail"
cards stay the demo's stand-ins (KO-1207), "Livraison" keeps its coming-up line (sprint 11), her badge says "à essayer"
without the version number (she is told a number only when a version is handed to her, KO-506); the project card's
title region is compared at 2% (the unit's text renders a few pixels wider than the board). Follow-up KO-1059 (her
waiting card through events rather than its 30-second poll).

---

### KO-1013 · Finish the sprint: dark mode, phone, board comparison, the acceptance journey and the guide

**Module** `acceptance`, `e2e`, docs · **Size** S · **Status** In review · **Depends on** KO-1001 to KO-1012

**Screens**: all the sprint's boards (`FinRecette*`, `FinMarieEssai*`, `FinMariePV*`, `FinBureauRecette`), with
`FinRecetteSombre` and `FinMarieEssaisSombre` for dark.

**Why**: the sprint is done when its 22 boards match or report their gaps, and the whole path runs end to end within the
reading budget.

**To build**

- Dark mode and phone audited on every screen of the app and of Marie's (`e2e/a11y/dark.spec.ts`: their `…Dark` twins
  and 390 px); the 22 boards compared (`pnpm e2e:screens`), each with its demo state in `e2e/screens/demo-states.ts` and
  its seed state, drifts declared with their reason (the "one window, one block" rule, the full width, the client's job
  title KO-1050, Delivery's date and tile for sprint 11, the client's badge without version as on her other boards).
- The acceptance journey, ninth of `test:journey` (`e2e/journey/acceptance.spec.ts`, `playwright.acceptance.config.ts`
  with `acceptance` added to `KOKLO_PREVIEW_MODULES`): from v0.1.0 built (its tickets done, as the tickets journey
  leaves it), Awa opens R-1 with Koklo's trials; the CI reports a run on the staging commit with
  `koklo acceptance report --junit`; Karim plays a scenario without test; Marie plays her trials, says "Ça ne marche
  pas" on one; Awa classifies it a blocking defect (TK-nnn), it is fixed and the run reported on a new commit; Marie
  replays it; another return goes to v0.2.0; Koklo writes the notes; the report is sent; Marie's agent is refused
  `acceptance_sign`; Marie signs; the signed webhook of the release pull request gets `koklo/version` green on the
  accepted commit and red on a later one. The journey counts each person's calls per minute and fails above 240 with the
  count (KO-1282's target). The CI e2e job's timeout is raised if the ninth journey needs it.
- Docs: the module's README (operations, screens, events), the guide (the CI step, `koklo acceptance report`, the check
  to require in branch protection, what Koklo never does: tag, merge, deploy, sign), the sprint's decisions as built
  here.
- Whether `acceptance` leaves preview with v0.4.0's other modules, once Delivery is built (sprint 11); this ticket says
  so.

**Acceptance criteria**

- Given `pnpm e2e:screens` on the 22 boards, then each is compared or reports its gap with a reason.
- Given `test:journey`, then the acceptance journey passes ninth, with the default rate limits, and no person's busiest
  minute goes above 240 calls.

**States to cover**: dark, phone, on every screen of the sprint.

**Operations**: none new.

**Data**: none new.

**Out of scope**: Delivery and the Activity log app (sprint 11), the Quality deliverable (sprint 15).

**Built** (in review): the sprint's 22 boards are compared in `pnpm e2e:screens` (24 tests with the setup, all
passing): `FinRecetteSombre` joins them (FinRecette's regions in the dark theme, demo state `acceptanceCampaignDark`),
and `Voir les retours` on FinRecette and FinRecetteSombre is now a KO-1295 drift (the Button sets its words a pixel lower,
4.5 to 4.8 %; its KO-1007 reason was stale since the returns' page exists). Every screen of the Acceptance app
(proposal, campaign, ready, group, feature, trial, returns, classify, notes, report, signed), the project's desktop at
the acceptance and Marie's (her desktop, trials, group, trial, answer, return dialog, all played, sign dialog, thanks)
is audited with axe in the dark theme (19 `…Dark` twins) and at 390 px (21 states) in `e2e/a11y/dark.spec.ts`, all
passing; `acceptanceProposal` is a new demo state. The acceptance journey runs ninth in `test:journey`
(`e2e/journey/acceptance.spec.ts`, `e2e/playwright.acceptance.config.ts`, about two minutes locally): v0.1.0 signed and
its 14 tickets created then moved to done; Awa opens R-1 on screen (23 scenarios, 6 trials with the simulated AI);
`koklo acceptance report --junit` reports the staging commit with an agent token Awa made for the CI; Karim (a
developer she invites) plays the one scenario no test carries; Marie plays her trials, "Ça ne marche pas" on two; Awa
classifies the first a blocking defect (TK-115), it is moved to done, the CI reports the fix on a new commit and Marie
plays it again; the second goes to v0.2.0; Koklo writes the notes; Awa sends the report; the CI's token and a token
Marie made herself are refused `acceptance_sign` over MCP; Marie signs; the release pull request's signed webhooks
give `koklo/version` green on the accepted commit and red on a later one. Each person's calls, the screen's and the
journey's own over `/rpc` (the rate limit counts both), are counted, and the journey fails with the count above 240 in
a person's busiest minute. Docs: the module's README (the check, the desktops, its operations, events and screens),
`docs/guides/acceptance.md` (what the campaign tries, the CI step, the check to require, what Koklo never does: tag,
merge, deploy, sign; the reading budget), links from `agents-over-mcp.md`, `preview-modules.md` and `e2e/README.md`;
the CI e2e job may take 50 minutes. `acceptance` does **not** leave preview now: it stays previewed with Tickets, Agents,
Versions and Design until Delivery is built (sprint 11), and they leave preview together with v0.4.0. Differences from
the plan: the busiest minute is checked from v0.1.0 built, after a minute's pause: the journey drives the framing and
the breakdown in about a minute, where Awa's screen alone reads 239 to 257 times on this machine, and with the
journey's own calls once went past the 300 of the rate limit (a 429); during the acceptance Awa's busiest minute is
about 111, Marie's 52 and Karim's 58 (KO-1060 gives these journeys a shared starting point). The check's states are
read from the worker's `check run` log line, which now names the repository and the commit, since the journey's local
Git keeps no check run. The journey moves the tickets to done over `/rpc` (the tickets journey builds one through an
agent), then loads the page again: a `tickets.changed` does not read the Acceptance's "not built yet" again (KO-1061).
The client side cannot connect an agent through the device grant but can mint a token with `agents.createToken`
(KO-1062); that token too is refused the signature. Fixed on the way: Marie's desktop (`desktop.get`) now goes by the
version she is trying (the lowest one in acceptance) rather than the next one the team frames; before, opening v0.2.0
for her change request sent her desktop back to "votre idée" and her "Vos essais" to its coming-up screen, so she could
not sign (an integration test covers it). Follow-ups: KO-1060, KO-1061, KO-1062 (KO-1295 now names FinRecette's button
too).
