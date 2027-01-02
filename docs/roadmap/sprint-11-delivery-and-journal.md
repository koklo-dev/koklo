# Sprint 11 · Delivery and Journal

**Duration**: one week · **Version**: v0.4.0 · **Goal**: once Marie has signed the acceptance report, the team follows
the go-live in Koklo, environment by environment, without Koklo ever deploying anything. Koklo **reads** GitHub: the
release pull request and its `koklo/version` check, the merge by a person, the deployment workflow launched by the tag
`vX.Y.Z`; it then checks that the site answers and tells Marie "Votre site est en ligne", with the release notes of her
version. When a go-live fails, Koklo reads the failed run's log, says what went wrong in plain words and offers a ticket;
the team relaunches on GitHub. The environments are those of the Technical deliverable (Recette at each merge on
`develop`, Production at the tag), else Test and Production. Back on the desktop, the project says "En ligne" and offers
to follow the next version. The Journal app tells what happened in the project, by whom and where to find it, version by
version.

| Ticket  | Title                                                                                              | Size |
| ------- | -------------------------------------------------------------------------------------------------- | ---- |
| KO-1062 | The client side mints no agent token (follow-up of sprint 10)                                      | XS   |
| KO-1061 | The Acceptance window sees the version built when someone else finishes its last ticket            | S    |
| KO-1101 | Open the Delivery app ("Livraison"): overview, environments from the Technical spec, Raccordement | M    |
| KO-1102 | Record deployments from GitHub and from every door: workflow runs, the release pull request, merges | L    |
| KO-1103 | The history of deployments: environment filter, search, pages                                      | M    |
| KO-1104 | Follow a version's go-live: the six steps, "Fusionner sur GitHub", the details from GitHub         | L    |
| KO-1105 | Check that the site answers, mark the version delivered, tell Marie and the team                   | L    |
| KO-1106 | A failed go-live: Koklo reads the log, offers a ticket, the team relaunches on GitHub              | L    |
| KO-1107 | Marie's "Votre site": soon, late, live, "Nouveautés" and her notification                          | L    |
| KO-1108 | Back to the desktop: the delivered project, the Environnements card, following the next version    | M    |
| KO-1109 | The Journal app: what happened, by whom, where, version by version                                 | M    |
| KO-1110 | Finish the sprint: dark mode, phone, board comparison, the delivery journey and the guide          | S    |

Order: the two follow-ups of sprint 10 first (KO-1062, KO-1061: small, and the delivery journey starts where the
acceptance journey ends). Then KO-1101 (the app), KO-1102 (what it records), KO-1103 and KO-1104 (the pages that show
it), KO-1105 and KO-1106 (the end of a go-live, good or bad), KO-1107 (Marie), KO-1108 (the desktops), KO-1109 (the
Journal, independent: it can be built at any point after KO-1101), KO-1110 last.

Follow-ups found while building this sprint take the numbers after its own tickets, from **KO-1150** up; they go in
[later-sprints.md](later-sprints.md#follow-ups) like the earlier ones.

**Decisions taken for this sprint** (reversible, to confirm with Jo):

- **Koklo reads, it never deploys.** No merge, no deployment, no re-run, no secret: the GitHub App's only write stays the
  `koklo/version` check run of the Acceptance (sprint 10). A person merges the release pull request on GitHub, the tag
  `vX.Y.Z` of release-please launches the deployment workflow, and a failed run is relaunched by a person on GitHub
  ("Relancer la mise en ligne" opens the failed run there). The Raccordement page says exactly that, and it is the
  truth of the code.
- **Delivery is work tracking, in tables, not in the spec**, like the tickets and the acceptance: deployments change
  many times a day and must not commit. `delivery_*` tables; a deployment refers to the signed version by its number
  (`0.1.0`) and to the repository by its commit. The version's state `delivered` is written by `versions.markDelivered`
  (new, in `versions.yaml` like the other states) when the production answers.
- **The environments come from the Technical deliverable** of the version followed (`technical.environments`, a new
  read of the Technical module: name, address, deployment line), in its order. Koklo deduces how GitHub reaches each one
  from its deployment line, by rules, never by a model: a line naming a tag (`tag`, `vX.Y.Z`) is reached by the tags
  `v*`; a line naming a branch ("À chaque fusion sur develop") by pushes on that branch; a line saying it is on the
  team's machines (`poste`, `local`, `non suivi`), or an environment without an address, is listed and **not followed**
  ("Non suivi"). Without a frozen Technical deliverable, Koklo follows two environments: **Test** (pushes on `develop`)
  and **Production** (tags `v*`), without addresses until the first run gives one. The environment a version **goes
  live** on is the last one reached by a tag.
- **A deployment is a GitHub Actions workflow run** of the project's repository, started by an environment's trigger
  (a push on its branch, a tag `vX.Y.Z`), whose workflow is a deployment one: its file or its name says so (`deploy`,
  `release`, `déploi…`, case ignored). CI workflows on the same push are ignored. The webhook `workflow_run`
  (requested, in progress, completed) records it; a run attempt (re-run) updates the same deployment. The same record is
  an operation (`delivery.report`: environment, ref, commit, state, address, run URL) so that a pipeline outside GitHub
  Actions, a local agent over MCP or the CLI (`koklo delivery report`) reports the same facts: one operation, three
  doors.
- **The release pull request** is a pull request towards the repository's default branch whose title or branch names a
  version (`chore(main): release 0.1.0`, `release-please--branches--main`). Koklo records it (number, title, branches,
  head commit, files count, state, who merged it and when) from the `pull_request` webhooks, and the conclusion of the
  `koklo/version` check on its head from the `check_run` webhooks: Delivery shows what GitHub says, it never recomputes
  the Acceptance's rule. The merges of the pull requests towards a followed branch are recorded the same way, so the
  history says who merged what went live on Test or Recette.
- **The six steps of a go-live** (board FinLivraisonMiseEnLigne) are computed from these facts, in order: "Recette
  signée par Marie" (the report she signed, read from the Acceptance), "Contrôle koklo/version au vert" (the check on the
  release pull request's head), "Fusion sur GitHub" (merged, by whom and when), "Déploiement" (the run started by the
  tag: running, done with its duration, or failed), "Contrôle de santé" (below), "Bascule" (the time the site answered:
  "Les clientes voient v0.1.0 depuis 09:14").
- **Koklo checks that the site answers** once the production's run succeeded: the worker asks the environment's address
  (`https://` only, the address of the Technical deliverable or the run's environment URL) every 20 seconds for 2
  minutes; an answer below 500 is "Le site répond". No request ever reaches a private or local network address (the
  name is resolved and refused when it points inside), no redirect is followed, the body is never read. Then the version
  is `delivered`, Marie is told (her bell, an email, and the toast "Votre site est en ligne" on her desktop) and the team
  is told (bell). Koklo does not claim what it cannot see: "la base aussi" of the board is left out (a drift), since
  only the site's own health page knows it.
- **A failed go-live**: a run that ends in failure, or a site that does not answer in 2 minutes. Koklo reads the log of
  the failed job (GitHub API, the App needs `Actions: read`; only the last 400 lines, anything that looks like a secret
  masked before anything is stored or sent to a model) and keeps the lines that say an error. With an AI key, Koklo
  writes two sentences (what failed, for whom nothing changed) and what to do; without one, it shows the error lines it
  kept. Koklo never says "rien n'a changé pour les clientes" when it cannot know it: only when the run failed before its
  end; when the site did not answer, the switch reads "Pas confirmée". "Créer un ticket" creates a ticket of the version
  (`tickets.create`, Koklo's reading as its description); "Relancer la mise en ligne" opens the failed run on GitHub,
  and Koklo follows the new attempt.
- **History**: every deployment Koklo recorded, newest first, ten a page, filtered by environment (the menu beside the
  title, as the boards' rule: no entry per environment in the sidebar), searched by words. "Fusion par" is who merged the
  pull request that went live, else who pushed; the last successful deployment of each environment reads "En ligne",
  the older ones "Réussie".
- **Marie reads "Votre site"**, the client view of the Delivery module (it replaces the `client-site` coming-up app),
  never a technical word: before the go-live "Votre site part bientôt en ligne" (no date: a version has no planned go-live
  yet, KO-1213), with "Ce qui sera en ligne" (the release notes of her acceptance, group by group); "La mise en ligne
  prend un peu plus de temps" once more than one hour has passed since the release pull request was merged and the site
  is not live (she is never told of a failure sooner); then "Votre site est en ligne" with its address, "Ce qui est
  nouveau" and the "Pour la suite" line, and "Nouveautés", one page per version delivered.
- **Back to the desktop**: at `delivered`, the project's card says "En ligne · en production", its address and dates;
  the Livraison tile says "En ligne en production"; an Environnements card lists the followed environments and the
  version each one runs. When a higher version exists and the desktop still follows the delivered one, "À décider"
  offers "Suivre v0.2.0 sur le bureau" (`versions.follow`, which exists), and the Versions page of that version says
  "v0.1.0 est en ligne" with "Suivre v0.2.0", then "Le bureau suit v0.2.0" with "Ouvrir le Cadrage".
- **The Journal is the activity log** (KO-007, KO-024) shown as an app: every action written through a door, and what
  Koklo recorded from GitHub, newest first, with who ("Awa", "Moussa et Claude Code", "Koklo") and where ("Tickets",
  "Recette", an app of the project, opened on the element when the operation says where). Filtered by version (the
  version an action was about), searched by words, ten a page. For the agency's roles only, like `activity.list`: the
  client never reads it. Every action is in it; a "milestones only" view is a follow-up if the log proves too verbose.
- **The reading budget.** No polling anywhere: one module event `delivery.changed` (no payload) per recorded fact,
  reaching only the Delivery queries (KO-1280); "En cours depuis 2 min" counts in the browser; the health check runs in
  the worker. The overview, the sidebar, the desktop's tile and card share one read (`delivery.overview`).
- **Who does what**: `delivery.read` for the agency's roles; `delivery.report` (report a deployment over MCP or the CLI)
  for the Owner, the Admin and the Developer, and the agents they connect; `delivery.clientRead` for the client only
  (`clientOnly`). The ticket of a failure is created with the person's own `tickets.manage`. The Journal reads with
  `project.read`, and refuses the client side.
- **One window, one block** (docs/guides/ux-rules.md#one-window-one-block) wins over the boards, which still draw the
  floating left bar: the sidebar is inside the window, the content takes its whole width, Koklo stays a separate floating
  panel. Each moved part is a `drift` (`one-window-rule`, `full-width-rule`) or a `shift`, listed in the pull request.
- Both modules stay previewed (`KOKLO_PREVIEW_MODULES`: `delivery` requires `versions`, `acceptance` and `technical`;
  `journal` requires nothing), so `develop` stays releasable; KO-1110 leaves the decision to release v0.4.0 to Jo.

**Data**:

- Tables of the `delivery` module (one migration per ticket that adds one, `pnpm db:generate`):
  - `delivery_deployments`: project, environment id and name, version (`0.1.0`, when the ref is its tag or the release
    reached it), repository, ref (`develop`, `v0.1.0`), commit, source (`github` with the run id and attempt, or
    `report` with who reported it), workflow name, run URL, `state` `queued` | `running` | `succeeded` | `failed`,
    started at, finished at, the pull request that went live (number, title, merged by), the head commit's title.
  - `delivery_pull_requests`: project, repository, number, title, base and head branches, head commit, `release`
    (the version it releases, null for a merge towards a followed branch), state, files count, merged by (GitHub login
    and Koklo person when known), merged at, the `koklo/version` conclusion on its head and when.
  - `delivery_checks`: deployment, attempt count, started at, `state` `running` | `answered` | `silent`, the status
    answered, answered at (the switch).
  - `delivery_failures`: deployment, the failed job's name, the error lines kept (masked, 40 at most), Koklo's reading
    (cause, impact, what to do, written by `koklo` | `rules`), the ticket created (`TK-121`), read at.
- Platform and other modules:
  - `versions.markDelivered` (Delivery only, `delivered_at` on `project_versions`, migration in `core/db`) and the
    state `delivered` in `versions.yaml`.
  - `technical.environments` (read, `technical.read` or the client's summary never: agency only).
  - `acceptance.signed` (read): the report signed for a version (decision, commit, when, by), for the first step.
  - The Journal module reads `activity.list`, extended with a version filter, words, page numbers and counts by
    version (`activity.versions`).

---

### KO-1062 · The client side mints no agent token

**Module** `apps/api` (agents) · **Size** XS · **Status** In review · **Depends on** KO-909

**Why**: found in KO-1013 (see [later-sprints.md](later-sprints.md#ko-1062--the-client-side-mints-no-agent-token)):
`agents.createToken` lets a Client mint a token over `/rpc` although the device grant never gives her one.

**To build**

- `agents.createToken` refuses the roles `canConnect` refuses, with the same message as the Agents window; the acceptance
  journey's step then checks the refusal instead of the token's.

**Acceptance criteria**

- Given Marie (Client), when she calls `agents.createToken`, then it is refused and no token is stored.

---

### KO-1061 · The Acceptance window sees the version built when someone else finishes its last ticket

**Module** `apps/web` (events), `acceptance` · **Size** S · **Status** In review · **Depends on** KO-1013

**Why**: found in KO-1013 (see later-sprints.md). A `tickets.changed` event reads again only the Tickets' shared reads,
so the open Acceptance window keeps "La recette commence quand la version est construite." until a reload when someone
else finishes the last ticket.

**To build**

- A module's shared reads are read again on the events of the modules it requires (`requires: ["versions",
  "tickets"]`); keep one read per burst (the reading budget).

**Acceptance criteria**

- Given the Acceptance window open on a version with one ticket left, when another person moves it to done, then the
  window shows the proposal without a reload, and the burst reads `acceptance.overview` once.

---

### KO-1101 · Open the Delivery app ("Livraison"): overview, environments from the Technical spec, Raccordement

**Module** `delivery` (new) · **Size** M · **Status** To do · **Depends on** KO-1013, KO-1308

**Screens**: `FinLivraisonAttend`, `FinLivraison`, `FinLivraisonRaccordement`.

**Why**: after the acceptance, the team follows the go-live in its own app, next to the Recette it comes from.

**To build**

- The module `modules/delivery` (Kit module, previewed, `requires: ["versions", "acceptance", "technical"]`),
  permissions `delivery.read`, `delivery.report`, `delivery.clientRead` (`clientOnly`); its app (teal, the cloud
  `cloud_done`, as the dock of the boards), catalogs (fr, en), agent instructions, window ("one window, one block"). It
  replaces the coming-up Livraison tile and takes the journey's place after Recette.
- The sidebar: "Livraison" / "Suivre les mises en ligne", then "Vue d’ensemble", "Historique", "Raccordement", then
  "Vers la production" with one entry per signed version not yet delivered, or the last delivered one, and its state
  ("en attente", "à fusionner", "en cours", "échec", "en ligne").
- The overview: "Livraison" / "Koklo suit GitHub : il lit, il ne déploie pas", the banner of the version followed
  ("La production attend la recette signée" with "Ouvrir la recette"; "v0.1.0 peut partir en production" with "Voir la
  mise en ligne"; "v0.1.0 est en ligne en production depuis le 4 mars" with "Ouvrir le site"), then "Environnements": one
  row per environment (name, address, version and commit, last go-live and how, state: "Non suivi", "En ligne en
  recette", "Pas encore en ligne", "Prête à partir", "En ligne en production"), and "Repris du cahier technique. Le
  développement se fait sur les postes : Koklo ne le suit pas." (or "Koklo suit Test et Production par défaut : figez le
  cahier technique pour choisir vos environnements.").
- Raccordement: the repository and when it was linked, what Koklo reads, what it writes (one check), what it never
  does, how each environment is reached, and "Gérer dans Réglages".
- Reads `delivery.overview` (one query key for the sidebar, the overview and the desktop) and `technical.environments`.

**Acceptance criteria**

- Given v0.1.0 in acceptance, when Awa opens Livraison, then the banner says the production waits for the signed
  acceptance, and the environments come from the Technical deliverable in its order, Development "Non suivi".
- Given the report signed, then the banner says v0.1.0 can go to production.
- Given no frozen Technical deliverable, then Test and Production are listed with the default sentence.
- Given a Client, then `delivery.overview` is refused.

**States to cover**: loading, error, no signed version, insufficient permissions, dark, narrow window.

---

### KO-1102 · Record deployments from GitHub and from every door: workflow runs, the release pull request, merges

**Module** `delivery`, `apps/api` (webhooks), `connectors/github` · **Size** L · **Status** To do · **Depends on**
KO-1101

**Why**: everything the app shows is what GitHub said; recording it once, in one place, keeps the pages simple.

**To build**

- The webhooks `workflow_run`, `pull_request` and `check_run` reach the module (`deliverToDelivery`, like the Tickets and
  the Acceptance), for the project of the repository: a deployment run starts or updates a deployment; a pull request
  towards the default branch naming a version is the release pull request; a merged pull request towards a followed
  branch is kept for the history; the `koklo/version` check on the release pull request's head records its conclusion.
- `delivery.report` (write, `delivery.report`): the same facts from any door (a pipeline, a local agent, `koklo delivery
  report --environment production --ref v0.1.0 --commit … --state succeeded`).
- Matching rules, pure and tested: the environment of a run (its trigger), a deployment workflow, the version of a
  release pull request, the version of a tag.
- One `delivery.changed` per recorded fact; one activity entry per go-live started, succeeded or failed ("v0.1.0 en
  ligne en production").

**Acceptance criteria**

- Given a `workflow_run` of `deploy.yml` on the tag `v0.1.0`, then a Production deployment of v0.1.0 is running; when
  it completes with success, it is succeeded with its duration.
- Given a `workflow_run` of `ci.yml` on the same push, then nothing is recorded.
- Given the release pull request merged by Awa, then the merge is kept with her name and time.
- Given a run attempt 2 of a failed run, then the same deployment runs again.
- Given Marie's agent token, then `delivery.report` is refused.

---

### KO-1103 · The history of deployments: environment filter, search, pages

**Module** `delivery` · **Size** M · **Status** To do · **Depends on** KO-1102

**Screens**: `FinLivraisonHistorique`.

**To build**

- "Historique" with the environment menu ("Tous les environnements", "Recette", "Production"), the search field (`/`),
  the table (Date, Environnement, Ce qui a été mis en ligne, Fusion par, Résultat) and pages of ten ("1–10 sur 12").
- `delivery.history` (read): environment, words, page.

**Acceptance criteria**

- Given 12 deployments, then the first page shows 10, newest first, with "1–10 sur 12"; the last successful one of each
  environment reads "En ligne".
- Given "Production" picked, then only its deployments are listed.

---

### KO-1104 · Follow a version's go-live: the six steps, "Fusionner sur GitHub", the details from GitHub

**Module** `delivery` · **Size** L · **Status** To do · **Depends on** KO-1102

**Screens**: `FinLivraisonMiseEnLigne`, `FinLivraisonDetails`, `FinLivraisonEnCours`.

**To build**

- The page `/go-live/<version>` ("Vers la production › v0.1.0"): "Mise en ligne de v0.1.0", "Vers la production ·
  reserver.salon-lumiere.fr · prête à partir" (or "en cours", "en ligne depuis le 4 mars", "échec, rien n’a changé"), the
  six steps with their state and line, the merge sentence with "Fusionner sur GitHub" (the release pull request on
  GitHub) while it is not merged, and "Détails sur GitHub" (folded: pull request, branches, checks, files, the run).
- `delivery.goLive` (read): the steps of a version, from the recorded facts and `acceptance.signed`.

**Acceptance criteria**

- Given the report signed and the release pull request open with `koklo/version` green, then the first two steps are
  done and "Fusion sur GitHub" is the current one, with "Fusionner sur GitHub".
- Given the merge and the run started, then "Déploiement" reads "En cours depuis 2 min, lancé par le tag v0.1.0".

---

### KO-1105 · Check that the site answers, mark the version delivered, tell Marie and the team

**Module** `delivery`, `versions`, `apps/worker` · **Size** L · **Status** To do · **Depends on** KO-1104

**Screens**: `FinLivraisonEnLigne`, `FinLivraisonAccueilEnLigne`.

**To build**

- The job `delivery.check-site`: queued when a deployment run of the go-live environment succeeds; asks the address
  every 20 seconds for 2 minutes (the safety rules of the decisions); records the answer.
- On an answer: the switch step is done, `versions.markDelivered`, Marie is told (bell, email in her language, toast),
  the team too, one activity entry, the green line "En ligne en production. Marie a été prévenue, les notes de version
  sont dans Votre site." with "Ouvrir le site".

**Acceptance criteria**

- Given the run of v0.1.0 succeeded and the site answering, then v0.1.0 is delivered, Marie has one notification and
  one email, and the overview's Production row reads "En ligne en production".
- Given an address on a private network, then no request is made and the check says the address is refused.

---

### KO-1106 · A failed go-live: Koklo reads the log, offers a ticket, the team relaunches on GitHub

**Module** `delivery`, `connectors/github` · **Size** L · **Status** To do · **Depends on** KO-1105

**Screens**: `FinLivraisonEchec`.

**To build**

- On a failed run or a silent site: the failed job's log read through the GitHub App (a new `readRunLog` of the git
  provider), masked, its error lines kept; Koklo's reading (with an AI key) or the rules' (without); "Ce que Koklo a lu
  dans le journal", "Créer un ticket" (`delivery.createTicket` calling `tickets.create`), "Relancer la mise en ligne"
  (the run on GitHub).

**Acceptance criteria**

- Given a failed run whose log says `Missing STRIPE_SECRET_KEY`, then the page says what failed and what to do, and no
  secret value is stored.
- Given "Créer un ticket", then a ticket of the version is created with Koklo's reading, once.

---

### KO-1107 · Marie's "Votre site": soon, late, live, "Nouveautés" and her notification

**Module** `delivery` (client view) · **Size** L · **Status** To do · **Depends on** KO-1105

**Screens**: `FinMarieSiteBientot`, `FinMarieSiteRetard`, `FinMarieSiteNotif`, `FinMarieSite`, `FinMarieSiteNouveautes`.

**To build**

- The client view `Votre site` (`delivery.clientRead`): the three states of the decisions, "Nouveautés" (one entry per
  version delivered, its page with the release notes and "Pour la suite"), "Voir dans Votre projet".
- `delivery.clientSite` (read, client only).

**Acceptance criteria**

- Given the report signed and nothing merged, then she reads "Votre site part bientôt en ligne" and what will be live.
- Given the merge more than one hour ago and no answer from the site, then she reads that it takes a bit longer.
- Given the site live, then the toast "Votre site est en ligne" opens "Votre site".

---

### KO-1108 · Back to the desktop: the delivered project, the Environnements card, following the next version

**Module** `apps/web`, `delivery`, `versions` · **Size** M · **Status** To do · **Depends on** KO-1105

**Screens**: `FinRetourBureau`, `FinBureauEnLigne`, `FinRetourLancer`, `FinRetourLance`, `FinRetourBureauV2`,
`FinMarieEnLigne`, `FinMarieRetour`.

**To build**

- The project card at `delivered`, the tiles' lines (Livraison, Recette), the Environnements card, the "Suivre v0.2.0
  sur le bureau" decision, the Versions page banners, Marie's desktop at `delivered`.

**Acceptance criteria**

- Given v0.1.0 delivered and v0.2.0 in framing, then the desktop offers to follow v0.2.0; once followed, it shows
  v0.2.0's framing and v0.1.0 stays listed "en ligne".

---

### KO-1109 · The Journal app: what happened, by whom, where, version by version

**Module** `journal` (new), `core/platform` (activity) · **Size** M · **Status** To do · **Depends on** KO-1101

**Screens**: `FinJournal`, `FinJournalPage2`, `FinJournalVersion`.

**To build**

- The module `modules/journal` (app "Journal" / "Tout ce qui s’est passé", brown, `history`), sidebar "Tout le journal"
  and "Par version" with counts, the table (Date, Ce qui s’est passé, Par, Où), search, pages of ten, a version's page
  ("En cadrage · ce qui a été repris pour cette version").
- `activity.list` gains `version`, `query` and `page`; `activity.versions` gives the counts.

**Acceptance criteria**

- Given 24 entries, then the first page shows 10 with "1–10 sur 24"; a row opens its app.
- Given "v0.2.0", then only its entries are listed.
- Given a Client, then the Journal is refused.

---

### KO-1110 · Finish the sprint: dark mode, phone, board comparison, the delivery journey and the guide

**Module** all of the sprint · **Size** S · **Status** To do · **Depends on** KO-1101 to KO-1109

**Screens**: `FinLivraisonSombre`, `FinMarieSiteSombre`, `FinRetourSombre`, `FinMarieRetourSombre`, and every board of
the sprint compared.

**To build**

- The boards compared in `docs/screens/index.json` (drifts declared), the delivery journey (`e2e/journey/delivery.spec.ts`,
  after the acceptance journey), the guide `docs/guides/delivery.md` (what the GitHub App must read, how environments
  are deduced, how to report a deployment from another pipeline), the roadmap's statuses.
