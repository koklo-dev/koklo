# Suivi du développement

Ce dossier est le tableau de bord du développement de Koklo : versions, sprints et tickets. Il fait foi jusqu'à
la version 0.4.0 ; ensuite, le suivi de Koklo passe dans Koklo lui-même (app Tickets).

- Le découpage du dépôt et le Kit : [ADR 0004](../adr/0004-modules-et-kit.md).
- La parité entre l'écran, le serveur MCP et l'agent : [ADR 0005](../adr/0005-une-operation-trois-portes.md).
- Le cloisonnement en organisation, espaces et équipes : [ADR 0006](../adr/0006-espaces-et-equipes.md).
- Le format d'un ticket : [`gabarit-ticket.md`](gabarit-ticket.md).

## Principes

1. **App par app.** Chaque sprint livre une app utilisable de bout en bout, pas une couche technique.
2. **Chaque ticket est relié à ses écrans de référence**, cités par le nom de leur planche de maquette
   (`FinIdee`, `FinTicketsSprint`…). L'UX compte autant que la fonctionnalité : un écran qui s'écarte de sa
   planche n'est pas fini.
3. **Une opération, trois portes.** Toute action est une opération du Kit, disponible à l'écran, par MCP et pour
   l'agent Koklo, avec les droits de la personne.
4. **Aucun lien privé.** Les maquettes et documents de travail ne sont jamais liés depuis le dépôt ; on cite le nom
   de la planche, et la capture de référence vit dans [`docs/ecrans/`](../ecrans/README.md).

## Versions de Koklo

| Version | Ce qu'on peut faire | Sprints | État |
| --- | --- | --- | --- |
| v0.1.0 · Organiser ses idées | Une agence s'inscrit, crée un projet, écrit l'idée avec Koklo, invite son équipe et sa cliente | 0 à 3 | À faire |
| v0.2.0 · Cadrer et faire signer | Du Fonctionnel à la version signée par la cliente, versions parallèles | 4 à 6 | À faire |
| v0.3.0 · Définir l'interface | Charte, liste des écrans, maquettes validées que l'agent de code reçoit telles quelles | 7 et 8 | À faire |
| v0.4.0 · Construire et livrer | Tickets reliés aux écrans, agents, recette, livraison, journal | 9 à 11 | À faire |
| v0.5.0 · Ouvrir aux contributeurs | Réglages complets, livrables techniques, catalogue d'apps, connecteurs | 12 à 14 | À faire |

Chaque version sort par release-please (tag `vX.Y.Z` sur `main`), ce qui déclenche la production
(voir `.deploy/manifest.yaml`).

## Sprints

Un sprint dure environ une semaine (le sprint 0 en prend deux). Les sprints sont détaillés un sprint à l'avance.

| Sprint | Fichier | Écrans de référence | État |
| --- | --- | --- | --- |
| 0 · Socle extensible | [sprint-00-socle.md](sprint-00-socle.md) | `FinRegles`, `FinBarres`, `FinPleinEcran*`, `FinRecherche`, `FinNotifications`, `FinToast`, `FinMenuBureau`, `FinPagination`, `FinActionsRapides*`, `FinBureauPage2`, `FinIdeeAppAVenir` | À faire |
| 1 · Entrer dans Koklo | [sprint-01-entrer.md](sprint-01-entrer.md) | `FinConnexion*`, `FinMiseEnRoute*`, `FinOrg*`, `FinProjet*`, `FinBureauCadrage` | À faire |
| 2 · Idée et Koklo | [sprint-02-idee.md](sprint-02-idee.md) | `FinIdee*`, `FinKokloPleinEcran`, `FinKokloPetite*` | À faire |
| 3 · Équipe et cliente | [sprint-03-equipe-cliente.md](sprint-03-equipe-cliente.md) | `FinEquipe*`, `FinInvitation*`, `FinArriveeLea`, `FinMarie*` (accès), `FinMarieIdee*`, `FinMarieKokloPetite` | À faire |
| 4 à 14 | [sprints-suivants.md](sprints-suivants.md) | Voir le fichier | Aperçu |

## Tenir ce suivi à jour

- Un ticket passe par quatre états, notés dans son en-tête : **À faire**, **En cours**, **À relire** (pull request
  ouverte), **Fini** (fusionné et conforme à ses écrans).
- Une pull request cite son ticket dans son titre (`feat(idea): publier l'idée (KO-203)`) et met à jour l'état du
  ticket dans le même commit.
- Un ticket trop gros (plus de deux jours) est découpé en `KO-203a`, `KO-203b`.
- Une découverte en cours de route devient un nouveau ticket, jamais un ajout silencieux à un ticket en cours.
- La colonne « État » des tables ci-dessus est mise à jour à la fin de chaque sprint.
