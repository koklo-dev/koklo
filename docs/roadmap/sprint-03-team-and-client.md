# Sprint 3 · Team and client

**Duration**: one week · **Version**: v0.1.0 · **Goal**: the team invites its members and its client; the client gets
in with a code received by email and reads the idea. This sprint closes version v0.1.0 "Organize your ideas".

| Ticket | Title | Size |
| --- | --- | --- |
| KO-301 | See the team and the roles | M |
| KO-302 | Invite members, with Koklo's help | M |
| KO-303 | Accept an invitation and land on your desktop | M |
| KO-304 | Invite a client to a project | S |
| KO-305 | Sign the client in with a code received by email | M |
| KO-306 | Open the client's desktop | M |
| KO-307 | Let the client read the idea and comment on it | M |
| KO-308 | Give the client her small Koklo window | S |
| KO-309 | Ship version v0.1.0 | M |

---

### KO-301 · See the team and the roles

**Module** `team` · **Size** M · **Status** Done · **Depends on** KO-006, KO-105

**Screens**: `FinEquipeSeule`, `FinEquipeMembres`, `FinEquipeRoles`, `FinEquipeSombre`.

**To build**
- Team app (pink), at organization level: Members, Invitations, Roles.
- Alone in the organization: `FinEquipeSeule` state with the call to invite.
- Roles: the six roles in plain words with what each can do, drawn from the permission list (KO-006); they apply to
  the Product space (Developer, Designer) or to the organization (Owner, Admin). Spaces are not shown yet.
- Change a member's role, remove a member (Owner and Admin only; the last Owner cannot leave).

**Acceptance criteria**
- Given Léa (Designer), when she opens Team, then she sees members without being able to change roles.
- Given the only Owner, when they try to remove themselves, then Koklo refuses with a clear sentence.

**Operations**: `team.members`, `team.roles` (read); `team.changeRole` (permission `team.manage`), `team.removeMember` (`team.manage` to remove someone else; every
member of the agency may remove themself, the last Owner excepted).

---

### KO-302 · Invite members, with Koklo's help

**Module** `team` · **Size** M · **Status** Done · **Depends on** KO-301, KO-108

**Screens**: `FinEquipeInviter`, `FinEquipeKoklo`, `FinEquipeInvitations`.

**To build**
- Form: addresses, role; Koklo can prepare invitations from a sentence ("invite Léa as designer and Karim as dev"),
  reviewed before sending.
- Pending invitations: valid for 7 days, resend, cancel.

**Acceptance criteria**
- Given an invitation sent on February 2, then it shows "valable jusqu'au 9 février".
- Given an invitation prepared by Koklo, then nothing is sent before the click on "Envoyer".

**Operations**: `team.invite`, `team.resendInvitation`, `team.cancelInvitation` (permission `team.manage`),
`team.proposeInvitations` (proposal, KO-208).

**Data**: invitations of the Better Auth organization plugin.

---

### KO-303 · Accept an invitation and land on your desktop

**Module** `team` · **Size** M · **Status** Done · **Depends on** KO-302

**Screens**: `FinInvitationEmail`, `FinInvitation`, `FinInvitationAccepter`, `FinInvitationArrivee`,
`FinInvitationLangue`, `FinInvitationExpiree`, `FinInvitationSombre`, `FinArriveeLea`.

**To build**
- Invitation email; invitation page; acceptance with the invited address (the link signs the person in, KO-101),
  GitHub offered as an option; expired invitation (ask the team for a new one).
- Before the arrival, the "Langue et heure" step (KO-110) for the new member.
- Arrival: desktop according to the role (Léa: no Invite nor New project, "Vos agents" widget).

**Acceptance criteria**
- Given an expired invitation, when Léa opens it, then she sees `FinInvitationExpiree` and can ask for a new
  invitation.
- Given Léa has arrived, then her desktop matches `FinArriveeLea`.

---

### KO-304 · Invite a client to a project

**Module** `project-info` · **Size** S · **Status** Done · **Depends on** KO-107, KO-302

**Screens**: `FinProjetInviterClient`, `FinProjetPersonnes`, `FinProjetCreation`, `FinProjetSombre`.

**To build**
- In Project info › People, "Inviter un client": address, company, Client role (validates) or Viewer role (reads).
- The company becomes a Client space (created if it does not exist); the project is shared with that space; Marie
  gets her role there (ADR 0006). The screen does not mention spaces.
- States: no client, invitation sent, client has arrived.
- A client named in the new project window (KO-106) is kept with the project's creation (`project_creations`): send
  that invitation, and show it as "Invitation envoyée à Marie" in the creation steps (board `FinProjetCreation`); the
  joined client's line shows her company's role ("gérante du Salon Lumière", board `FinProjetSombre`).

**Acceptance criteria**
- Given Marie invited as Client of the Salon project, then she sees no other project of the organization.
- Given a second person from Salon Lumière invited to another project, then they join the same Client space.

**Operations**: `project-info.inviteClient`, `project-info.cancelClientInvitation`, `project-info.removeClient` (permission
`project.manage`).

**Data**: `core_spaces` (template `client`), `core_shares`, `core_role_grants`.

---

### KO-305 · Sign the client in with a code received by email

**Module** `core/platform` (auth) · **Size** M · **Status** Done · **Depends on** KO-304, KO-108

**Screens**: `FinMarieInvitation`, `FinMarieEmail`, `FinMarieCode`, `FinMarieCodeFaux`, `FinMarieLangue`,
`FinMarieCodeSombre`.

**Why**: a client has no GitHub account; she gets in with her address and a code, through the same email sign-in
as the team (KO-101).

**To build**
- Invitation email from the agency, address page, 6-digit code (Better Auth email code), wrong code with retry,
  resend.
- No technical footer on the client side.
- After the code, the short "Langue et heure" step (KO-110), then the arrival screen.

**Acceptance criteria**
- Given a wrong code, then the `FinMarieCodeFaux` state shows; after 5 attempts, a new code must be requested.
- Given an expired code (10 minutes), then a new code is offered.

---

### KO-306 · Open the client's desktop

**Module** `core/shell` · **Size** M · **Status** Done · **Depends on** KO-305

**Screens**: `FinMarieArrivee`, `FinMarieIdeeBureau`.

**To build**
- A single desktop (one page, no dots): Votre projet, Avancement, Vos essais, Votre site; badge without an
  organization; bar of the 6 stages (Votre idée, Préparation, Votre validation, Construction, Vos essais, Mise en
  ligne).
- Marie's desktop is her Client space's desktop: apps of the Client template, projects shared with it. Each module
  provides its shared view (`apps[].client`); apps of later stages open on the "coming up" screen (KO-012).

**Acceptance criteria**
- Given Marie signed in, then she sees no team dock, no version number and no sprint name.

---

### KO-307 · Let the client read the idea and comment on it

**Module** `idea` · **Size** M · **Status** Done · **Depends on** KO-203, KO-306

**Screens**: `FinMarieIdee`, `FinMarieIdeeSombre`, `FinIdeeCommentaire` (the comment as seen by the team).

**To build**
- Votre projet › Votre idée: Besoin, Pour qui, Objectifs, read-only.
- Marie comments on a page; the comment goes "to the team", never to a named person; the answer is signed by whoever
  answers.
- On the team side, the comment shows on the page, with a notification.

**Acceptance criteria**
- Given Marie commenting on Pour qui, then the screen says "L'équipe d'Atelier Lumière reçoit votre demande".
- Given Awa answering, then Marie sees the answer signed "Awa".

**Operations**: `idea.comment` (permission `idea.comment`, given to the Client role), `idea.replyComment`.

**Data**: table `idea_comments` (or generic core comments if another module needs them first).

---

### KO-308 · Give the client her small Koklo window

**Module** `core/shell`, `core/agent` · **Size** S · **Status** Done · **Depends on** KO-207, KO-306

**Screens**: `FinMarieIdeeKoklo`, `FinMarieKokloPetite`.

**To build**
- Koklo for Marie: small window, plain tone, tools limited to her permissions (read, comment); "Relire votre idée
  avec Awa" offers to prepare a comment.

**Acceptance criteria**
- Given Marie asking Koklo to publish the idea, then it answers that it cannot and offers to write to the team.

---

### KO-309 · Ship version v0.1.0

**Module** repository · **Size** M · **Status** In review · **Depends on** all tickets of sprints 0 to 3

**To build**
- [x] End-to-end journey in `e2e/journey`: sign-in, onboarding, project, idea with Koklo, publication, inviting Léa and
  Marie, Marie's comment, Awa's answer, against the real stack, in English in `America/Toronto` and in French. Key
  texts are asserted and a screenshot is kept at each step; the boards are compared by the `screens` project, not
  pixel by pixel in the journey (see `e2e/README.md`).
- [x] `/health` answers the version of the release (`version.txt`, kept by release-please).
- [x] Release notes in English (`docs/releases/v0.1.0.md`); release-please is set (`initial-version: 0.1.0`) so
  that the first release is `v0.1.0`, not `1.0.0` (`docs/releases/README.md`).
- [x] Privacy notice and legal notice pages, in French and English, at `/privacy` and `/legal`; the operator's facts
  are placeholders until filled in (`docs/legal.md`).
- [ ] To do, in the infrastructure repository (not in this one): daily encrypted database backups kept off the
  server, and one restore tested on staging and written down there.
- [ ] To do after promotion to `main`: release-please opens the `v0.1.0` release pull request; merging it creates the
  tag `v0.1.0`, which deploys to production (staging deploys on each push to `develop`). The operator's facts in
  `KOKLO_OPERATOR` must be set on the production server before that (`docs/legal.md`).

**Acceptance criteria**
- Given the `v0.1.0` tag, then production's `/health` returns `0.1.0` and the journey passes on staging. *(`/health`
  and the journey are built and tested; the tag, staging and production wait for the release.)*
- Given yesterday's backup, when restored on staging, then Awa's desktop opens with her projects. *(To do, infrastructure
  repository.)*
- Given the journey run with an English browser in `America/Toronto`, then every screen is in English with local
  times. *(Done: the `english-toronto` project of the journey.)*
