# Sprints 4 à 14 · aperçu

Ces sprints sont détaillés en tickets un sprint à l'avance, à partir de leurs planches. Ce fichier fixe leur
contenu et leurs écrans de référence.

## v0.2.0 · Cadrer et faire signer

| Sprint | Contenu | Modules | Écrans de référence |
| --- | --- | --- | --- |
| 4 · Cadrage et Fonctionnel | Dossier Cadrage (livrables libres, « Suggéré ensuite », Figer, « Pas pour cette version »), Fonctionnel en groupes, fonctionnalités et critères, modèle des listes, recherche, Prévu pour | `framing`, `functional` | `FinCadrage*` |
| 5 · Relecture et validation | Relecture par livrable puis par groupe, Koklo mis à côté ; Marie valide par groupe, ouvre chaque fonctionnalité, demande un changement, l'équipe répond ; résumés « Comment l'agence le construit » | `review`, `functional` | `FinRelecture*`, `FinKokloACote*`, `FinMarieValider*`, `FinMarieGroupeListe`, `FinMarieFonctionnalite`, `FinMarieChangement`, `FinMarieReponse` |
| 6 · Versions | Versions parallèles (ADR 0003), sélecteur de version, Prévu pour, soumettre, signer, tag `spec-vX.Y.Z`, onglet Changements, « Ce qui change » chez Marie | `versions` | `FinVersions*`, `FinPar*`, `FinChangements*`, `FinMarieToutValide`, `FinMarieSigner*`, `FinMarieCeQuiChange*` |

## v0.3.0 · Définir l'interface

| Sprint | Contenu | Modules | Écrans de référence |
| --- | --- | --- | --- |
| 7 · Design | Charte proposée par Koklo, relue puis modifiable à la main (inspecteur), supports, liste des écrans proposée puis validée, parcours, fiche « Ce que l'agent de code reçoit » | `design` | `FinDesign*`, `FinMarieEcrans` |
| 8 · Maquettes | Atelier écran par écran (Agent, Retouche, Avis), téléphone et ordinateur, agent local (`koklo design push` et `pull`), contrôle de Koklo, validation par Marie | `mockups` | `FinMaquettes*`, `FinMarieEcran*` |

## v0.4.0 · Construire et livrer

| Sprint | Contenu | Modules | Écrans de référence |
| --- | --- | --- | --- |
| 9 · Tickets et Agents | Découpage d'une version signée, sprints, ticket relié à son écran et ses scénarios, session et pull request, écart à la maquette bloquant, comparaison ; app Agents (brancher, autoriser, droits, pause, ce qu'ils ont fait) | `tickets`, `agents` | `FinTickets*`, `FinMarieAvancement*`, `FinAgents*` |
| 10 · Recette | Campagne par groupes, scénarios automatiques et essais de Marie, anomalies et demandes de changement, PV signé par Marie | `acceptance` | `FinRecette*`, `FinMarieEssai*`, `FinMariePV*` |
| 11 · Livraison et retour | Suivi du déploiement via GitHub, mise en ligne, échec lisible, historique, raccordement ; Journal ; retour au bureau et version suivante ; votre site chez Marie | `delivery`, `journal` | `FinLivraison*`, `FinMarieSite*`, `FinJournal*`, `FinRetour*`, `FinMarieRetour*` |

À la sortie de v0.4.0, le suivi de Koklo passe dans Koklo lui-même : ce dossier est figé et renvoie à l'app Tickets.

## v0.5.0 · Ouvrir aux contributeurs

| Sprint | Contenu | Modules | Écrans de référence |
| --- | --- | --- | --- |
| 12 · Réglages | Vous (compte, notifications, apparence, langue), Organisation (général et marque, connexions, MCP, sécurité), Système ; fond d'écran ; vue de Marie | `settings` | `FinReglages*`, `FinMarieReglages*`, `FinBureauFondImage` |
| 13 · Autres livrables | Moteur commun des livrables (sections, groupes, tableau, fiche, YAML), puis Données, Technique, Sécurité, Qualité ; résumés pour Marie | `data`, `technical`, `security`, `quality` | `FinDonnees*`, `FinTechnique*`, `FinSecurite*`, `FinQualite*`, `FinLivrablesSombre`, `FinMarieTechnique`, `FinMarieDonnees` |
| 14 · Catalogue et ouverture | Catalogue d'apps, standard `koklo-app.json`, `@koklo/app-sdk` et `npm create koklo-app`, cadre isolé, connecteur `google-analytics` et app Analytics, connecteur `mcp-remote`, durcissement de l'offre hébergée (RLS, limites par organisation) | `catalog`, connecteurs | `FinCatalogue*`, `FinAnalytics*`, `FinBureauAnalytics` |

L'architecture des projets (livrable Architecture) n'a pas de planche dans la finition : elle reste écartable et sera
ajoutée au moteur commun des livrables quand sa planche existera.

## Espaces à l'écran

Le modèle des espaces est posé au sprint 0 (ADR 0006) et reste invisible tant qu'une personne n'a qu'un espace.
Avant de l'afficher, deux écrans sont à maquetter : le sélecteur d'espace et la gestion des espaces (créer depuis un
modèle, responsable, apps actives, membres, équipes). Ils entrent dans le sprint 12 avec les Réglages, ou plus tôt si
une organisation a besoin d'un troisième espace.

## Hors de ces versions

Infos du projet au complet, Chiffrage, Temps passé et Avis clients : à maquetter avant d'entrer dans un sprint.
