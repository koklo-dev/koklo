# Acceptance

The `acceptance` module of Koklo (sprint 10, KO-1001 onwards): a version that is built is tried before it goes live,
in its own app next to the Tickets it comes from, and the client says yes on a precise commit. Acceptance is work
tracking, in the module's tables (`acceptance_*`), never in the spec: a campaign names the signed version and the
spec's ids (`F-016`, its criteria).

The Acceptance app ("Recette · Essayer la version avant la mise en ligne", green with the rocket) follows the version
the desktop follows when it is being built or in acceptance, else the lowest version in acceptance or construction,
else the lowest signed one. Its sidebar holds `Campagne R-1` with `Vue d’ensemble` and one line per group of the signed
version with its checks passed out of all (`39 sur 40`), then `Pour finir`: `Retours` with those open, `Notes de
version`, `Procès-verbal` with `pas prêt`, `prêt`, `envoyé` or `signé` (boards `FinRecette`, `FinRecettePret`). Before a campaign
exists it holds only `Campagne proposée`. The window opens on the campaign once one is open, else on the proposal; while
a ticket of the version is still open it says `La recette commence quand la version est construite.` and opens the
Tickets; before any version is signed it opens Versions. It opens from the dock, from Koklo, from search ⌘K and from a
link (`/p/$projectId/acceptance/campaign`).

`acceptance.overview` (`acceptance.read`) gives it all in one read, shared by the sidebar, the pages and the desktop's
card (one query key); the module emits one `acceptance.changed` per write.

The campaign (KO-1002). `acceptance.proposeCampaign` (`acceptance.manage`, asks Koklo) reads the signed version
(`functional.signedSpec`) and proposes one scenario per criterion (`TS-016-1`, tagged `@TS-016-1` in the tickets'
briefs), group by group in the spec's order, and the client's trials: at most two per group, worded by Koklo when the
organization has an AI key and checked one by one (title of 80 characters, at most four steps, one to four expected
lines, features of the trial's group), else one per group from its first feature. The proposal waits in
`acceptance_proposals`, its trials in `acceptance_trials`; proposing again replaces it. `acceptance.proposal` gives the
page `Campagne proposée` all it shows: Koklo's card, the trials (each editable or removable, `Ajouter un essai`:
`acceptance.addTrial`, `editTrial`, `removeTrial`, also while the campaign runs; a trial the client played stays), and
what the opening form starts from (the Technical deliverable's test environment, else typed; the project's repository;
a week). `acceptance.open` (irreversible: over MCP it waits for its person's confirmation) creates `R-1` on the commit
given with its scenarios (`acceptance_scenarios`), takes the proposal's trials, moves the version to acceptance
(`versions.markAcceptance`) and tells the client (her bell, and an email to the client's joined people). Refused while a
ticket of the version is open, when the version is not in construction, with no proposal, and when a campaign is
already open (409).

The results (KO-1003). `acceptance.reportRun` (`acceptance.manage`; what `koklo acceptance report --junit <file>` sends
from the CI job that deploys the test environment) takes the tests run on a commit, with the tickets' shape and the
Kit's tag reading (`scenarioTagsOf`): a scenario passes when every test carrying its criterion's tag (`@TS-016-1`) or
its feature's (`@TS-016`) passes, fails when one does not (a return `À classer` opens for it, one per scenario), and is
played by the team when no test carries it. Every run is kept (`acceptance_runs`); while the campaign is open its
commit follows the latest run, and a moved commit sends back to `À rejouer` the trials and team results of a feature a
defect fixed since they were played; once the report is sent, the campaign stays on its commit. A run of another
repository is refused; a whole run emits one `acceptance.changed`. `acceptance.recordResult` records a scenario the team
plays: passed, or failed with a note (200 characters), which opens a return; a scenario a test carried in the latest run
is the CI's. The returns live in `acceptance_returns` (origin `trial`, `scenario` or `review`; classified in KO-1007).

The pages (KO-1004). The overview (`/campaign`, boards `FinRecette`, `FinRecettePret`) says what is left before the
report (the client's trials to play and the blocking defects open, with `Voir les retours`; once every check passed and
nothing blocks, `Envoyer le procès-verbal à Marie`, which opens the report), the checks passed out of all
(`90 vérifications passées sur 96 · 1 échoue · 5 à jouer`, a check being a scenario or a trial) with their bar, and
`Parcours`, one row per group with its checks, who plays them and its state. `acceptance.overview` gives it all in its
one read (totals, trials to play, blocking defects, the client's first name). A group (`/group/<id>`,
`acceptance.group`, board `FinRecetteParcours`) lists its features with their scenarios and the client's trials, searched
on the page; a feature (`/feature/F-016`, `acceptance.feature`, board `FinRecetteScenarios`) lists its scenarios with
the criteria as signed, and `Passé` / `Échoué` on those the team plays. `acceptance.search` finds groups, features,
scenarios and trials for search ⌘K. The pages read again on `acceptance.changed` only.

Her trials (KO-1005). `Vos essais · Sur la version de test` is the module's client view (stage `acceptance`, boards
`FinMarieEssaisAccueil`, `FinMarieEssaisGroupe`, `FinMarieEssai`, `FinMarieEssaisSombre`); it takes the place of the
client desktop's coming-up app of the same id. `acceptance.trials` (`acceptance.clientRead`) gives her campaign's last
day, the test version (address and note, `Ouvrir` in a new tab), her trials played out of all and the groups holding
trials with their trials (title, minutes, steps, what should happen, state in her words: `À faire`, `Ça marche`, `Ça
marche · idée envoyée` once her return went to the next version, `Retour envoyé`, `À rejouer`); never a scenario, a
ticket, a person of the team nor a commit. `acceptance.markWorks` (`acceptance.clientTry`, `humanOnly`: no agent gives
her answer, not even hers) records `Ça marche` on the campaign's commit until the report is sent. Her operations read
and write the campaign's rows across the spaces (the campaign lives in the project's space), naming the organization
and the project of the call.

Her returns (KO-1006). `Ça ne marche pas` opens a dialog for her words (2000 characters) and a capture (PNG or JPEG,
2 MB); `acceptance.sendReturn` (irreversible, `acceptance.clientTry`, `humanOnly`) keeps the return `À classer` in the
campaign's space with the capture apart (`acceptance_attachments`), marks the trial `Retour envoyé` and rings the team's
bell on `/trial/E-07`. Her trial then shows `Vous avez écrit : « … »` and the answer that follows the return's class
(`acceptance.trials` gives it: the team looks at it, corrects it, noted it for the next version, fixed it) with the
team's note (`client_note`, KO-1007). The team reads her trial on `/trial/$trial` with `acceptance.trial`
(`acceptance.read`): her answer, words, capture (asked with `capture`) and the class.

The returns (KO-1007). `/returns` (board `FinRecetteRetours`) lists them with `acceptance.returns`: their class, who
found them and what follows (Koklo's proposal, the defect's ticket, the version a change went into); `Ajouter un retour`
is `acceptance.addReturn` (`acceptance.comment`). Opening a return asks Koklo once for a class
(`acceptance.proposeClass`, asks Koklo; without AI the return stays `À classer`) and shows its card (board
`FinRecetteClasser`); `acceptance.classify` (`acceptance.manage`) keeps the team's choice. A defect becomes a ticket of
the current sprint through `tickets.createDefect`; a change request becomes a feature of the next unsigned version (or
of Later) through `functional.planRequest`. When the defect's ticket is done (moved on the board or its pull request
merged), Tickets emits `tickets.defectChanged` and the subscription `acceptance.close-fixed-return` closes the return
and puts her trial back to `À rejouer`. A defect whose ticket has started, and a planned change, keep their class.

The release notes (KO-1008). `/notes` (board `FinRecetteNotes`) shows one plain sentence per group and `Pour la suite`
with `acceptance.notes`. The first time the team opens it, `acceptance.writeNotes` (`acceptance.manage`, asks Koklo)
writes them: Koklo's line for a group is kept only when it holds (200 characters at most, no `F-`, `TK-`, `TS-` number),
else the group's description as the client signed it (and every line without AI); `Pour la suite` lists the change
requests planned from her returns and the next version's new features. `Modifier` edits them
(`acceptance.editNotes`); the notes then read "revues par" the editor, Koklo rewrites them only when asked
(`Réécrire avec Koklo`, `rewrite`), and a new campaign of the version starts from the team's words. They live in
`acceptance_release_notes` and freeze once the report is sent; `acceptance.clientNotes` (`acceptance.clientRead`) gives
them to the client from then on, for Delivery's "Votre site".

The report (KO-1009). `/report` (board `FinRecettePVPasPret`) shows what the client signs (the product and version,
what was tried, the checks passed, the returns with the minor defects left, who signs) and the four conditions with
their value, read by `acceptance.report`: her trials all played, no blocking defect open nor any return to classify,
every scenario passed, the release notes written (`reportReadiness`). Once ready, `acceptance.sendReport`
(irreversible) stores the content with its fingerprint in `acceptance_reports`, freezes the campaign on its commit
(`sent`) and tells her (bell, email, and her desktop's card); `acceptance.withdrawReport` takes it back before she
signs, and the campaign follows the commits again, taking the latest run at once.

The signature (KO-1010). Once she played every trial, her overview shows `Tous vos essais sont faits` and, once the
report was sent, `Signer le procès-verbal` (board `FinMarieEssaisFaits`): the dialog (board `FinMariePVSigner`) reads
`acceptance.clientReport` (her report as sent, without its commit) and `acceptance.sign` (irreversible, `humanOnly`:
never an agent's) records her decision on the fingerprint she read. Accepted, with or without reserves, the campaign is
`signed`, `versions.markAccepted` sets the version's `accepted_commit`, the team is told and a copy leaves by email to
her and to the project's Owners; her reserves become minor returns, whose tickets the Tickets module makes on
`acceptance.reservesSigned`. Not yet: her words become a return to classify and the campaign goes on as the next one
(R-2). Her thanks are at `/report` (board `FinMariePVSigne`); the team's report says when she signed (board
`FinRecetteSigne`).

The check (KO-1011). Koklo publishes `koklo/version` (`Koklo · recette signée`) on the repository the campaign tries,
through the Kit's `ctx.checks` and the worker's `check-run` job: running on the commit an open or sent campaign tries,
green on the commit she accepted, red on any other head commit of a pull request towards the default branch (the API
hands the `pull_request` webhooks to the module). The rules are `domain/version-check.ts`; the module never tags, merges
nor deploys (a test over its sources checks it).

The desktops (KO-1012). The project's desktop at the acceptance (board `FinBureauRecette`) reads `acceptance.overview`
with the very input of the window (one shared read): Versions' project card, Framing's "À décider" (the overview's
`decide`: the blocking defects, then the returns to classify) and the Recette and Tickets tiles. Marie's desktop (board
`FinMarieEssais`) and her Avancement read `acceptance.clientWindow` (her campaign's days, her trials played out of all).

Who does what: `acceptance.read` and `acceptance.comment` for the agency's roles; `acceptance.manage` (open the
campaign, record results, classify, edit the notes, send the report) for the Owner, the Admin and the Developer, not the
Designer; `acceptance.clientRead`, `acceptance.clientTry` and `acceptance.sign` for the client only (`clientOnly`). A
preview module, off unless `KOKLO_PREVIEW_MODULES` lists it (with `versions` and `tickets`, which it requires).

## Operations

One operation, three doors: each is on the screen, over MCP (`acceptance_overview`) and to Koklo's agent, within the
person's permissions, except the human-only ones, which no agent token is offered nor served.

| Operation                    | Permission              | Effect       | Notes                                          |
| ---------------------------- | ----------------------- | ------------ | ---------------------------------------------- |
| `acceptance.overview`        | `acceptance.read`       | read         | The window, the sidebar and the desktop's card |
| `acceptance.proposeCampaign` | `acceptance.manage`     | write        | Asks Koklo                                     |
| `acceptance.proposal`        | `acceptance.read`       | read         |                                                |
| `acceptance.open`            | `acceptance.manage`     | irreversible | Tells the client                               |
| `acceptance.addTrial`        | `acceptance.manage`     | write        | Also `editTrial`, `removeTrial`                |
| `acceptance.reportRun`       | `acceptance.manage`     | write        | `koklo acceptance report --junit`              |
| `acceptance.recordResult`    | `acceptance.manage`     | write        | A scenario the team plays                      |
| `acceptance.group`           | `acceptance.read`       | read         | Also `feature`, `trial`                        |
| `acceptance.search`          | `acceptance.read`       | read         | Search ⌘K                                      |
| `acceptance.returns`         | `acceptance.read`       | read         | Also `return`                                  |
| `acceptance.addReturn`       | `acceptance.comment`    | write        | Found while reviewing                          |
| `acceptance.proposeClass`    | `acceptance.manage`     | write        | Asks Koklo                                     |
| `acceptance.classify`        | `acceptance.manage`     | write        | A defect's ticket, or the next version         |
| `acceptance.writeNotes`      | `acceptance.manage`     | write        | Asks Koklo                                     |
| `acceptance.editNotes`       | `acceptance.manage`     | write        |                                                |
| `acceptance.notes`           | `acceptance.read`       | read         |                                                |
| `acceptance.report`          | `acceptance.read`       | read         |                                                |
| `acceptance.sendReport`      | `acceptance.manage`     | irreversible | Tells the client                               |
| `acceptance.withdrawReport`  | `acceptance.manage`     | write        |                                                |
| `acceptance.trials`          | `acceptance.clientRead` | read         | Her Vos essais                                 |
| `acceptance.markWorks`       | `acceptance.clientTry`  | write        | Human-only                                     |
| `acceptance.sendReturn`      | `acceptance.clientTry`  | irreversible | Human-only                                     |
| `acceptance.clientReport`    | `acceptance.clientRead` | read         | Her report as it was sent                      |
| `acceptance.sign`            | `acceptance.sign`       | irreversible | Human-only                                     |
| `acceptance.clientNotes`     | `acceptance.clientRead` | read         | For Delivery's Votre site                      |
| `acceptance.clientWindow`    | `acceptance.clientRead` | read         | Her desktop and her Avancement                 |

## Events

- `acceptance.changed` (no payload): one per write, one for a whole CI run; only the acceptance's queries read again
  (KO-1280), and no screen of the module polls.
- `acceptance.reservesSigned`: the client signed with reserves; the Tickets module makes their minor defects' tickets.
- Read from Tickets: `tickets.defectChanged` (subscription `acceptance.close-fixed-return`).

## Screens

The team's app: `FinRecette`, `FinRecettePret`, `FinRecetteParcours`, `FinRecetteScenarios`, `FinRecetteAnomalie`,
`FinRecetteRetours`, `FinRecetteClasser`, `FinRecetteNotes`, `FinRecettePVPasPret`, `FinRecetteSigne`,
`FinRecetteSombre`; the project's desktop: `FinBureauRecette`; the client's: `FinMarieEssais`, `FinMarieEssaisAccueil`,
`FinMarieEssaisGroupe`, `FinMarieEssai`, `FinMarieEssaiRetour`, `FinMarieEssaiReponse`, `FinMarieEssaisFaits`,
`FinMariePVSigner`, `FinMariePVSigne`, `FinMarieEssaisSombre`. All 22 are compared in `pnpm e2e:screens`, their moved
parts declared in `docs/screens/index.json`; every screen is audited in the dark theme and at 390 px
(`e2e/a11y/dark.spec.ts`). The acceptance journey (`e2e/journey/acceptance.spec.ts`) runs the whole path on the real
stack. The guide for a project's repository (the CI step, the check to require, what Koklo never does) is
[docs/guides/acceptance.md](../../docs/guides/acceptance.md).
