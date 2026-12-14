# Sprint 1 · Getting into Koklo

**Duration**: one week · **Version**: v0.1.0 · **Goal**: an agency arrives, creates its organization, connects its AI
key and creates its first project.

A good part of the server already exists (Better Auth, organizations, GitHub App, encrypted AI keys): this sprint
ports it to the Kit and builds the screens from the mockups.

| Ticket | Title | Size |
| --- | --- | --- |
| KO-101 | Sign in with GitHub | M |
| KO-102 | Welcome on first sign-in and pick an organization on return | S |
| KO-103 | Create the organization during onboarding | M |
| KO-104 | Connect an AI key during onboarding | M |
| KO-105 | Land on the organization's desktop | L |
| KO-106 | Create a project and its repository | L |
| KO-107 | Open the project desktop and its information | M |
| KO-108 | Send Koklo's emails | M |

---

### KO-101 · Sign in with GitHub

**Module** `core/platform` (auth), `apps/web` · **Size** M · **Status** To do · **Depends on** KO-009

**Screens**: `FinConnexion`, `FinConnexionRedirection`, `FinConnexionAnnulee`, `FinConnexionErreur`,
`FinConnexionSombre`.

**Why**: an agency's team gets in with one click, with the account they already use for their code.

**To build**
- Sign-in page: a single "Continuer avec GitHub" button for the team; one line for agency clients pointing to the
  link received by email; no other method in production.
- States: redirecting, sign-in cancelled at GitHub (back with a sentence and a retry button), GitHub error (message
  and retry).
- In development, the email sign-in link stays available (already in place).

**Acceptance criteria**
- Given a person who cancels at GitHub, when they come back, then they see the `FinConnexionAnnulee` state and can
  retry.
- Given `NODE_ENV=production`, then the email sign-in link is not offered to the team.

**States to cover**: redirecting, cancelled, error, dark.

**Operations**: none new (Better Auth).

**Out of scope**: the client's sign-in with a code (KO-305).

---

### KO-102 · Welcome on first sign-in and pick an organization on return

**Module** `core/platform`, `apps/web` · **Size** S · **Status** To do · **Depends on** KO-101

**Screens**: `FinConnexionBienvenue`, `FinConnexionRetour`.

**To build**
- First sign-in: welcome screen "le compte est fait", next steps announced (organization, AI key).
- A returning person who belongs to several organizations picks one, remembered as the active organization.
- On first sign-in, the browser's language and time zone are saved to the account without a question (KO-022);
  the welcome screen is already in that language.

**Acceptance criteria**
- Given a person in two organizations, when they sign in again, then they pick the organization and land on its
  desktop.
- Given a person in a single organization, then they land straight on its desktop.

**Operations**: `team.setActiveOrganization` (permission `team.read`).

---

### KO-103 · Create the organization during onboarding

**Module** `team` · **Size** M · **Status** To do · **Depends on** KO-102, KO-006

**Screens**: `FinMiseEnRoute`, `FinMiseEnRouteAdresse`, `FinMiseEnRouteSombre`.

**To build**
- "Étape 2 sur 3 · le compte est fait": organization name, address suggested from the name, address already taken
  flagged with a suggestion.

**Acceptance criteria**
- Given an address already taken, when the person types it, then the `FinMiseEnRouteAdresse` state shows with another
  address suggested.
- Given the organization created, then the person is its Owner and a Product space ("Produit", renamable later) is
  created with them as lead. No screen mentions spaces yet.

**Operations**: `team.createOrganization` (any signed-in person without an organization), `team.checkSlug` (read).

**Data**: existing Better Auth tables (`organizations`, `members`); `core_spaces`, `core_role_grants` (KO-006).

---

### KO-104 · Connect an AI key during onboarding

**Module** `settings` · **Size** M · **Status** To do · **Depends on** KO-103

**Screens**: `FinMiseEnRouteIA`, `FinMiseEnRouteCleRefusee`, `FinMiseEnRouteCleOK`, `FinMiseEnRoutePrete`.

**Why**: Koklo only uses the agency's key; the agency must know right away whether it works.

**To build**
- Step 3: pick one of six providers, enter the key, check it with a test sentence, "Plus tard".
- Key refused: the provider's message turned into a plain sentence; key accepted: default model shown.
- "Ready" screen leading to the desktop.

**Acceptance criteria**
- Given an invalid key, when the person confirms, then the `FinMiseEnRouteCleRefusee` state shows and the key is not
  saved.
- Given "Plus tard", then the person lands on the desktop, and Koklo, when opened, says it needs a key.
- Given a saved key, then the screen only shows its last four characters.

**Operations**: `settings.aiKeys.set`, `settings.aiKeys.verify`, `settings.aiKeys.list`, `settings.aiKeys.remove`
(permission `settings.manage`), taken from `settings.llm.*`.

---

### KO-105 · Land on the organization's desktop

**Module** `core/shell`, `team`, `project-info` · **Size** L · **Status** To do · **Depends on** KO-010, KO-104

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

**Module** `project-info` · **Size** L · **Status** To do · **Depends on** KO-105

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
belongs to the person's Product space.

**Data**: existing `projects` table; job `project-info.create-repository`.

---

### KO-107 · Open the project desktop and its information

**Module** `core/shell`, `project-info` · **Size** M · **Status** To do · **Depends on** KO-106

**Screens**: `FinBureauCadrage`, `FinProjetPersonnes`.

**To build**
- Project desktop: journey apps, breadcrumb project → organization, version badge.
- Project info (click on the project name): overview (name, sentence, repository, sync) and people (the agency, the
  client side).

**Acceptance criteria**
- Given a click on the project name, then Project info opens on the overview.

**Operations**: `projects.get`, `projects.update`, `projects.people`.

**Out of scope**: inviting a client (KO-304); the rest of Project info waits for its mockup.

---

### KO-108 · Send Koklo's emails

**Module** `core/platform` (`mail` port) · **Size** M · **Status** To do · **Depends on** KO-002

**To build**
- `mail` port in the Kit; SMTP adapter (nodemailer); React Email templates (sign-in link, invitation, client code),
  in the organization's colours when they exist, in the recipient's language and time zone (KO-024).
- Mailpit in `docker-compose.yml` to see emails in development.
- Sent by a pg-boss job with retries, never inside the request.

**Acceptance criteria**
- Given the SMTP server down, then the email is retried and the action that requested it still succeeds.
