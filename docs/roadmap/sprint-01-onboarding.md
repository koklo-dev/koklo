# Sprint 1 · Getting into Koklo

**Duration**: one week · **Version**: v0.1.0 · **Goal**: an agency arrives (by email or GitHub), creates its
organization, connects its AI key and creates its first project.

A good part of the server already exists (Better Auth, organizations, GitHub App, encrypted AI keys): this sprint
ports it to the Kit and builds the screens from the mockups.

| Ticket | Title | Size |
| --- | --- | --- |
| KO-101 | Sign in with an email link or with GitHub | M |
| KO-102 | Welcome on first sign-in and pick an organization on return | S |
| KO-103 | Create the organization during onboarding | M |
| KO-104 | Connect an AI key during onboarding | M |
| KO-105 | Land on the organization's desktop | L |
| KO-106 | Create a project and its repository | L |
| KO-107 | Open the project desktop and its information | M |
| KO-108 | Send Koklo's emails (needed first by KO-101) | M |
| KO-110 | Confirm language, time zone and formats during onboarding | S |

---

### KO-101 · Sign in with an email link or with GitHub

**Module** `core/platform` (auth), `apps/web` · **Size** M · **Status** In review · **Depends on** KO-009, KO-108

**Screens**: `FinConnexion`, `FinConnexionLien`, `FinConnexionEmailLien`, `FinConnexionLienExpire`,
`FinConnexionRedirection`, `FinConnexionAnnulee`, `FinConnexionErreur`, `FinConnexionSombre`.

**Why**: not everyone in an agency is a developer. A project manager, a designer or a founder must get in with their
email address alone; GitHub is a shortcut for those who have it, never a requirement (Jo, 2026-12-14).

**To build**
- Sign-in page: an email field with "Recevoir un lien de connexion" first, then "Continuer avec GitHub" as a second
  option. The same page serves the team and the clients.
- Email sign-in with Better Auth (`magicLink` and `emailOTP` plugins): one email holding both a link and a 6-digit
  code, so a person who reads their email on their phone can type the code on their computer. Link and code valid
  15 minutes, single use; rate-limited (KO-026).
- "Vérifiez votre boîte mail" state with the address, "Renvoyer" (after 60 s) and "Changer d'adresse".
- An unknown address creates the account on first sign-in (then onboarding, KO-102), unless the instance is set to
  invitation only (`KOKLO_SIGNUP=invite-only`, for private instances).
- One account per email address: signing in with GitHub when the GitHub account's verified email matches an existing
  account links the two (Better Auth account linking, verified emails only). A person can link or unlink GitHub
  later in Settings › My account, as long as one way to sign in remains.
- GitHub states kept: redirecting, cancelled at GitHub (back with a sentence and a retry button), GitHub error.
- Being signed in with GitHub is never required to use Koklo. It is needed only to connect the organization to
  GitHub (GitHub App installation, by an Owner or Admin) and for features that act as the person on GitHub; those
  screens ask for it when needed.

**Acceptance criteria**
- Given a person without GitHub, when she enters her address and opens the link, then she is signed in and starts
  onboarding.
- Given the email opened on a phone, when the person types the 6-digit code on the computer, then she is signed in
  there.
- Given a link used twice or older than 15 minutes, then it is refused with "Ce lien a expiré" and a button to get a
  new one.
- Given an account created by email, when the person later signs in with GitHub whose verified email is the same,
  then she lands in the same account.
- Given a person who cancels at GitHub, when they come back, then they see the `FinConnexionAnnulee` state and can
  retry.

**States to cover**: email sent, wrong or expired code, redirecting, cancelled, error, dark, phone.

**Operations**: none new (Better Auth).

**Out of scope**: passkeys (later, same page); single sign-on (SAML, OIDC) for large organizations, with the hosted
offer.

---

### KO-102 · Welcome on first sign-in and pick an organization on return

**Module** `core/platform`, `apps/web` · **Size** S · **Status** In review · **Depends on** KO-101

**Screens**: `FinConnexionBienvenue`, `FinConnexionRetour`.

**To build**
- First sign-in: welcome screen "le compte est fait", next steps announced (language and time, organization,
  AI key).
- A returning person who belongs to several organizations picks one, remembered as the active organization.
- The welcome screen is already in the browser's language (KO-022); the person confirms it at the next step
  (KO-110).

**Acceptance criteria**
- Given a person in two organizations, when they sign in again, then they pick the organization and land on its
  desktop.
- Given a person in a single organization, then they land straight on its desktop.

**Operations**: `team.setActiveOrganization` (permission `team.read`).

---

### KO-103 · Create the organization during onboarding

**Module** `team` · **Size** M · **Status** In review · **Depends on** KO-110, KO-006

**Screens**: `FinMiseEnRouteOrganisation`, `FinMiseEnRouteAdresse`, `FinMiseEnRouteSombre`.

**To build**
- "Étape 3 sur 4": organization name, address suggested from the name, address already taken flagged with a
  suggestion, "Langue des projets" (the owner's language by default; stored as the organization's
  `default_locale` and used for new projects, KO-106). The organization's default time zone is the owner's.

**Acceptance criteria**
- Given an address already taken, when the person types it, then the `FinMiseEnRouteAdresse` state shows with another
  address suggested.
- Given the organization created, then the person is its Owner and a Product space ("Produit", renamable later) is
  created with them as lead. No screen mentions spaces yet.

**Operations**: `team.createOrganization` (any signed-in person without an organization), `team.checkSlug` (read).

**Data**: existing Better Auth tables (`organizations`, `members`); `core_spaces`, `core_role_grants` (KO-006).

---

### KO-104 · Connect an AI key during onboarding

**Module** `settings` · **Size** M · **Status** In review · **Depends on** KO-103

**Screens**: `FinMiseEnRouteIA`, `FinMiseEnRouteCleRefusee`, `FinMiseEnRouteCleOK`, `FinMiseEnRoutePrete`.

**Why**: Koklo only uses the agency's key; the agency must know right away whether it works.

**To build**
- Step 4: pick one of six providers, enter the key, check it with a test sentence, "Plus tard".
- Key refused: the provider's message turned into a plain sentence; key accepted: default model shown.
- "Ready" screen leading to the desktop.

**Acceptance criteria**
- Given an invalid key, when the person confirms, then the `FinMiseEnRouteCleRefusee` state shows and the key is not
  saved.
- Given "Plus tard", then the person lands on the desktop, and Koklo, when opened, says it needs a key.
- Given a saved key, then the screen only shows its last four characters.

**Operations**: `settings.setAiKey`, `settings.verifyAiKey`, `settings.listAiKeys`, `settings.removeAiKey`
(permission `settings.manage`), taken from `settings.saveLlmKey`, `settings.listLlmKeys` and `settings.removeLlmKey`
(operation ids are `module.camelCase`, so the dotted names of the first draft became these).

---

### KO-105 · Land on the organization's desktop

**Module** `core/shell`, `team`, `project-info` · **Size** L · **Status** In review · **Depends on** KO-010, KO-104

**Screens**: `FinOrgPremierJour`, `FinOrg`, `FinOrgActions`, `FinOrgNotifications`, `FinOrgSombre`.

**To build**
- First day: "Premiers pas" block (create a project, invite the team, connect GitHub).
- Afterwards: "À décider dans vos projets", Team and "Koklo ce mois-ci" widgets, projects as icons and a "Nouveau
  projet" tile.
- Organization dock (Team, Agents, Activity | Settings).
- Notification when the GitHub token has expired, with the action to renew it.

**Acceptance criteria**
- Given an organization with no project, then "Premiers pas" shows; once the first project is created, it gives way
  to "À décider dans vos projets".
- Given a GitHub installation whose token has expired, then a notification appears in the bell.

**Operations**: `projects.list`, `team.summary`, `agent.monthlyUsage` (read).

---

### KO-106 · Create a project and its repository

**Module** `project-info` · **Size** L · **Status** In review · **Depends on** KO-105

**Screens**: `FinProjetNouveau`, `FinProjetCreation`, `FinProjetPret`, `FinProjetSansClient`, `FinProjetSombre`.

**Why**: a project is born with its spec repository, without going through GitHub by hand.

**To build**
- New project window: name, optional sentence, optional client, repository created by Koklo or linked.
- Creation steps shown while the worker creates the repository and lays down the initial spec (no GitHub call inside
  the request).
- "Ouvrir le projet" at the end; without a client, the project opens anyway and offers to invite one later.
- The project gets a content language, the organization's language by default (ADR 0007): Koklo writes the spec in
  it, whatever each reader's interface language. Not shown in the window in v0.1.0; changeable over MCP.

**Acceptance criteria**
- Given `GIT_MODE=local`, when creating a project, then a bare repository is created under `.koklo/git/` and the
  project opens.
- Given a GitHub outage during creation, then the failed step is flagged with "Réessayer" and nothing is lost.

**Operations**: `projects.create` (permission `projects.create`), `projects.creationStatus` (read). The project
belongs to the person's Product space. Built with them: `projects.retryCreation` ("Réessayer"),
`projects.setContentLanguage` (the MCP door for the content language) and `projects.people` (read), which feeds the
Personnes page of Project info. A client named in the window is kept with the creation and shown as "à inviter"; the
invitation itself is KO-304. Project info belongs to the agency's roles (permission `project-info.team`, which the
client side's `*.read` does not match): a Client does not see the app, and its pages read the repository from
`projects.list`, never from `projects.creationStatus` (permission `project.manage`).

**Data**: existing `projects` table; job `project-info.create-repository`.

---

### KO-107 · Open the project desktop and its information

**Module** `core/shell`, `project-info` · **Size** M · **Status** In review · **Depends on** KO-106

**Screens**: `FinBureauCadrage`, `FinProjetPersonnes`.

**To build**
- Project desktop: journey apps, breadcrumb project → organization, version badge.
- Each app's stage line ("Sprint 2 · 9 sur 14 terminés"), under its tile and given to the shell as `appStatus`:
  search ⌘K shows it under the app and suggests the apps of the project's stage (`current`) when the query names none.
- The organization desktop's project tiles: the project's colour and its version and stage line ("v0.1.0 ·
  construction"), which `projects.list` does not return yet (boards `FinOrg*`).
- Project info (click on the project name): overview (name, sentence, repository, sync) and people (the agency, the
  client side).

**Acceptance criteria**
- Given a click on the project name, then Project info opens on the overview.

**Operations**: `projects.get` (read, `project.read`), `projects.update` (write, `project.manage`: Owner and Admin; name
and sentence only, the repository and the spec files keep the name written at creation). `projects.people` exists since
KO-106, read only. A `Project` now carries `color` (derived from its id), `version` (the constant `0.1.0` until the
Versions app) and `stage` (`framing` once `idea.published` exists, else `idea`); `version` and `stage` are null for the
client side, server-side.

**Follow-ups declared**: KO-1206 (version switcher in the badge), KO-1207 (fill the project desktop from the modules),
KO-1208 (dark project tile colours).

**Also from KO-106's boards**: Project info's left bar shows the subtitle "Le projet en bref" and a count on
"Personnes"; the top bar shows the version badge next to the project name; the dock does not list Project info's tile
while its window is open.

**Out of scope**: inviting a client (KO-304); the rest of Project info waits for its mockup.

---

### KO-108 · Send Koklo's emails

**Module** `core/platform` (`mail` port) · **Size** M · **Status** In review · **Depends on** KO-002

**To build**
- `mail` port in the Kit; SMTP adapter (nodemailer); React Email templates (sign-in link, invitation, client code),
  in the organization's colours when they exist, in the recipient's language and time zone (KO-024).
- Mailpit in `docker-compose.yml` to see emails in development.
- Sent by a pg-boss job with retries, never inside the request.

**Acceptance criteria**
- Given the SMTP server down, then the email is retried and the action that requested it still succeeds.

---

### KO-110 · Confirm language, time zone and formats during onboarding

**Module** `core/platform`, `apps/web` · **Size** S · **Status** In review · **Depends on** KO-022, KO-023, KO-102

**Screens**: `FinMiseEnRouteLangue`, `FinMiseEnRouteFuseau`, `FinInvitationLangue` (KO-303), `FinMarieLangue`
(KO-305).

**Why**: a wrong time zone silently shifts every deadline and meeting; detection is a guess, the person confirms it
once, in one click (ADR 0007).

**To build**
- One shared step component, "Langue et heure", pre-filled from the browser: interface language (with a "Votre
  navigateur" tag), time zone with an "Automatique" switch and the current local time, format region with a live
  example ("mardi 3 mars 2026 à 14:30 · 1 234,56 €").
- Time zone search by city, country or offset (`lom` finds Lomé and Colombo), each result with its offset and local
  time; turning automatic off keeps the chosen zone even when the browser moves. `account.setPreferences` takes an
  optional `timeZoneAutomatic` (true when absent, returned by `me.get`): on, the browser's zone is used and the chosen
  one only serves where no browser tells (emails, jobs); off, the chosen zone is kept.
- Agency owner: "Étape 2 sur 4 · le compte est fait", between the welcome (KO-102) and the organization (KO-103).
  Invited member: same step after accepting, button "C'est bon, ouvrir mon bureau". Client: shorter version
  (language and time zone, no formats), after the code, button "C'est bon, continuer".
- Confirming calls `account.setPreferences` (KO-022). Changing the language re-renders the step at once.

**Acceptance criteria**
- Given a browser in `fr-FR` and `Europe/Paris`, when Awa reaches the step, then Français, Paris (UTC+1) and France
  are already selected and "Continuer" saves them.
- Given Awa searches `lom` and picks Lomé, then the switch turns off and her account stores `Africa/Lome`.
- Given Marie after her code, then she sees the short version and lands on her arrival screen after confirming.
- Given a person who closes the tab at this step, then the detected values still apply and the step shows again at
  the next sign-in.

**States to cover**: pre-filled, time zone search, client version, dark, phone.

**Operations**: `account.setPreferences` (KO-022).
