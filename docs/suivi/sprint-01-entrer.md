# Sprint 1 · Entrer dans Koklo

**Durée** : une semaine · **Version** : v0.1.0 · **But** : une agence arrive, crée son organisation, branche sa clé
d'IA et crée son premier projet.

Une bonne partie du serveur existe déjà (Better Auth, organisations, application GitHub, clés d'IA chiffrées) :
ce sprint la porte sur le Kit et construit les écrans de la finition.

| Ticket | Titre | Taille |
| --- | --- | --- |
| KO-101 | Se connecter avec GitHub | M |
| KO-102 | Accueillir à la première connexion et choisir son organisation au retour | S |
| KO-103 | Créer son organisation pendant la mise en route | M |
| KO-104 | Brancher sa clé d'IA pendant la mise en route | M |
| KO-105 | Arriver sur le bureau de l'organisation | L |
| KO-106 | Créer un projet et son dépôt | L |
| KO-107 | Ouvrir le bureau du projet et ses informations | M |
| KO-108 | Envoyer les e-mails de Koklo | M |

---

### KO-101 · Se connecter avec GitHub

**Module** `core/platform` (auth), `apps/web` · **Taille** M · **État** À faire · **Dépend de** KO-009

**Écrans** : `FinConnexion`, `FinConnexionRedirection`, `FinConnexionAnnulee`, `FinConnexionErreur`,
`FinConnexionSombre`.

**Pourquoi** : l'équipe d'une agence entre en un clic, avec le compte qu'elle utilise déjà pour son code.

**À construire**
- Page de connexion : un seul bouton « Continuer avec GitHub » pour l'équipe ; une ligne pour les clientes d'agence
  qui renvoie vers le lien reçu par e-mail ; pas d'autre méthode en production.
- États : redirection en cours, connexion annulée chez GitHub (retour avec phrase et bouton pour réessayer), erreur
  de GitHub (message et réessai).
- En développement, le lien de connexion par e-mail reste disponible (déjà en place).

**Critères d'acceptation**
- Soit une personne qui annule chez GitHub, quand elle revient, alors elle voit l'état `FinConnexionAnnulee` et
  peut réessayer.
- Soit `NODE_ENV=production`, alors le lien de connexion par e-mail n'est pas proposé à l'équipe.

**États à couvrir** : redirection, annulée, erreur, sombre.

**Opérations** : aucune nouvelle (Better Auth).

**Hors périmètre** : la connexion de la cliente par code (KO-305).

---

### KO-102 · Accueillir à la première connexion et choisir son organisation au retour

**Module** `core/platform`, `apps/web` · **Taille** S · **État** À faire · **Dépend de** KO-101

**Écrans** : `FinConnexionBienvenue`, `FinConnexionRetour`.

**À construire**
- Première connexion : écran de bienvenue « le compte est fait », étapes suivantes annoncées (organisation, clé
  d'IA).
- Retour d'une personne membre de plusieurs organisations : choix de l'organisation, mémorisé comme organisation
  active.

**Critères d'acceptation**
- Soit une personne membre de deux organisations, quand elle se reconnecte, alors elle choisit l'organisation et
  arrive sur son bureau.
- Soit une personne membre d'une seule organisation, alors elle arrive directement sur son bureau.

**Opérations** : `team.setActiveOrganization` (droit `team.read`).

---

### KO-103 · Créer son organisation pendant la mise en route

**Module** `team` · **Taille** M · **État** À faire · **Dépend de** KO-102

**Écrans** : `FinMiseEnRoute`, `FinMiseEnRouteAdresse`, `FinMiseEnRouteSombre`.

**À construire**
- « Étape 2 sur 3 · le compte est fait » : nom de l'organisation, adresse proposée à partir du nom, adresse déjà
  prise signalée avec une proposition.

**Critères d'acceptation**
- Soit une adresse déjà prise, quand la personne la saisit, alors l'état `FinMiseEnRouteAdresse` s'affiche avec une
  autre adresse proposée.
- Soit l'organisation créée, alors la personne en est Propriétaire et un espace Produit (« Produit », renommable plus
  tard) est créé, dont elle est responsable. Aucun écran ne parle encore d'espace.

**Opérations** : `team.createOrganization` (droit : toute personne connectée sans organisation),
`team.checkSlug` (lecture).

**Données** : tables Better Auth existantes (`organizations`, `members`) ; `core_spaces`, `core_role_grants`
(KO-006).

---

### KO-104 · Brancher sa clé d'IA pendant la mise en route

**Module** `settings` · **Taille** M · **État** À faire · **Dépend de** KO-103

**Écrans** : `FinMiseEnRouteIA`, `FinMiseEnRouteCleRefusee`, `FinMiseEnRouteCleOK`, `FinMiseEnRoutePrete`.

**Pourquoi** : Koklo n'utilise que la clé de l'agence ; elle doit savoir tout de suite si elle marche.

**À construire**
- Étape 3 : choix parmi les six fournisseurs, saisie de la clé, vérification par une phrase de test, « Plus tard ».
- Clé refusée : message du fournisseur traduit en phrase simple ; clé acceptée : modèle par défaut affiché.
- Écran « prête » qui mène au bureau.

**Critères d'acceptation**
- Soit une clé invalide, quand la personne valide, alors l'état `FinMiseEnRouteCleRefusee` s'affiche et la clé n'est
  pas enregistrée.
- Soit « Plus tard », alors la personne arrive sur le bureau et Koklo dit, quand on l'ouvre, qu'il lui faut une clé.
- Soit une clé enregistrée, alors l'écran ne montre que ses quatre derniers caractères.

**Opérations** : `settings.aiKeys.set`, `settings.aiKeys.verify`, `settings.aiKeys.list`, `settings.aiKeys.remove`
(droit `settings.manage`), reprises de `settings.llm.*`.

---

### KO-105 · Arriver sur le bureau de l'organisation

**Module** `core/shell`, `team`, `project-info` · **Taille** L · **État** À faire · **Dépend de** KO-010, KO-104

**Écrans** : `FinOrgPremierJour`, `FinOrg`, `FinOrgActions`, `FinOrgNotifications`, `FinOrgSombre`.

**À construire**
- Premier jour : bloc « Premiers pas » (créer un projet, inviter l'équipe, brancher GitHub).
- Ensuite : « À décider dans vos projets », widgets Équipe et « Koklo ce mois-ci », projets en icônes et tuile
  « Nouveau projet ».
- Dock de l'organisation (Équipe, Agents, Journal | Réglages).
- Notification quand le jeton GitHub a expiré, avec l'action pour le renouveler.

**Critères d'acceptation**
- Soit une organisation sans projet, alors « Premiers pas » s'affiche ; dès le premier projet créé, il laisse place
  à « À décider dans vos projets ».
- Soit une installation GitHub dont le jeton a expiré, alors une notification apparaît dans la cloche.

**Opérations** : `projects.list`, `team.summary`, `agent.monthlyUsage` (lecture).

---

### KO-106 · Créer un projet et son dépôt

**Module** `project-info` · **Taille** L · **État** À faire · **Dépend de** KO-105

**Écrans** : `FinProjetNouveau`, `FinProjetCreation`, `FinProjetPret`, `FinProjetSansClient`, `FinProjetSombre`.

**Pourquoi** : un projet naît avec son dépôt de spec, sans passer par GitHub à la main.

**À construire**
- Fenêtre Nouveau projet : nom, phrase facultative, client facultatif, dépôt créé par Koklo ou relié.
- Étapes de création affichées pendant que le worker crée le dépôt et pose la spec initiale (pas d'appel à GitHub
  dans la requête).
- « Ouvrir le projet » à la fin ; sans client, le projet s'ouvre quand même et propose d'en inviter un plus tard.

**Critères d'acceptation**
- Soit `GIT_MODE=local`, quand on crée un projet, alors un dépôt nu est créé sous `.koklo/git/` et le projet s'ouvre.
- Soit une panne de GitHub pendant la création, alors l'étape en échec est signalée avec « Réessayer » et rien n'est
  perdu.

**Opérations** : `projects.create` (droit `projects.create`), `projects.creationStatus` (lecture). Le projet
appartient à l'espace Produit de la personne.

**Données** : table `projects` existante ; tâche `project-info.create-repository`.

---

### KO-107 · Ouvrir le bureau du projet et ses informations

**Module** `core/shell`, `project-info` · **Taille** M · **État** À faire · **Dépend de** KO-106

**Écrans** : `FinBureauCadrage`, `FinProjetPersonnes`.

**À construire**
- Bureau du projet : apps du parcours, fil d'Ariane projet → organisation, pastille de version.
- Infos du projet (clic sur le nom du projet) : aperçu (nom, phrase, dépôt, synchronisation) et personnes (L'agence,
  Côté client).

**Critères d'acceptation**
- Soit un clic sur le nom du projet, alors Infos du projet s'ouvre sur l'aperçu.

**Opérations** : `projects.get`, `projects.update`, `projects.people`.

**Hors périmètre** : inviter un client (KO-304) ; le reste d'Infos du projet attend sa maquette.

---

### KO-108 · Envoyer les e-mails de Koklo

**Module** `core/platform` (port `mail`) · **Taille** M · **État** À faire · **Dépend de** KO-002

**À construire**
- Port `mail` du Kit ; adaptateur SMTP (nodemailer) ; gabarits React Email (lien de connexion, invitation, code
  de la cliente), aux couleurs de l'organisation quand elles existent.
- Mailpit dans `docker-compose.yml` pour voir les e-mails en développement.
- Envoi par une tâche pg-boss avec nouvel essai, jamais dans la requête.

**Critères d'acceptation**
- Soit le serveur SMTP en panne, alors l'e-mail est retenté et l'action qui l'a demandé réussit quand même.
