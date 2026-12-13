# 0006 — Organisation, espaces et équipes : cloisonner dès le socle

- **Statut** : proposé le 2026-12-13, en attente de la décision de Jo
- **S'appuie sur** : [0004](0004-modules-et-kit.md) (modules et Kit), [0005](0005-une-operation-trois-portes.md)
  (une opération, trois portes)

## Contexte
Koklo commence par le suivi de projet entre une équipe produit (l'agence, ou l'informatique d'une entreprise) et ses
clients. La vision de Jo va plus loin : faire entrer peu à peu tous les process d'une entreprise (commercial,
finance…), d'abord pour des PME, plus tard pour des grands groupes. Il faut donc pouvoir cloisonner : qui voit quelles
apps, quelles données, et comment ces groupes se parlent. Jusqu'ici, le modèle connaissait une organisation, des
projets et six rôles à plat ; la cliente était une invitée d'un projet.

## Décision
- **Trois niveaux** : Organisation › Espaces › Équipes.
  - L'**organisation** est le compte : facturation, coffre des clés, administrateurs (Propriétaire, Admin).
  - Un **espace** (`space` dans le code) regroupe des personnes, des apps et des données qui vont ensemble. Il naît
    d'un **modèle d'espace** qui fixe ses rôles et ses apps par défaut. Modèles livrés au départ : **Produit**
    (lancement de produits : idée, cadrage, maquettes, tickets, livraison) et **Client** (ce qui a été demandé, à
    valider, à essayer). Finance, Commercial ou autres viendront comme de nouveaux modèles, apportés par des modules.
  - Une **équipe** est un sous-groupe facultatif d'un espace (« Mobile », « Grands comptes »), utilisée pour
    attribuer et filtrer, pas pour donner des droits en plus.
- **La cliente est un espace.** Chez une agence, chaque société cliente a son espace Client (Salon Lumière, avec
  Marie) ; un projet de l'espace Produit est **partagé** avec cet espace. Dans une PME, l'espace Client s'appelle
  Métier ou Direction commerciale : même mécanisme. Le rôle Client (valide) et le rôle Suivi (lit) sont des rôles de
  l'espace Client.
- **Droits par portée** : une attribution relie une personne, une portée (organisation, espace ou projet) et un rôle.
  Les droits effectifs sur une ressource sont l'union des rôles sur les portées qui la contiennent. La liste des
  droits reste celle de l'ADR 0005 (`module.read`, `module.write`, `module.<action>`), la même pour les personnes,
  leurs agents et les apps du catalogue.
- **Apps par espace** : un module s'active pour un espace, pas pour toute l'organisation. Un droit n'a d'effet que
  dans un espace où son module est actif. Le bureau d'une personne montre les apps de ses espaces.
- **Données** : toute table de module porte `organization_id` et, sauf donnée propre à l'organisation, `space_id`.
  Le contexte du Kit filtre par organisation et par les espaces accessibles.
- **Entre espaces** : un espace n'accède jamais directement aux données d'un autre. Il passe par des **partages**
  (une ressource exposée à un autre espace, avec sa vue partagée : l'actuelle « vue cliente » d'un module) et par les
  opérations et événements du Kit.
- **Agents et jetons** : un jeton d'agent porte les droits de sa personne, et peut être restreint à un espace.

## Conséquences
- Pour la v0.1.0, rien ne change à l'écran : à la création de l'organisation, l'espace Produit est créé ; à
  l'invitation d'une cliente, son espace Client est créé ou choisi. Tant qu'une personne n'a qu'un espace, la notion
  reste invisible.
- Deux écrans sont à maquetter avant d'afficher les espaces : le sélecteur d'espace et la gestion des espaces
  (créer, modèle, responsable, apps, membres, équipes).
- Les six rôles actuels se répartissent ainsi : Propriétaire et Admin sur l'organisation ; Développeur et Designer
  dans l'espace Produit ; Client et Suivi dans l'espace Client. Un modèle d'espace futur apporte ses propres rôles.
- Le Kit gagne `defineSpaceTemplate` (rôles, apps par défaut) et les manifestes disent pour quels modèles d'espace un
  module est fait.
- Coût estimé : deux à trois jours au sprint 0 (KO-006, KO-008), quelques ajustements aux sprints 1 et 3.
