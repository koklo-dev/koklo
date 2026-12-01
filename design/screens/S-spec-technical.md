---
id: S-spec-technical
titre: Spec · Technique (Prêt, Génération, Relecture, Liste · équipe, À revoir, Vue client ; onglets Stack, API, Exigences, Environnements, Document)
version: 6
---
> Maquette qui fait foi : `docs/refonte/maquettes/14-Lot8Technique.html` (`pnpm maquette 14`), passations 12 §1 à §4.1, §4.4, §4.5, §7 et §8, 11 §3, 14 §3, 07. Même socle que [S-spec-architecture](S-spec-architecture.md). Onglets API et Exigences, contrat généré et « Valider » : passations 12 §4.2, §4.3, §5, 11 §3 (TK-116, DESIGN.md §5.27).

## 1. Utilisateurs et objectif
Équipe : owner, admin et développeur proposent, relisent, modifient et choisissent ; designer lit. Client et business lisent le cahier validé, en mots simples ; le client commente. Objectif : relire les outils retenus (les seuls produits nommés de la spec), trancher les choix ouverts, tenir les environnements (noms de secrets seulement) et le cahier rédigé.

## 2. Tâches et parcours
Prêt → « Proposer le cahier technique » (fenêtre « Proposer avec l'agent ») ou « Écrire à la main » (feuille Choix technique) → Génération → Relecture (onglet devant, groupée par type dès 30) → « Enregistrer N dans la spec » → Liste · équipe. Tâche principale : ouvrir un choix « À trancher », comparer les options, « Choisir <option> ». Secondaires : créer ou modifier un choix ou un environnement, lire le document, commenter (client). Entrée par la barre « 4 Technique » (après l'architecture).

## 3. Contenu
En-tête : fil « Projet / Spec / Technique », h1 « Cahier technique », statut, résumé en ligne entière (compteurs de `spec.head`, choix à trancher de `spec.technical.stack.list`), actions. Stack : `spec.technical.stack.list` (pages de 24, recherche serveur), YAML par `spec.technical.stack.source`. Environnements : `spec.technical.environments`. Document : `spec.document.sections`. Relecture : `proposal.list`. Client : `clientSpace.technical*`, jamais de YAML.

- **Stack** : barre de compte « 24 choix · 2 à trancher » (ou « tous tranchés ») + « Un choix par rôle de l'architecture · les produits ne sont nommés qu'ici » ; sections par couche (Applications, Services et API, Données, Services externes, Hébergement et exploitation) ; 2 cartes par ligne (icône, rôle, choix, « Pour C-… +N » ou « Pour toute l'équipe », « Choisi » ou « À trancher », identifiant). Fiche 480 à 580 px : identifiant, statut, « Modifier », rôle, choix, Fiche · YAML, pourquoi (« En clair » pour le client), encadré « Choix à faire avant la validation du cahier technique. L'agent a comparé trois options ; choisissez-en une ou demandez une autre comparaison. » (nombre réel d'options), « Options comparées » (option choisie « Choisi » ou recommandée « Recommandé »), « ≈ : estimations à vérifier » quand une valeur est estimée, « Choisir <option> » (recommandée en principal), puces Pour les composants, Exigences visées, Décisions.
- **Environnements** : tableau « Environnements » + « Modifier » (menu des environnements), colonnes à pastille, lignes Adresse, Hébergement, Base, Données, Déploiement, lignes libres, Accès ; « Variables et secrets » (« Noms seulement : aucune valeur dans la spec », « Coffre de l'hébergeur ») ; « Intégrations externes » (À trancher, Compte à créer, Configuré, Connecté).
- **API** : recherche mono (« Rechercher une opération, ex. reservation. »), pastilles de zone « Toutes · N », barre « N opérations · M chargées | toutes chargées » + « Tri : zone puis nom », liste par pages de 50 (`spec.technical.ops.list`) ; fiche (`ops.byId`) : type, « zone · composant », « Modifier », Fiche · YAML · Contrat généré, nom, résumé, Entrée, Sortie, Erreurs (Code, Règle, Quand), puces Qui peut appeler, Règles appliquées, Fonctionnalités, Limite de débit ; YAML (`ops.source`), contrat (`spec.technical.contract`) avec chemin, pastille « Généré · TypeScript · oRPC » et note ; sans générateur, la raison à la place du code.
- **Exigences** : barre « N exigences » · « Couverture : après la Qualité » + « Une exigence = une cible mesurable + sa vérification au lot Qualité » ; sections Données personnelles, Performance, Sécurité, Disponibilité, Accessibilité, Exploitation ; cartes (`spec.technical.nfr.list`, pages de 50) avec crayon « Modifier NFR-nnn », cible, énoncé, vérification, sans pastille de couverture.
- **Valider** : owner, admin, développeur ; désactivé tant qu'un choix est à trancher (raison dans le résumé) ; débloque « 5 Sécurité » (« Prêt »), compteur « 4/7 ».
- **Document** : disposition de l'espace Idée, comme l'Architecture ; proposition de section, « Marquer comme validée », section « À rédiger » ; colonne « Agent » (équipe : « Rédiger les sections à rédiger », « Vérifier la cohérence avec la stack et les exigences », « Résumer pour le client », « Ce qui manque encore ») ou « Questions et commentaires » (client : fil, « Poser une question à l'équipe »).

- **Trancher plusieurs choix** (TK-115d, sans planche, B857) : bouton sous la barre de compte (qui peut choisir, 2 choix à trancher au moins) ; feuille `SpecItemSheet` « Trancher plusieurs choix », sous-titre « Cahier technique · M choix à trancher », « Tout sélectionner », sections par couche (« Toute la couche <couche> »), par choix : case, rôle, « Pour C-… », identifiant, options en cartes radio (« Recommandé » présélectionnée) ; pied « tech/stack/ · un seul commit à l'enregistrement », « Annuler », « Enregistrer N choix ». Sources : `spec.technical.stack.list` (toutes les pages, version affichée), `specBatch.submit`.
- **Option retenue en relecture** (TK-115e, sans planche, B865, DESIGN §5.30) : sous le contenu d'un choix proposé, groupe radio des options (« Recommandé » cochée d'avance) et « À trancher plus tard » ; « Accepter », « A » et « Accepter les N restantes » enregistrent l'option retenue ; désactivé une fois accepté.
- **Relire les choix à trancher** (TK-115f, sans planche, B870 à B873, DESIGN §5.31) : bouton d'en-tête ; `?view=choices` montre les choix enregistrés à trancher dans la vue de relecture, un seul enregistrement, puis retour à la Stack.
- **Comparaison en relecture** (TK-115g, B874) : tableau comparatif de la fiche, colonne suivant l'option cochée, « Option retenue » dessous.

## 4. États
| État | Rendu |
|---|---|
| Prêt | `EmptyState` `terminal`, « L'agent peut proposer le cahier technique », texte de la planche, deux boutons ; en-tête « Prêt » · « L'architecture est validée », sans action |
| Génération | Bandeau `role="status"` (« L'agent rédige le cahier technique : la stack d'abord, puis les opérations de l'API zone par zone et les exigences. Les premières propositions arrivent avant la fin. Vous pouvez quitter la page. » + « Annuler l'attente »), squelette de 440 px |
| Relecture | Bandeau « Mode relecture », filtres « À relire » / « Toutes », groupes Document, Stack, Opérations de l'API, Exigences, Environnements ; rubriques en 12/600 capitales ; texte d'une section proposée en 15 px, sans encadré coloré ; un choix : titre « <rôle> : <option> » ou « <rôle> : À trancher », « pourquoi » sous le titre, « En clair » après les critères |
| Liste · équipe | « Validation de l'équipe · le client lit et commente » ; résumé « … · N choix à trancher avant de valider » ; « Valider » désactivé pointillé tant que N > 0 ; refus serveur affiché en `InlineAlert` erreur |
| Validé | « Validé par l'équipe », « Validé par <prénom> le <date> · version <sha> » |
| À revoir | `InlineAlert` `warning` `role="alert"` « L'architecture a changé depuis la validation (version …). » + changements + « Sont concernés : … », « Voir les changements », « Proposer les mises à jour » ; cartes de la stack et des exigences concernées en contour ambre 2 px ; « Valider » reste dans l'en-tête (B775) |
| Vue client | Bandeau « Lecture seule. … », « Validé par l'équipe · … · lecture seule », « Commenter » ; non validé : `EmptyState` `schedule` « en cours de validation par l'équipe » |
| Vide | « Prêt » seulement sans choix, environnement, opération ni exigence (B767). Onglet sans élément : `EmptyState` avec l'action de l'onglet (équipe qui écrit) ; recherche sans résultat : « Effacer la recherche » |
| API et Exigences | Lecture en échec : `ErrorNotice` + « Réessayer » ; vide : « Aucune opération pour l'instant » / « Aucune exigence pour l'instant » et l'ajout ; sans résultat : « Effacer la recherche » ; contrat indisponible : la raison à la place du code ; opération interne : « Appel interne » |
| Chargement | Squelettes à la taille des cartes et du tableau |
| Erreur | `ErrorNotice` + « Réessayer » ; quota GitHub : « GitHub limite les lectures, réessayez dans N min. » |
| Droits | Designer sans bouton d'écriture ; client et business sans YAML ni « Modifier » ; business sans « Commenter » |
| Étape écartée (TK-115b) | Bandeau du bilan (DESIGN §5.25, `role="note"`) : « Étapes écartées : <étape> (<motif>) » en Relecture ; plus rien à relire : sur la Stack vide, entre la barre de compte et l'`EmptyState`, et au-dessus de « Prêt » ; seulement pour qui peut proposer |
| Sans choix de stack (TK-115b) | Barre « 0 choix · aucun pour l'instant » ; « Valider » désactivé pointillé, raison « aucun choix de stack : ajoutez-en un avant de valider » au résumé, reliée au bouton, en liste comme « À revoir » ; refus serveur en `InlineAlert` erreur |
| Sélection groupée (TK-115d) | Chargement : « Chargement des choix à trancher… » et squelettes ; erreur : « Impossible de charger les choix à trancher » + « Réessayer » ; vide : « Aucun choix à trancher » ; rien de coché ou aucune option : « Enregistrer 0 choix » désactivé, « Cochez au moins un choix avec son option. » ; coché sans option : « Choisissez une option : sans elle, ce choix ne sera pas enregistré. » ; plus de 200 : « 200 choix au plus par enregistrement : décochez-en N. » ; envoi : commandes désactivées et avancement ; refus de version : alerte « La spec a changé… » + « Recharger », sélection gardée ; devenus tranchés : « N choix cochés ne sont plus à trancher : ils ne seront pas enregistrés. » ; cahier validé : avertissement d'annulation de la validation ; designer, client, business, relecture : aucune entrée |

## 5. Interactions et retours
« Choisir <option> » enregistre aussitôt (un commit), annonce « Choix enregistré », le statut passe « Choisi ». Feuilles `SpecItemSheet` (maquette l.427-479) : « Nouveau choix technique » (Rôle*, Composants concernés*, Statut*, Choix retenu, Options comparées*, Critères*, Pourquoi*, Exigences visées) et « Nouvel environnement » (Nom*, Adresse*, Hébergement*, Base*, Données*, Déploiement*, Accès), « Décrire en une phrase », erreurs avec focus, avertissement d'un cahier validé, « Supprimer » en modification. Une valeur de secret est refusée : message sous le champ, sans la valeur recopiée. Les valeurs du tableau comparatif des critères existants sont conservées à la modification. « Accès » vidé à la modification est retiré du fichier (B765) ; un choix sans composant (« Pour toute l'équipe ») se modifie sans en ajouter (B766).

« Valider » annonce « Cahier technique validé » (région d'état) ; en cours, bouton désactivé. Feuilles « Nouvelle opération » (Nom* mono, Type*, Zone*, Résumé*, Permission*, Entrée*, Sortie*, Erreurs, Règles et fonctionnalités, Limite de débit) et « Nouvelle exigence » (Catégorie*, Titre*, Cible mesurable*, Énoncé*, Vérification*, Liens), maquette l.893-902 ; après enregistrement, l'élément est sélectionné et annoncé (« Opération enregistrée », « Exigence enregistrée »).

**Trancher plusieurs choix** (TK-115d) : la case de couche et « Tout sélectionner » cochent tout ou, si tout est coché, décochent ; état intermédiaire quand une partie l'est ; choisir une option ne coche pas ; « Enregistrer N choix » (aussi ⌘/Ctrl + Entrée) écrit un lot ; la feuille se ferme quand il est écrit, annonce « N choix enregistrés » ; « Annuler », Échap ou ✕ avec une saisie : « Fermer sans enregistrer ? ».

## 6. Responsive
Sous 1280 px la fiche d'un choix s'ouvre en panneau (comme l'Architecture) ; sous 768 px : une carte par ligne, liste puis fiche « ← Liste », tableaux en défilement interne focusable, panneaux Variables et Intégrations l'un sous l'autre, sections du document au-dessus du texte, API en liste puis fiche « ← Liste » (pastilles de zone repliées sur plusieurs lignes, tableaux en défilement interne focusable), exigences sur une colonne, feuille en plein écran, commandes de 44 px, aucun défilement horizontal de page.
 Sélection groupée (TK-115d) : feuille plein écran sous 768 px, options sur une colonne, textes à la ligne, libellés de case d'au moins 44 px, pied collé.

## 7. Accessibilité
Onglets en `nav` avec `aria-current` ; cartes en boutons `aria-pressed` au nom complet (rôle, choix, statut) ; lignes d'opération en boutons `aria-current` ; pastilles de zone `aria-pressed` ; compte en `role="status"` ; couche = titre de section ; tableaux avec légende et `th scope` ; couleur toujours doublée d'un libellé (statut, pastille d'environnement, « à trancher ») ; Échap et retour du focus (feuille, dialogue, menu) ; une seule région `role="status"` pour les annonces ; texte brut pour toute sortie du modèle ; axe sans violation en clair et en sombre.

Sélection groupée (TK-115d) : ordre Tout sélectionner, couche, choix, options (un seul arrêt de tabulation, flèches), Annuler, Enregistrer ; cases nommées par leur libellé (rôle et identifiant) ; groupes radio « Option pour <rôle> » ; chaque couche est une `section` étiquetée (pas de h3, garde `lot0-guards`) ; compte « N à enregistrer sur M » en `role="status"`, seule région d'état de la feuille ; raison du bouton désactivé reliée ; après « Recharger » le focus va à « Tout sélectionner » ; à la fermeture il revient à l'entrée, après enregistrement au titre de la page.

## 8. Alternatives écartées
- Afficher les onglets API et Exigences avec « Bientôt » avant leur livraison : boutons morts, écarté (TK-115) ; ils sont livrés par TK-116.
- « Modifier » dans chaque colonne du tableau des environnements : écart à la planche ; retenu : le seul bouton de la légende, avec un menu des environnements.
- Montrer au client le cahier non validé : écarté, même règle que l'Architecture (B725).
- Champ de recherche permanent sur la Stack : absent de la planche ; affiché seulement au-delà d'une page (24) ou quand une recherche est active (B728).
- Cases à cocher directement sur les cartes de la grille (TK-115d) : la grille est paginée (24) et les cartes sont déjà des boutons de sélection ; les options n'y tiennent pas.
- « Accepter toutes les recommandations » en un clic (TK-115d) : écrirait sans relecture des options et ignorerait les choix sans recommandation.
- Enchaîner des « Choisir » sans attendre l'index (TK-115d) : un commit par choix et refus de version ; c'est l'attente signalée.

## 9. Questions ouvertes
Aucune bloquante (B718 à B788 décidées en autonomie). À confirmer après coup : composant déduit d'une opération (B769), « Valider » à revoir (B775), glisser et ajout de section du Document.

## 10. Historique
| Version | Date | Ticket | Changement et raison |
|---|---|---|---|
| 1 | 2026-11-27 | TK-115 | Création : états, onglets Stack (Choisir), Environnements (noms seulement), Document, feuilles Choix technique et Environnement, vue client ; `StackLayer`, `StackChoiceCard`, `ComparisonTable`, `EnvironmentTable`, `SpecRowsPanel` ajoutés à `packages/ui` (DESIGN.md §5.26). |
| 2 | 2026-11-27 | TK-115 (lot C) | Réalisation : fiche d'un choix (`StackFicheTitle`), document partagé (`SpecDocumentTab`) avec rédaction proposée sur place, vue client « Questions et commentaires » (absente pour le business), menu des environnements ; agent fermé : « Revalidez l'architecture pour relancer l'agent. » (B753 à B762). |
| 3 | 2026-11-27 | TK-115 (correction 1) | Relecture d'un choix (titre, « pourquoi », « En clair »), rubriques en capitales, « Accès » effaçable, choix d'équipe modifiable, pastilles et tableau comparatif ajustés à la maquette (B763 à B767). |
| 4 | 2026-11-27 | TK-116 | Onglets API (zones, fiche, YAML, contrat généré) et Exigences, feuilles Opération et Exigence, « Valider » et déblocage de Sécurité, vue client des deux onglets (B768 à B779). États à comparer : API écran principal clair, sombre, 375 px, Exigences, Liste validée, Vue client, API sans résultat. |
| 5 | 2026-11-27 | TK-115b | Étapes écartées visibles (relecture, Stack vide, Prêt), « Valider » refusé sans choix de stack avec sa raison (B844 à B853). États à comparer : Stack sans choix avec bilan clair, sombre, 375 px ; À revoir sans choix ; Relecture avec bilan. |
| 6 | 2026-11-30 | TK-115d | « Trancher plusieurs choix » : feuille de sélection groupée, un seul lot (B857 à B864), sans planche. États à vérifier : feuille claire, sombre, 375 px ; sélection avec un choix sans option ; refus de version ; entrée sur la Stack. |
| 7 | 2026-12-01 | TK-115e | La stack se décide en relecture : « Option retenue » (B865 à B869), sans planche. États à vérifier : choix à trancher en relecture, clair, sombre, 375 px. |
| 8 | 2026-12-01 | TK-115f | Bouton d'accès à la relecture et relecture des choix enregistrés à trancher (B870 à B873), sans planche. États à vérifier : en-tête avec le bouton ; relecture des choix, clair, sombre, 375 px. |
| 9 | 2026-12-01 | TK-115g | La relecture d'un choix compare en tableau (B874). États à vérifier : relecture d'un choix, clair, sombre, 375 px. |

## États comparés à la maquette (TK-116)
À 1440 en clair puis sombre : API avec la fiche d'une opération (écran principal) ; à 375 px : API, liste et fiche ; Exigences (clair) ; Liste validée (clair) ; Vue client API ; API, recherche sans résultat (clair). États de TK-115 inchangés.
