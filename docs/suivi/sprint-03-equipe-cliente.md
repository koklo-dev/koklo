# Sprint 3 · Équipe et cliente

**Durée** : une semaine · **Version** : v0.1.0 · **But** : l'équipe invite ses membres et sa cliente ; la cliente
entre par un code reçu par e-mail et lit l'idée. Ce sprint clôt la version v0.1.0 « Organiser ses idées ».

| Ticket | Titre | Taille |
| --- | --- | --- |
| KO-301 | Voir l'équipe et les rôles | M |
| KO-302 | Inviter des membres, avec l'aide de Koklo | M |
| KO-303 | Accepter une invitation et arriver sur son bureau | M |
| KO-304 | Inviter une cliente dans un projet | S |
| KO-305 | Connecter la cliente par un code reçu par e-mail | M |
| KO-306 | Ouvrir le bureau de la cliente | M |
| KO-307 | Laisser la cliente lire l'idée et la commenter | M |
| KO-308 | Donner à la cliente sa petite fenêtre Koklo | S |
| KO-309 | Sortir la version v0.1.0 | M |

---

### KO-301 · Voir l'équipe et les rôles

**Module** `team` · **Taille** M · **État** À faire · **Dépend de** KO-006, KO-105

**Écrans** : `FinEquipeSeule`, `FinEquipeMembres`, `FinEquipeRoles`, `FinEquipeSombre`.

**À construire**
- App Équipe (couleur rose), au niveau de l'organisation : Membres, Invitations, Rôles.
- Seul dans l'organisation : état `FinEquipeSeule` avec l'appel à inviter.
- Rôles : les six rôles en mots simples avec ce que chacun peut faire, tirés de la liste des droits (KO-006) ; ils
  s'appliquent à l'espace Produit (Développeur, Designer) ou à l'organisation (Propriétaire, Admin). Les espaces ne
  sont pas encore affichés.
- Changer le rôle d'un membre, retirer un membre (Propriétaire et Admin seulement ; le dernier Propriétaire ne peut
  pas partir).

**Critères d'acceptation**
- Soit Léa (Designer), quand elle ouvre Équipe, alors elle voit les membres sans pouvoir changer les rôles.
- Soit le seul Propriétaire, quand il essaie de se retirer, alors Koklo refuse avec une phrase claire.

**Opérations** : `team.members`, `team.roles` (lecture) ; `team.changeRole`, `team.removeMember` (droit
`team.manage`).

---

### KO-302 · Inviter des membres, avec l'aide de Koklo

**Module** `team` · **Taille** M · **État** À faire · **Dépend de** KO-301, KO-108

**Écrans** : `FinEquipeInviter`, `FinEquipeKoklo`, `FinEquipeInvitations`.

**À construire**
- Formulaire : adresses, rôle ; Koklo peut préparer les invitations à partir d'une phrase (« invite Léa en
  designer et Karim en dev »), que l'on relit avant l'envoi.
- Invitations en attente : valables 7 jours, renvoyer, annuler.

**Critères d'acceptation**
- Soit une invitation envoyée le 2 février, alors elle affiche « valable jusqu'au 9 février ».
- Soit une invitation préparée par Koklo, alors rien n'est envoyé avant le clic sur « Envoyer ».

**Opérations** : `team.invite`, `team.resendInvitation`, `team.cancelInvitation` (droit `team.manage`),
`team.proposeInvitations` (proposition, KO-208).

**Données** : invitations du plugin organisation de Better Auth.

---

### KO-303 · Accepter une invitation et arriver sur son bureau

**Module** `team` · **Taille** M · **État** À faire · **Dépend de** KO-302

**Écrans** : `FinInvitationEmail`, `FinInvitation`, `FinInvitationAccepter`, `FinInvitationArrivee`,
`FinInvitationExpiree`, `FinInvitationSombre`, `FinArriveeLea`.

**À construire**
- E-mail d'invitation ; page d'invitation ; acceptation avec GitHub ; invitation expirée (demander une nouvelle
  invitation à l'équipe).
- Arrivée : bureau selon le rôle (Léa : pas d'Inviter ni de Nouveau projet, widget « Vos agents »).

**Critères d'acceptation**
- Soit une invitation expirée, quand Léa l'ouvre, alors elle voit `FinInvitationExpiree` et peut demander une
  nouvelle invitation.
- Soit Léa arrivée, alors son bureau correspond à `FinArriveeLea`.

---

### KO-304 · Inviter une cliente dans un projet

**Module** `project-info` · **Taille** S · **État** À faire · **Dépend de** KO-107, KO-302

**Écrans** : `FinProjetInviterClient`, `FinProjetPersonnes`.

**À construire**
- Dans Infos du projet › Personnes, « Inviter un client » : adresse, société, rôle Client (valide) ou Suivi (lit).
- La société devient un espace Client (créé s'il n'existe pas) ; le projet est partagé avec cet espace ; Marie y
  reçoit son rôle (ADR 0006). L'écran ne parle pas d'espace.
- États : aucune cliente, invitation envoyée, cliente arrivée.

**Critères d'acceptation**
- Soit Marie invitée comme Client du projet Salon, alors elle ne voit aucun autre projet de l'organisation.
- Soit une seconde personne de Salon Lumière invitée sur un autre projet, alors elle rejoint le même espace Client.

**Opérations** : `project-info.inviteClient` (droit `project.manage`).

**Données** : `core_spaces` (modèle `client`), `core_shares`, `core_role_grants`.

---

### KO-305 · Connecter la cliente par un code reçu par e-mail

**Module** `core/platform` (auth) · **Taille** M · **État** À faire · **Dépend de** KO-304, KO-108

**Écrans** : `FinMarieInvitation`, `FinMarieEmail`, `FinMarieCode`, `FinMarieCodeFaux`, `FinMarieCodeSombre`.

**Pourquoi** : une cliente n'a pas de compte GitHub ; elle entre avec son adresse et un code.

**À construire**
- E-mail d'invitation de l'agence, page de saisie de l'adresse, code à 6 chiffres (Better Auth, code par e-mail),
  code faux avec nouvel essai, renvoi du code.
- Aucun pied de page technique côté cliente.

**Critères d'acceptation**
- Soit un code faux, alors l'état `FinMarieCodeFaux` s'affiche ; après 5 essais, il faut demander un nouveau code.
- Soit un code expiré (10 minutes), alors un nouveau code est proposé.

---

### KO-306 · Ouvrir le bureau de la cliente

**Module** `core/shell` · **Taille** M · **État** À faire · **Dépend de** KO-305

**Écrans** : `FinMarieArrivee`, `FinMarieIdeeBureau`.

**À construire**
- Bureau unique (une seule page, sans points) : Votre projet, Avancement, Vos essais, Votre site ; pastille sans
  organisation ; barre des 6 étapes (Votre idée, Préparation, Votre validation, Construction, Vos essais, Mise en
  ligne).
- Le bureau de Marie est celui de son espace Client : apps du modèle Client, projets partagés avec lui. Chaque module
  fournit sa vue partagée (`apps[].client`) ; les apps d'étapes à venir s'ouvrent sur l'écran
  « à venir » (KO-012).

**Critères d'acceptation**
- Soit Marie connectée, alors elle ne voit ni dock d'équipe, ni numéro de version, ni nom de sprint.

---

### KO-307 · Laisser la cliente lire l'idée et la commenter

**Module** `idea` · **Taille** M · **État** À faire · **Dépend de** KO-203, KO-306

**Écrans** : `FinMarieIdee`, `FinMarieIdeeSombre`, `FinIdeeCommentaire` (le commentaire vu par l'équipe).

**À construire**
- Votre projet › Votre idée : Besoin, Pour qui, Objectifs, en lecture.
- Marie commente une page ; le commentaire part « à l'équipe », jamais à une personne nommée ; la réponse est signée
  par qui répond.
- Côté équipe, le commentaire apparaît sur la page, avec une notification.

**Critères d'acceptation**
- Soit Marie qui commente Pour qui, alors l'écran dit « L'équipe d'Atelier Lumière reçoit votre demande ».
- Soit Awa qui répond, alors Marie voit la réponse signée « Awa ».

**Opérations** : `idea.comment` (droit `idea.comment`, donné au rôle Client), `idea.replyComment`.

**Données** : table `idea_comments` (ou commentaires génériques du cœur si un autre module en a besoin avant).

---

### KO-308 · Donner à la cliente sa petite fenêtre Koklo

**Module** `core/shell`, `core/agent` · **Taille** S · **État** À faire · **Dépend de** KO-207, KO-306

**Écrans** : `FinMarieIdeeKoklo`, `FinMarieKokloPetite`.

**À construire**
- Koklo chez Marie : petite fenêtre, ton simple, outils limités à ses droits (lire, commenter) ; « Relire votre
  idée avec Awa » propose de préparer un commentaire.

**Critères d'acceptation**
- Soit Marie qui demande à Koklo de publier l'idée, alors il répond qu'il ne peut pas et propose d'écrire à
  l'équipe.

---

### KO-309 · Sortir la version v0.1.0

**Module** dépôt · **Taille** M · **État** À faire · **Dépend de** tous les tickets des sprints 0 à 3

**À construire**
- Parcours de bout en bout dans `e2e/` : connexion, mise en route, projet, idée avec Koklo, publication, invitation
  de Léa et de Marie, commentaire de Marie, réponse d'Awa ; captures comparées à toutes les planches du parcours.
- Notes de version en français ; release-please produit `v0.1.0` ; déploiement en préproduction puis production.

**Critères d'acceptation**
- Soit le tag `v0.1.0`, alors `/health` de la production renvoie `0.1.0` et le parcours passe sur la
  préproduction.
