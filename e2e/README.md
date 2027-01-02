# End-to-end tests

Browser and full-stack tests that run Koklo as a user would: the stack launcher, the screen scenarios and the
comparison of screens with their reference boards. They use the fakes (`@koklo/domain/testing`,
`@koklo/llm/testing`), which shipped code never imports.

`@koklo/e2e` runs with Playwright against the production build of the web app, with the API mocked in the page
(`tests/api-mock.ts`), so no server or database is needed:

```sh
pnpm build
pnpm --filter @koklo/e2e exec playwright install chromium   # once
pnpm --filter @koklo/e2e test:e2e
```

CI runs them in the `e2e` job of `.github/workflows/ci.yml`.

## The journey of v0.1.0 against the real stack (KO-309)

The `journey` config (`playwright.journey.config.ts`) mocks nothing: `journey/stack.ts` starts the real API
(`GIT_MODE=local`, `KOKLO_LLM=fake`, `KOKLO_DEV_SIGN_IN=1`), the real worker and the production build of the web app on
an empty throwaway Postgres database. Emails are read in a stub mailbox (the worker's terminal output, `journey/mailbox.ts`).
The database is emptied on every start (`pnpm seed --state empty`): point it at a database you can lose.

`journey/journey.spec.ts` is one story, told by three browsers:

1. **Awa** signs in with an email link, confirms her language and time, creates her organization, adds an AI key
   (checked by the simulated provider) and creates a project (a real bare repository made by the worker).
2. She writes the need of the idea, asks **Koklo** (the simulated AI) to propose the other pages, keeps them and publishes
   the idea.
3. She invites **Léa** as a designer from the Team app; Léa opens the invitation, signs in, confirms her language and
   lands on her desktop; Awa finds her among the members.
4. She invites **Marie**, the client of Salon Lumière, from the project's people. Marie opens her invitation, asks for her
   code, types the one read in the stub mailbox, confirms her language and opens her desktop (one page: no team dock, no
   version, no sprint).
5. Marie reads "Who for" and comments on it; the dialog says the team receives her request. Awa is notified, sees the
   comment on the page and answers it; Marie sees the answer signed with Awa's name and the page waiting for her opinion.
6. Marie opens the privacy notice from her account menu.

The story runs twice on the same stack, once per Playwright project, each with its own cast (`journey/cast.ts`):

| Project           | Browser                    | Checks                                                                                                                  |
| ----------------- | -------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `english-toronto` | `en-CA`, `America/Toronto` | the acceptance criterion of KO-309: every screen is in English, and times and dates are local (Toronto)                 |
| `french`          | `fr-FR`, `Europe/Paris`    | the same story in French, with the texts of the tickets ("Pour qui", "L’équipe d’Atelier Lumière reçoit votre demande") |

Every interface text the journey expects is read from the same message catalogs as the screens (`journey/texts.ts`);
`inLanguage` fails when a word of the other language shows on a screen (the simulated AI's French proposals are content, not
interface). Times are compared with the clock of the browser's time zone, computed with `Intl` (`journey/time.ts`).

```sh
pnpm build
createdb koklo_journey          # once; or set JOURNEY_DATABASE_URL (default postgres://postgres:postgres@localhost:5432/koklo_journey)
pnpm --filter @koklo/e2e test:journey                                  # both journeys, about two minutes
pnpm --filter @koklo/e2e exec playwright test -c playwright.journey.config.ts --project=english-toronto
```

CI runs it in the `e2e` job, after the mocked tests, and keeps the screenshots as the `journey-screenshots` artifact.

### The framing journey of v0.2.0 (KO-408)

`journey/framing.spec.ts` runs on the same stack with the preview modules on (`KOKLO_PREVIEW_MODULES=framing,functional`,
set for the API and the worker by `playwright.framing.config.ts`), in French: **Awa** creates the project and invites
Marie, opens the Framing folder, writes a group and two features by hand, opens v0.2.0 (`versions.create` over `/rpc`, no
screen yet), plans one feature for it, finds it by searching, freezes the Functional spec of v0.1.0, sets Architecture
aside and reads "À décider · Soumettre v0.1.0 à Marie" on her desktop. `test:journey` runs it after the journey of
v0.1.0 (even when that one fails, and fails if either does), which keeps running without the preview modules; both
empty the same database when they start. Its screenshots
are in `e2e/journey-screenshots/framing/`. Its boards are `FinCadrage*`.

```sh
pnpm --filter @koklo/e2e exec playwright test -c playwright.framing.config.ts
```

### The validation journey of v0.2.0 (KO-509)

`journey/validation.spec.ts` runs on the same stack with every preview module of v0.2.0 on
(`KOKLO_PREVIEW_MODULES=framing,functional,review,versions,design,mockups`, `playwright.validation.config.ts`), in French:

1. **Awa** creates the project, publishes the idea and invites **Marie**, who signs in with her code (read in the stub
   mailbox) so that the project has a client account.
2. Koklo (the simulated AI) proposes the essential Functional spec: six groups, eleven features.
3. In the Review app Awa accepts one proposal, modifies the next one ("Enregistrer et accepter"), accepts the rest of its
   group at once, then every other group ("Accepter les N"); the banner counts ten accepted as they were and one
   modified.
4. She freezes the Functional spec and submits v0.1.0 to Marie from the Versions app; Marie gets one e-mail.
5. Marie validates "Prestations", asks for a change on "Rappels" (the button stays disabled while her words are empty);
   Awa reads it in "Chez Marie", answers it; Marie reads the answer on the group and validates it; "Chez Marie" counts two
   groups validated of six.

The run raises the person rate limit (`KOKLO_RATE_LIMIT_PERSON_PER_MINUTE`): the robot does a morning's review in half a
minute, about the 300 reads a minute a real session is allowed. `test:journey` runs it third, and fails if any of the
journeys does. Its screenshots are in `e2e/journey-screenshots/validation/`. Its boards are `FinRelecture*`,
`FinVersions*`, `FinMarieValider*`, `FinMarieGroupeListe`, `FinMarieFonctionnalite`, `FinMarieChangement` and
`FinMarieReponse`.

```sh
pnpm --filter @koklo/e2e exec playwright test -c playwright.validation.config.ts
```

### The versions journey of v0.2.0 (KO-609)

`journey/versions.spec.ts` runs on the same stack and preview modules (`playwright.versions.config.ts`), in French:

1. As the validation journey does in short: Awa creates the project, publishes the idea and invites Marie; Koklo
   proposes the Functional spec, Awa accepts every group in the Review, freezes the spec and submits v0.1.0.
2. Awa opens v0.2.0 from "Toutes les versions" ("Nouvelle version", the number Koklo proposes, a goal); its page opens.
3. From the sheet of the SMS reminder (frozen in v0.1.0) she presses "Prévoir une modification" and rewrites C2 for
   v0.2.0; the sheet of v0.1.0 still shows the old C2 and "Modification prévue".
4. Marie validates the six groups, reads v0.2.0 in the signing dialog and signs v0.1.0.
5. The worker's `version-tag` job sets `spec-v0.1.0` on the stack's local Git repository (`GIT_MODE=local`, no
   GitHub): v0.1.0's page says "Koklo a posé le repère spec-v0.1.0" once the job ran.
6. v0.2.0 moves from the ideas to framing through `versions.update` over `/rpc` (no screen yet, KO-1219); its tab
   "Changements depuis v0.1.0" lists the reminder, "Modifié", "1 critère sur 2", and its before/after.
7. Awa freezes the Functional spec of v0.2.0 (it holds only that change) and submits v0.2.0; Marie reads "Ce qui
   change", validates the change from the feature, and her window offers to sign v0.2.0.

`test:journey` runs it fourth. Its screenshots are in
`e2e/journey-screenshots/versions/`. Its boards are `FinPar*`, `FinVersionsSignee`, `FinChangements*`,
`FinMarieToutValide`, `FinMarieSigner` and `FinMarieCeQuiChange*`.

```sh
pnpm --filter @koklo/e2e exec playwright test -c playwright.versions.config.ts
```

### The design journey of sprint 7 (KO-711)

`journey/design.spec.ts` runs on the same stack with the preview modules `framing` and `design`
(`playwright.design.config.ts`), in French:

1. As the other journeys do in short: Awa creates the project, publishes the idea and invites Marie, who opens her
   desktop.
2. Awa opens the Design from the Framing folder's Design tile: the empty state. "Demander à Koklo de proposer": the
   simulated AI's design system (Prune, Fraunces and Inter) shows as "Design system proposé par Koklo".
3. She accepts it and presses "Envoyer à Marie"; Marie opens "La charte" in "Votre projet" (her words, no hex code) and
   validates it.
4. Awa opens the validated charte, "Modifier", touches Prune and sets it to #5A2D55, "Enregistrer": revision 2, accepted
   again, which she sends to Marie; Marie has it to validate again and validates it.
5. On Écrans, Koklo proposes the list (15 screens in 3 journeys); Awa sets "Compte cliente" aside with its reason and
   presses "Valider la liste": the Écrans page lists the journeys. She opens Réserver (7 screens), then S-04's sheet,
   which shows `koklo design pull S-04`.
6. Awa creates a personal agent token (`agents.createToken` over `/rpc`), and `koklo design pull S-04` (apps/cli, run
   with that token against the stack's API) writes `.koklo/screens/S-04/brief.json` and `brief.md` in a throwaway
   folder: S-04, "Choix du créneau", the charte's revision 2.
7. From the sheet, "Ouvrir dans Maquettes": Koklo (the simulated AI) draws S-06, which Awa reviews, plays and sends to
   Marie (KO-805, KO-806). The Functional module is off in this run, so Koklo's check says the criteria of S-06's
   features cannot be read (the simulated screens name F-016 and F-011, which no spec holds): the mockups journey below
   reads them.

`test:journey` runs it fifth. Its screenshots are in
`e2e/journey-screenshots/design/`. Its boards are `FinDesign*` and `FinMarieEcrans`.

```sh
pnpm --filter @koklo/e2e exec playwright test -c playwright.design.config.ts
```

### The mockups journey of sprint 8 (KO-811)

`journey/mockups.spec.ts` runs on the same stack with the preview modules `framing`, `functional`, `design` and
`mockups` (`playwright.mockups.config.ts`), in French:

1. As the design journey does in short: Awa creates the project, publishes the idea and invites Marie; Koklo proposes
   the Functional spec (F-007 is the reminder the day before, two criteria), the charte, which Marie validates, and the
   list of screens, which Awa validates without "Compte cliente" (14 screens).
2. Awa creates a personal agent token; `koklo design pull S-05` writes `brief.md` and `instructions.md` in a throwaway
   folder; the "agent" writes `phone.html` and `desktop.html` beside them (the simulated charte, F-007's two criteria
   marked, the button to S-06), and `koklo design push S-05` sends them and prints Koklo's check: version 1, every line
   passed, "The 2 criteria of F-007 have their element."
3. Awa opens S-05 in the Mockups app from its sheet: "À relire", the check card (charte, criteria, nothing cut on the two
   supports); "Valider, envoyer à Marie".
4. Marie opens S-05 in "Votre projet" › "Les écrans" and pins a word on the button (from the keyboard: the phone's page,
   the button in "Sur", "Votre mot"); pin 1 stays. Awa reads it in the Avis tab, pin 1 on the canvas, and answers; Marie
   reads the answer under her word.
5. Marie asks a change ("Demander un changement"); S-05 is "À relire" again and Awa reads the request in Avis. In the
   Retouche tab she selects the button, changes its text and saves: version 2, which she sends to Marie again. Marie
   validates it: her validation is of version 2, on the computer and the phone.
6. The thirteen other screens are drawn (`mockups.push`), sent and validated over `/rpc`; S-05's sheet in the Design shows
   its drawn mockup, "validée par Marie"; Awa presses "Figer pour v0.1.0": "Figé pour v0.1.0."

`test:journey` runs it sixth. Its screenshots are in
`e2e/journey-screenshots/mockups/`. Its boards are `FinMaquettes*` and `FinMarieEcran*`.

```sh
pnpm --filter @koklo/e2e exec playwright test -c playwright.mockups.config.ts
```

### The deliverables journey of sprint 13 (KO-1312)

`journey/deliverables.spec.ts` runs on the same stack with the preview modules `framing`, `functional`, `review`,
`versions`, `data` and `technical` (`playwright.deliverables.config.ts`), in French:

1. As the versions journey does in short: Awa creates the project, publishes the idea and invites Marie; Koklo proposes
   the Functional spec, Awa accepts it in the Review and freezes it.
2. The Data's empty window welcomes her; Koklo proposes `L’essentiel` (6 tables in 4 domains) and the window offers
   "Relire 6 propositions". Awa accepts each domain in the Review, whose Data page then says "Les Données peuvent
   maintenant être figées pour v0.1.0"; she freezes the Data from its window, and Koklo writes the summary for the client.
3. The same for the Technical (which reads the Data); then she opens `Réserver un créneau` in the API: its generated
   contract types `creneau_id` as a uuid from the Data, with no warning. She freezes it; Koklo writes its summary.
4. v0.1.0 goes to Marie. Her sidebar holds one `Comment l’agence le construit` (KO-1265) over `Vos données` and
   `La technique`; she reads both summaries, with nothing to validate there, validates the six groups and signs.
5. v0.2.0 is opened; a field is planned for it in the frozen table `rendez_vous` over `/rpc` (the window does not offer it
   yet, KO-1256). v0.2.0's Changes tab says one change in one deliverable, `rendez_vous` modified, and its before and
   after holds the field.

It runs with the default rate limits (KO-1280): the windows share their reads, and Awa goes back to her desktop by
closing its windows rather than loading the page again, except before each Review. It prints how many calls each person
made, and the most in one minute (Awa: 267, of the 300 she is allowed). `test:journey` runs it seventh. Its screenshots
are in `e2e/journey-screenshots/deliverables/`. Its boards are `FinDonnees*`, `FinTechnique*` and
`FinMarie{Donnees,Technique}`.

```sh
pnpm --filter @koklo/e2e exec playwright test -c playwright.deliverables.config.ts
```

### The tickets-and-agents journey of sprint 9 (KO-913)

`journey/tickets.spec.ts` runs on the same stack with the preview modules `framing`, `functional`, `review`, `versions`,
`design`, `mockups`, `tickets` and `agents`, and the GitHub App's webhook secret (`playwright.tickets.config.ts`), in
French:

1. As the mockups journey does in short: the Functional spec accepted and frozen, the charte validated by Marie, the list
   of screens validated, the fourteen screens drawn, sent and validated over `/rpc`, the Design frozen; Marie validates
   the six groups and signs v0.1.0.
2. Awa presses "Générer les tickets" on the signed card: Koklo proposes the tickets in two sprints, she creates them and
   the window shows the sprints.
3. Awa invites Moussa as a developer; he arrives. His agent runs `koklo mcp` (the device grant): Moussa opens the address
   it prints, reads the consent in the Agents window and presses "Autoriser"; the agent keeps its token, never shown.
4. The agent (JSON-RPC over `/mcp`, as Claude Code speaks it) lists its tools (no `framing_freeze`), takes the first
   ticket of sprint 2 with a screen and features, reads its brief and reports its branch and tests.
5. GitHub's signed webhook opens its pull request #42 on the brief's branch: the ticket is "À relire" and its session says
   so. `koklo tickets screen push` (run from `e2e/`, which holds Playwright) measures a built page served by the test, its
   button 6 px lower: it exits 2, the pull request tab says a check blocks, Awa opens the comparison and asks the fix,
   which the agent reads in its brief. Pushed again 1 px off, the check passes.
6. A person approves and merges on GitHub: the ticket is "Terminé". The agent calling `framing_freeze` is refused
   (`kit.error.humanOnly`); Awa pauses it from the organization's Agents app and its next call is refused.
7. The other tickets carrying the ticket's first feature are moved to done; Marie opens "Avancement" and reads a feature
   ready.

It runs with the default rate limits (KO-1280, KO-1282); Moussa closes the connect page once connected, as it asks every
2 seconds (KO-1293). `test:journey` runs it eighth. Its screenshots are in
`e2e/journey-screenshots/tickets/`. Its boards are `FinTickets*`, `FinAgents*` and `FinMarieAvancement*`.

```sh
pnpm --filter @koklo/e2e exec playwright test -c playwright.tickets.config.ts
```

### The acceptance journey of sprint 10 (KO-1013)

`journey/acceptance.spec.ts` runs on the same stack with the preview modules of the tickets journey plus `acceptance`,
and the GitHub App's webhook secret (`playwright.acceptance.config.ts`), in French:

1. As the tickets journey does in short, up to v0.1.0 signed by Marie; Awa generates and creates its tickets, which are
   moved to done (the tickets journey builds one of them). After a minute's pause (the framing took the team weeks),
   Awa opens Koklo again.
2. Awa opens Recette: Koklo proposes R-1 (one scenario per criterion, at most two trials a group for Marie); she types the
   test environment, the repository and the staging commit and opens it, confirmed.
3. The CI reports its run with `koklo acceptance report --junit` (a JUnit file tagging every feature's `@TS-nnn`, and one
   feature's criteria one by one but its first), with an agent token Awa made for it. Awa invites Karim as a developer;
   he plays the one scenario no test carries: `Passé`.
4. Marie plays her trials in "Vos essais": "Ça marche" on all but two, "Ça ne marche pas" with her words on those.
5. Awa classifies the first a blocking defect: its ticket is made. It is moved to done, the CI reports the fix on a new
   commit, and Marie plays the trial again. Awa opens v0.2.0 and classifies the second a change request planned there.
6. Koklo writes the release notes when Awa opens them; she sends the report. The CI's agent token and one Marie made
   herself are refused `acceptance_sign` over MCP. Marie signs: the version may go live.
7. The release pull request's signed webhooks: `koklo/version` green on the accepted commit, red on a later one (read
   from the worker's log line `check run`, as the local Git keeps no check run).
8. Each person's calls, the screen's and the journey's own over `/rpc`, are counted: the journey fails, with the count,
   when a person's busiest minute of the acceptance goes above 240 (KO-1282's target). Locally Awa's is about 110.

`test:journey` runs it ninth, and fails if any of the nine journeys does. Its screenshots are in
`e2e/journey-screenshots/acceptance/`. Its boards are `FinRecette*`, `FinMarieEssai*`, `FinMariePV*` and
`FinBureauRecette`.

```sh
pnpm --filter @koklo/e2e exec playwright test -c playwright.acceptance.config.ts
```

### Screenshots of the journey and the boards

The journey does **not** compare its screenshots with the boards pixel by pixel. The boards are drawn with the mockups'
demo world (names, dates, fonts rendered one way) and the journey shows real data made a minute ago in two languages and
two time zones, so a comparison would only measure the data. Instead:

- each step is asserted by its key texts and states, and a screenshot is saved in `e2e/journey-screenshots/<project>/NN-step.png`
  (not committed; uploaded by CI) so a reviewer can look at the real journey beside the boards;
- the boards themselves are compared, in their demo states, by the `screens` project below (sign-in, onboarding, project,
  Idea, Team, invitation, client desktop and Koklo boards); the journey proves that the same screens work end to end.

| Journey step                                            | Boards (compared by the `screens` project)        |
| ------------------------------------------------------- | ------------------------------------------------- |
| sign-in, mailbox                                        | `FinConnexion*`                                   |
| welcome, language and time, organization, AI key, ready | `FinMiseEnRoute*`, `FinOrg*`                      |
| organization desktop, new project                       | `FinProjet*`                                      |
| idea, Koklo's proposals, publication                    | `FinIdee*`, `FinKokloPleinEcran`, `FinKokloACote` |
| Team, invitations, Léa's arrival                        | `FinEquipe*`, `FinInvitation*`, `FinArriveeLea`   |
| invite a client, people                                 | `FinProjetInviterClient`, `FinProjetPersonnes`    |
| Marie's invitation, code, language                      | `FinMarie*` (access)                              |
| Marie's desktop, idea, comment, answer                  | `FinMarieIdee*`, `FinIdeeCommentaire`             |

The privacy and legal notices (`/privacy`, `/legal`) have no board: `tests/legal-pages.spec.ts` checks them in the `app`
project (both languages, light and dark, a phone, axe) and the journey opens the privacy notice from the client side.

What the journey found, and the product still lacks (see the pull request of KO-309): an email sign-in creates a person with
no name (GitHub brings one) and there is no screen to set it, so the journey sets Awa's name through Better Auth's
`update-user` before inviting anyone.

## Screens against their boards (KO-014)

The `screens` project (`screens/screens.spec.ts`) opens each built screen in its board's demo state and compares it,
region by region, with the reference capture in `docs/screens` (pixelmatch). It runs on its own production build that
also holds the development pages (`dist-screens`, built by the Playwright web server with `VITE_KOKLO_DEV_PAGES=1`),
because the boards' demo world lives on `/dev/shell`. The deployed build never has these pages.

```sh
pnpm e2e:screens                  # all boards; `pnpm e2e:screens FinBarres` for one
pnpm --filter @koklo/e2e test     # consistency of docs/screens/index.json and the comparison rules (no browser)
```

The `a11y` project (KO-025) runs on the same build: `a11y/axe.spec.ts` audits every board state of `index.json` with
axe (WCAG 2.2 A and AA, best practices) and fails on a serious or critical violation; `a11y/keyboard.spec.ts` uses
the desktop with the keyboard alone (open Idea, write, close, back on its tile; Tab order; Skip to content; ⌘K, ⌘J,
Escape; Ctrl+` between windows; the dock back on focus in full screen; the focus ring in light and dark).

```sh
pnpm --filter @koklo/e2e exec playwright test --project a11y
```

The report (`screens-report/index.html`) shows reference, actual and overlay side by side with each region's share of
differing pixels. See `docs/screens/README.md` for `index.json`, tolerances and exporting captures.
