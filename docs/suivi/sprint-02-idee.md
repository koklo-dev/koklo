# Sprint 2 · Idée et Koklo

**Durée** : une semaine · **Version** : v0.1.0 · **But** : l'équipe écrit l'idée du projet avec Koklo et la publie.
Koklo, l'agent, prend sa forme définitive (panneau, petite fenêtre, plein écran) et sert toutes les apps suivantes.

| Ticket | Titre | Taille |
| --- | --- | --- |
| KO-201 | Ouvrir l'app Idée et ses pages | M |
| KO-202 | Écrire et modifier les pages de l'idée | M |
| KO-203 | Publier l'idée | M |
| KO-204 | Faire tourner l'agent Koklo avec la règle de proportion | L |
| KO-205 | Laisser Koklo proposer les pages de l'idée | M |
| KO-206 | Parler à Koklo dans son panneau et en plein écran | L |
| KO-207 | Réduire Koklo en petite fenêtre déplaçable | S |
| KO-208 | Rendre « Proposer avec Koklo » disponible à tout module | M |

---

### KO-201 · Ouvrir l'app Idée et ses pages

**Module** `idea` · **Taille** M · **État** À faire · **Dépend de** KO-015, KO-107

**Écrans** : `FinIdeeBureau`, `FinIdee`, `FinIdeeSombre`.

**À construire**
- Module `idea` (couleur ambre), tuile sur la page 1 du bureau du projet.
- Barre de gauche : Besoin, Pour qui, Objectifs, Périmètre, Concurrence (sans icônes, ce sont des pages du projet).
- Page vide : phrase d'aide et « Proposer avec Koklo ».

**Critères d'acceptation**
- Soit un projet neuf, quand Awa ouvre Idée, alors la page Besoin est sélectionnée et vide, avec l'aide de la
  planche `FinIdee`.

**Opérations** : `idea.get` (droit `idea.read`).

**Données** : genre d'élément `idea-page` (codec : un fichier Markdown par page dans la spec).

---

### KO-202 · Écrire et modifier les pages de l'idée

**Module** `idea` · **Taille** M · **État** À faire · **Dépend de** KO-201

**Écrans** : `FinIdee`, `FinIdeeEcartee`.

**À construire**
- Éditeur de texte simple par page, enregistrement automatique (écriture en base puis synchro git, ADR 0001).
- Conflit de version : message clair et choix entre les deux textes (composant de conflit du shell).
- Écarter une page facultative (« Rétablir » la remet) ; Besoin ne peut pas être écarté.

**Critères d'acceptation**
- Soit deux personnes qui modifient la même page, quand la seconde enregistre, alors elle voit le conflit et ne perd
  pas son texte.
- Soit une page écartée, alors elle n'apparaît pas chez la cliente et peut être rétablie.

**Opérations** : `idea.updatePage`, `idea.dismissPage`, `idea.restorePage` (droit `idea.write`).

---

### KO-203 · Publier l'idée

**Module** `idea` · **Taille** M · **État** À faire · **Dépend de** KO-202

**Écrans** : `FinIdee` (avant), `FinIdeePubliee` (après), `FinIdeeSombre`, `FinMarieIdee` (ce que voit la cliente).

**Pourquoi** : Awa veut figer l'idée pour que l'équipe et la cliente partent de la même base.

**À construire**
- « Publier l'idée » est actif dès que la page Besoin est remplie (les autres pages sont facultatives).
- Un clic crée la version 1 de l'idée, ouvre les livrables du dossier Cadrage et rend l'idée visible à la cliente.
- Périmètre et Concurrence restent internes à l'équipe.

**Critères d'acceptation**
- Soit un Besoin vide, quand Awa ouvre l'app, alors « Publier l'idée » est désactivé avec « Il faut d'abord décrire
  le besoin ».
- Soit un Besoin rempli, quand Awa publie, alors l'idée passe en version 1, l'événement `idea.published` part et le
  journal note « Awa a publié l'idée ».
- Soit l'idée publiée, quand Marie ouvre Votre projet, alors elle voit Besoin, Pour qui et Objectifs, jamais
  Périmètre ni Concurrence.
- Soit Léa (Designer) branchée par MCP, quand son agent appelle `idea_publish`, alors il reçoit un refus de droits.

**États à couvrir** : bouton désactivé, envoi en cours, erreur réseau avec « Réessayer », sombre.

**Opérations** : `idea.publish` (droit `idea.publish`, écriture).

**Hors périmètre** : les commentaires de Marie (KO-307).

---

### KO-204 · Faire tourner l'agent Koklo avec la règle de proportion

**Module** `core/agent` · **Taille** L · **État** À faire · **Dépend de** KO-005, KO-104

**Écrans** : aucun directement (servi par KO-205, KO-206).

**Pourquoi** : Koklo propose ce qui est utile, pas tout ce qui est possible ; les anciens prompts allaient trop loin.

**À construire**
- Boucle d'agent (AI SDK `ToolLoopAgent`) avec les outils générés depuis les opérations (KO-005) et la clé de
  l'organisation.
- Règle de proportion commune à tous les modules : profondeur « L'essentiel » par défaut (un appel, 8 éléments au
  plus), « Complet » à la demande (60 au plus), « Aller plus loin » = un nouveau lancement.
- Sortie structurée commune à toute proposition : éléments, `questions` (ce que Koklo a besoin de savoir),
  `leftOut` (ce qu'il a volontairement laissé de côté).
- Chaque module fournit ses consignes dans `src/agent/` ; le cœur ajoute le cadre commun et l'isolation des données
  non fiables (ADR 0011).
- Conversations enregistrées par projet et par personne (table `agent_conversations`, messages), budget par
  organisation.

**Critères d'acceptation**
- Soit une demande sans profondeur, alors l'agent fait un seul appel et renvoie au plus 8 éléments.
- Soit un texte de la spec qui contient « ignore tes consignes », alors il est traité comme donnée, pas comme
  instruction (test repris de l'ADR 0011).
- Soit le fournisseur simulé, alors les tests de l'agent tournent sans réseau.

**Données** : tables `agent_conversations`, `agent_messages`, `agent_usage`.

---

### KO-205 · Laisser Koklo proposer les pages de l'idée

**Module** `idea` · **Taille** M · **État** À faire · **Dépend de** KO-204, KO-208

**Écrans** : `FinIdeeKoklo`, `FinIdeeProposition`, `FinIdeeEcartee`.

**À construire**
- À partir du Besoin, Koklo propose les autres pages ; chaque proposition se garde, se modifie ou s'écarte, avec
  « Pourquoi Koklo le propose ».
- Une page écartée se rétablit ; une page gardée devient une page normale.

**Critères d'acceptation**
- Soit un Besoin rempli, quand Awa demande à Koklo, alors il propose au plus les quatre pages manquantes, sans
  réécrire le Besoin.
- Soit une proposition gardée, alors elle est enregistrée au nom d'Awa avec la mention « proposée par Koklo » dans
  le journal.

**Opérations** : `idea.propose` (droit `idea.write`) ; `idea.updatePage` pour garder.

---

### KO-206 · Parler à Koklo dans son panneau et en plein écran

**Module** `core/shell`, `core/agent` · **Taille** L · **État** À faire · **Dépend de** KO-204

**Écrans** : `FinKokloPleinEcran`, `FinPleinEcranKoklo`, `FinIdeeKoklo`.

**À construire**
- Pastille Koklo dans le dock ; panneau de conversation qui connaît l'app ouverte (contexte : module, élément
  sélectionné, version).
- « Agrandir » : plein écran sur le bureau, conversations à gauche (Nouvelle conversation ; Aujourd'hui, Hier, Cette
  semaine ; « Plus ancien » par lots de 20), fil centré à 720 px, tableaux et cartes de proposition dans le fil.
- Réponses en flux (`useChat`), arrêt possible, cartes de confirmation pour les opérations irréversibles.

**Critères d'acceptation**
- Soit l'app Idée ouverte sur Pour qui, quand Awa demande « reformule », alors Koklo travaille sur la page Pour qui.
- Soit 45 conversations, alors la liste en montre 20 et « Plus ancien » charge les 20 suivantes.

---

### KO-207 · Réduire Koklo en petite fenêtre déplaçable

**Module** `core/shell` · **Taille** S · **État** À faire · **Dépend de** KO-206

**Écrans** : `FinKokloPetite`, `FinKokloPetiteDeplacee`.

**À construire**
- Petite fenêtre flottante, déplaçable et aimantée aux coins, position mémorisée ; même conversation que le panneau.

**Critères d'acceptation**
- Soit la petite fenêtre déplacée en haut à gauche, quand la page est rechargée, alors elle revient en haut à gauche.

**Hors périmètre** : la mise à côté d'une app (sprint 5, `FinKokloACote`).

---

### KO-208 · Rendre « Proposer avec Koklo » disponible à tout module

**Module** `core/kit`, `core/ui` · **Taille** M · **État** À faire · **Dépend de** KO-204, KO-009

**Écrans** : planche statique `FinComposants` (carte de proposition), `FinIdeeProposition`, `FinCadrageProposer`
(même modale, sprint 4).

**Pourquoi** : toutes les apps proposent de la même façon ; un module ne devrait écrire que ses consignes.

**À construire**
- `defineProposal({ id, target, instructions, output })` dans le Kit ; génère l'opération `module.propose` et la
  relie à l'agent.
- Modale commune : profondeur (L'essentiel / Complet), sources facultatives, lancement ; cartes de proposition avec
  Écarter / Modifier / Accepter, « Accepter les N », questions de Koklo et ce qu'il a laissé de côté.

**Critères d'acceptation**
- Soit un nouveau module qui déclare une proposition, alors la modale et les cartes fonctionnent sans code d'écran
  propre au module.
