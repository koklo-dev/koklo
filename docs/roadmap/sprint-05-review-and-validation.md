# Sprint 5 · Review and validation

**Duration**: one week · **Version**: v0.2.0 · **Goal**: the team reviews what Koklo proposed in the Review app, group
by group, with Koklo beside it if it wants; it freezes the Functional spec and submits the version to Marie; Marie reads
what her site will do, validates it group by group or asks for a change, and the team answers her.

| Ticket | Title | Size |
| --- | --- | --- |
| KO-501 | Open the Review app: one card per deliverable | M |
| KO-502 | Review the Functional spec group by group, accept a whole group | M |
| KO-503 | Review one proposal: accept, modify, set aside, and why | L |
| KO-504 | Hand the review over to the Review app, then freeze | S |
| KO-505 | Put Koklo beside the Review | S |
| KO-506 | Submit the version to Marie | M |
| KO-507 | Let Marie read what her site will do and validate it group by group | L |
| KO-508 | Let Marie ask for a change, and the team answer her | M |
| KO-509 | Finish the sprint: dark mode, screen comparison and the validation journey | S |

Order: KO-501, KO-502, KO-503, KO-504 (the Review app grows screen by screen), then KO-505; KO-506 before KO-507 and
KO-508; KO-509 last.

**Decisions taken for this sprint** (reversible, to confirm with Jo):

- Submitting a version is brought forward from sprint 6: without it Marie has nothing to validate, and the sprint would
  not ship anything usable end to end. This sprint builds the Versions app's page of the current version as
  `FinVersionsPrete`, `FinVersionsSoumettre` and `FinVersionsChezMarie` draw it, and nothing else of the app. Sprint 6
  keeps the list of versions, parallel versions, the selector, signature, tags and the Changes tab.
- The team answers Marie's change requests from the "Chez Marie" card of the Versions app (one "Répondre" per open
  request). Sprint 6 moves the conversation to the Changes tab (`FinChangements`) with the "Mettre dans v0.2.0" action;
  until then, the team plans the change by hand (Planned for) and says so in its answer.
- "Comment l'agence le construit" (Data, Technical, Security, Quality summaries) and "À quoi il ressemble" (the screens)
  show in Marie's window only once their deliverable has content: Data, Technical, Security and Quality come in sprint
  13, the screens in sprints 7 and 8. "Prête pour Marie" lists only what Marie will receive.
- A proposal Koklo makes carries the reason it gives ("Pourquoi Koklo la propose"); proposals written before this sprint
  have none and the block is left out.
- The new modules are previewed like sprint 4's: `KOKLO_PREVIEW_MODULES=framing,functional,review,versions` on staging
  (`.deploy/manifest.yaml`, `dev.env`), off elsewhere, so `develop` stays releasable as v0.1.0.

---

### KO-501 · Open the Review app: one card per deliverable

**Module** `review`, `core/kit` · **Size** M · **Status** In review · **Depends on** KO-405, KO-407

**Screens**: `FinRelecture`, `FinRelectureAccueilMilieu`.

**Why**: Koklo proposes, the team decides. One place lists everything Koklo proposed that is waiting for the team, so
nothing is frozen without being read.

**To build**
- A new module `review` (preview), with its app "Relecture · Ce que Koklo propose" on the project desktop and in the
  dock (the icon and blue of the board), permission `review.read`.
- A Kit contract by which a deliverable module takes part in the review: it declares `review` in its definition (its
  deliverable id and the operation that counts its proposals for a version: to review, reviewed, total). The Review app
  reads the declared modules only, so Data, Security… join it later without touching `review`. Only Functional declares
  it in this sprint (`functional.reviewSummary`).
- Home page (`FinRelecture`): title "Relecture", the sentence "N propositions de Koklo attendent l'équipe. Rien n'est
  figé sans votre relecture." (or the board's sentence for none), and a 3-column grid of cards, one per deliverable of
  the folder but Versions, each with its icon and colour, a chevron, and its state line: "N à relire" (orange), "Tout
  est relu", "Rien à relire · Koklo n'a rien proposé pour l'instant", or "Pas dans v0.1.0 · Écartée au cadrage" for a
  deliverable set aside (`FinRelectureAccueilMilieu`).
- The window's sidebar: "Accueil", then "Livrables" with the seven deliverables and the count to review.
- A card of a deliverable that does not take part yet opens nothing (no chevron, `aria-disabled`).

**Acceptance criteria**
- Given Koklo proposed 28 features and 8 were reviewed, when Awa opens Relecture, then the Functional card says "20 à
  relire · 28 propositions de Koklo · 8 relues" and the sidebar shows 20 beside Fonctionnel.
- Given Architecture set aside for v0.1.0, then its card says "Pas dans v0.1.0".
- Given an instance without `review` in `KOKLO_PREVIEW_MODULES`, then no Review tile shows and no `review.*` operation
  is listed.

**States to cover**: loading, error, a role without `review.read` (no tile), dark.

**Operations**: `functional.reviewSummary` (read, permission `functional.read`); `review.read` granted to Owner, Admin,
Developer, Designer.

**Out of scope**: the review of a deliverable other than Functional.

---

### KO-502 · Review the Functional spec group by group, accept a whole group

**Module** `review`, `functional` · **Size** M · **Status** In review · **Depends on** KO-501

**Screens**: `FinRelectureFonctionnel`, `FinRelectureGroupe`, `FinRelectureFin`.

**Why**: 28 proposals are read group by group; most groups are right as they are and are accepted in one click.

**To build**
- The Functional page of the Review (`FinRelectureFonctionnel`): back button, title, "8 relues sur 28 · proposées par
  Koklo ce matin" (the time of the last run, in the person's time zone), a green progress bar, search, and the groups
  table (Groupe with its description, Relues "3 sur 3", État "Relu" / "En cours" / "À relire"), paginated by 10 like
  every list (FinPagination). The sidebar lists the groups under Fonctionnel with their count to review or "relu".
- A group page (`FinRelectureGroupe`): title, description, "5 relues sur 12", the proposals table (N°, Proposition with
  its title and summary, Type "Nouvelle", État "Acceptée" / "Modifiée" / "À relire"), paginated by 10, and "Accepter les
  N" for the N still to review (absent when none).
- Once nothing is left to review (`FinRelectureFin`): "Tout est relu · 28 relues sur 28", a full bar, and the green
  banner "Les 28 propositions sont relues : 27 acceptées telles quelles, 1 modifiée. Le Fonctionnel peut maintenant être
  figé pour v0.1.0." with "Ouvrir le Fonctionnel".
- A reviewed feature keeps `proposedBy: koklo` and records how it was reviewed (`reviewed: accepted | modified`), so the
  counts survive; a proposal set aside is removed as today. Search here finds proposals only.

**Acceptance criteria**
- Given 7 proposals to review in "Réservation d'un créneau", when Awa presses "Accepter les 7", then the 7 say
  "Acceptée", the group says "Relu" and the counts move everywhere at once.
- Given every proposal reviewed, then the banner says how many were accepted as they were and how many modified.
- Given the Functional spec frozen for v0.1.0, then "Accepter les N" is refused with the frozen reason.

**States to cover**: empty (no proposal), loading, error, page 2, dark.

**Operations**: `functional.acceptGroup` (write, `functional.write`): accepts every proposal still to review in a group,
in one change.

**Out of scope**: proposals that change an existing feature (Type "Modifiée par Koklo", sprint 6 with evolutions).

---

### KO-503 · Review one proposal: accept, modify, set aside, and why

**Module** `review`, `functional`, `agent` · **Size** L · **Status** In review · **Depends on** KO-502

**Screens**: `FinRelectureProposition`, `FinRelectureSombre`.

**Why**: the team reads each proposal whole, with Koklo's reason, then decides in one click and moves to the next.

**To build**
- The proposal page: back, "1 sur 4 dans Paiement de l'acompte", "Écarter", "Modifier", "Accepter" (ink button with its
  check), then up and down arrows to the previous and next proposal of the group (keys `k` and `j` too).
- Under it: number and group, the badge "Nouvelle · à relire" (amber; "Acceptée" green once reviewed), title, summary,
  "Prévu pour" with the version choices and "Plus tard" and the line "Acceptée, elle entre dans la version choisie.",
  the criteria (C1…), and the purple block "Pourquoi Koklo la propose" with Koklo's reason.
- Accepting moves to the next proposal still to review in the group, or back to the group when none is left.
- "Modifier" opens the feature form of KO-403 inside the Review; saving it accepts it as "Modifiée".
- "Écarter" asks for confirmation and removes the proposal (its number is not given again).
- Koklo writes a reason for each feature it proposes (one or two sentences quoting the idea when it can), stored on
  the feature (`proposedWhy`) and in its file; the feature prompt asks for it.

**Acceptance criteria**
- Given F-016 to review, when Awa presses "Accepter", then F-016 says "Acceptée" and F-017 opens.
- Given F-016 planned for v0.2.0 in "Prévu pour", when Awa accepts it, then it is planned for v0.2.0.
- Given Awa modifies F-016's title and saves, then it counts as "modifiée" in the banner of KO-502.
- Given a feature proposed before this sprint, then the page shows no "Pourquoi" block.

**States to cover**: loading, error, accepting, conflict (someone else changed it: reload), last of the group, dark.

**Operations**: `functional.acceptProposed` (replaces `functional.keepProposed`, with an optional `plannedFor`),
`functional.dismissProposed`, `functional.updateFeature` (accepts as modified when the feature was to review).

**Out of scope**: choosing the version of a proposal among parallel versions (`FinParRelecture`, sprint 6).

---

### KO-504 · Hand the review over to the Review app, then freeze

**Module** `functional` · **Size** S · **Status** In review · **Depends on** KO-503

**Screens**: `FinRelecturePret`, `FinCadrageFige`.

**Why**: sprint 4 reviewed proposals from the feature sheet while the Review app did not exist; the Functional spec now
sends the team to the Review and offers to freeze once everything is reviewed.

**To build**
- The Functional window's banner: while proposals wait, "N propositions de Koklo à relire" with "Ouvrir la Relecture"
  (opens the Review on the Functional page); once all are reviewed, the green banner "Tout est relu · Figez le
  Fonctionnel : Marie pourra valider v0.1.0. Les autres livrables restent facultatifs." with "Figer pour v0.1.0" (its
  lock icon), as `FinRelecturePret` draws it.
- The groups table says "Relue" for a group whose proposals are all reviewed.
- The feature sheet of a proposal to review links to its page in the Review instead of "Garder" / "Écarter".
- The Framing folder suggests "Relecture" under Functional while proposals wait (Koklo's purple line), then nothing.

**Acceptance criteria**
- Given 20 proposals to review, when Awa opens Fonctionnel, then the banner offers "Ouvrir la Relecture" and freezing is
  refused with the reason "20 propositions à relire".
- Given every proposal reviewed, then the banner offers "Figer pour v0.1.0" and freezing works.

**States to cover**: proposals waiting, all reviewed, frozen (the banner of KO-407), dark.

**Operations**: none new.

---

### KO-505 · Put Koklo beside the Review

**Module** `review`, `apps/web`, `agent` · **Size** S · **Status** In review · **Depends on** KO-502, KO-209

**Screens**: `FinKokloACoteRelecture`.

**Why**: while reviewing, the team asks Koklo why it proposed something, and lets it do the clicks it suggests.

**To build**
- The Review window takes Koklo beside it as any window does (KO-209): titled "À côté de Relecture", the window keeps
  its whole width less Koklo's panel ("one window, one block").
- Koklo knows what the window shows (deliverable, group, proposal) and answers from the proposals and their reasons.
- Its suggestions are chips under its answer ("Montrer la phrase de l'idée", "Accepter les 7"); a chip that changes
  something prepares the operation as a confirmation card, sent with the person's click (ADR 0005).

**Acceptance criteria**
- Given the Review open on a group, when Awa asks "Pourquoi tu proposes ces fonctionnalités ?", then Koklo answers from
  the reasons of the group's proposals.
- Given Koklo suggests "Accepter les 7", when Awa presses it then confirms, then the 7 are accepted.

**States to cover**: no AI key, provider error, dark.

**Operations**: none new: the agent uses `functional.reviewSummary`, `functional.get`, `functional.acceptGroup`,
`functional.acceptProposed`.

---

### KO-506 · Submit the version to Marie

**Module** `versions`, `core/platform` · **Size** M · **Status** In review · **Depends on** KO-407, KO-304

**Screens**: `FinVersionsPrete`, `FinVersionsSoumettre`, `FinVersionsChezMarie`, `FinVersionsSombre`.

**Why**: once the Functional spec is frozen, the team hands the version to its client to validate.

**To build**
- A new module `versions` (preview) with the Versions app ("Plusieurs versions en même temps", red tag icon) on the
  project desktop and the dock. This sprint builds the page of the current version only: sidebar "Versions" with the
  current version and its state; the other versions are listed without a page until sprint 6.
- The version page: "Version 0.1.0" with its state badge, its goal, the five steps (Cadrage, Validation, Construction,
  Recette, Livraison) with the current one marked, and "Contenu de v0.1.0" (each deliverable, its counts and its
  state).
- "Prête pour Marie" (`FinVersionsPrete`) once the Functional spec is frozen: what she will receive (only the parts
  that have content) and "Soumettre à Marie", which opens `FinVersionsSoumettre`: the client's name and company, "Tout
  est relu, rien n'attend dans Relecture.", "Un mot pour Marie" prefilled, the note, "Annuler" and "Soumettre à Marie".
- Submitting moves the version to `with_client`, sends the client an e-mail (template `notice`, with the link to her
  "Votre projet") and the badge says "v0.1.0 · à valider" for the team and "v0.1.0 · à valider par vous" for her. Her
  desktop reaches the "validation" stage.
- "Chez Marie depuis le 7 févr." (`FinVersionsChezMarie`): her progress ("Ce que fera le site", "4 groupes sur 6
  validés"), "Relancer Marie" (sends the e-mail again, once a day at most), and her change requests (KO-508).
- A project without a client account: "Soumettre à Marie" is replaced by "Inviter votre client" (Team).

**Acceptance criteria**
- Given the Functional spec of v0.1.0 frozen and Marie invited, when Awa submits, then v0.1.0 is "à valider", Marie gets
  one e-mail and her desktop shows "Votre projet" at the validation stage.
- Given a proposal still to review or the Functional spec not frozen, then submitting is refused with its reason.
- Given Awa presses "Relancer Marie" twice in a day, then the second is refused ("Déjà relancée aujourd'hui").

**States to cover**: not ready (Functional not frozen), ready, sending, sent, no client, e-mail failure, dark.

**Operations**: `versions.submit` (irreversible: sends an e-mail; permission `versions.manage`), `versions.remind`
(irreversible), `versions.get` (read: steps, contents, client progress).

**Out of scope**: list of versions, parallel versions, signature, tags, Changes tab (sprint 6).

---

### KO-507 · Let Marie read what her site will do and validate it group by group

**Module** `functional`, `core/kit`, `core/shell` · **Size** L · **Status** In review · **Depends on** KO-506

**Screens**: `FinMarieValider`, `FinMarieValiderGroupe`, `FinMarieGroupeListe`, `FinMarieFonctionnalite`,
`FinMarieValiderSombre`.

**Why**: Marie validates what she understands: groups of features in her words, each with what must work.

**To build**
- A Kit way for a module's client view to join another module's client app as a sidebar group with its routes: the
  Functional module adds "Ce que fera votre site" to Marie's "Votre projet" window, under "Votre idée", once the version
  is with her.
- "Ce que fera votre site" (`FinMarieValider`): "6 groupes · 4 validés · envoyés par Awa le 7 févr.", search, the amber
  banner "Il reste un groupe à valider : Agenda du salon" with "Continuer", and the groups table (Contenu "4
  fonctionnalités", État "Validé" / "À valider" / "Changement demandé"). The sidebar lists the groups with their state.
- A group (`FinMarieValiderGroupe`, `FinMarieGroupeListe`): the features as cards with "N choses à vérifier", the state
  on the right, "Valider ce groupe", "Demander un changement" and "Un mot pas clair ?" (opens Koklo, KO-308); once
  validated, "Vous avez validé ce groupe le 8 févr." and no buttons.
- A feature (`FinMarieFonctionnalite`): "1 sur 4 dans…", up and down, title, summary, "Ce qui doit marcher" with its
  note and the numbered criteria, "Demander un changement", "Un mot pas clair ?".
- She sees only what is planned for the version she validates; numbers (F-016, C1) are not shown to her.
- The desktop's "waiting for your opinion" card and the bell say what is left ("Valider la version 0.1.0 · 4
  validés").
- Each validation is recorded per version, group and person, and logged; the team sees it in "Chez Marie".

**Acceptance criteria**
- Given v0.1.0 with Marie, when she opens "Votre projet", then she sees "Ce que fera votre site" with its 6 groups "À
  valider".
- Given she presses "Valider ce groupe" on "Agenda du salon", then the group says "Validé" for her and the team's "Chez
  Marie" says one more group validated.
- Given a Viewer (Business role), then she reads but sees no "Valider ce groupe".
- Given the version still in framing, then Marie sees no "Ce que fera votre site".

**States to cover**: loading, error, all validated (the banner says so; signing is sprint 6), phone (one column), dark.

**Operations**: `functional.clientSpec` (read, `functional.read`, client view: groups and features of the version, no
internal fields), `functional.validateGroup` (write, `functional.validate`).

**Out of scope**: signing the version (`FinMarieToutValide`, `FinMarieSigner*`, sprint 6), the screens (sprint 8), the
summaries (sprint 13).

---

### KO-508 · Let Marie ask for a change, and the team answer her

**Module** `functional`, `versions` · **Size** M · **Status** In review · **Depends on** KO-507

**Screens**: `FinMarieChangement`, `FinMarieReponse`, `FinVersionsChezMarie` (the request line).

**Why**: when something is not what she wants, Marie says it in her words and gets an answer where she asked.

**To build**
- "Demander un changement" on a group or a feature opens the dialog `FinMarieChangement`: title, what it is about, "Qu'
  aimeriez-vous changer ?", the note "Écrivez avec vos mots…", "Annuler", "Envoyer à l'équipe". The group then says
  "Changement demandé" (blue).
- The team is notified (bell and the "Chez Marie" card: "1 changement demandé sur les Rappels…" with "Répondre"); the
  answer dialog takes a text; the group's page shows the exchange as `FinMarieReponse` draws it (avatar, "Vous, le 8
  févr.", the quote; then Awa's answer), and Marie is notified.
- After an answer Marie can validate the group as it is, or ask again; "Prévu plus tard" lists the group's features
  planned for a later version ("Noté pour une prochaine version…").
- Requests are stored per version and group (feature optional), with author, text, answer, dates; they are logged.

**Acceptance criteria**
- Given Marie asks for a change on "Agenda du salon", then the team gets one notification and "Chez Marie" shows the
  request with "Répondre".
- Given Awa answers, then Marie sees the answer on the group and the group stays "Changement demandé" until she
  validates it.
- Given an empty request, then "Envoyer à l'équipe" is disabled.

**States to cover**: sending, error, answered, asked again, dark.

**Operations**: `functional.requestChange` (write, `functional.comment`; irreversible: it notifies the team),
`functional.answerChange` (write, `functional.write`; irreversible: it notifies the client), `functional.changes`
(read).

**Out of scope**: turning a request into a change of the next version (Changes tab, sprint 6).

---

### KO-509 · Finish the sprint: dark mode, screen comparison and the validation journey

**Module** `e2e`, `review`, `versions`, `functional` · **Size** S · **Status** To do · **Depends on** KO-501 to KO-508

**Screens**: every board of this sprint.

**Why**: the sprint ends with screens that match their boards and a journey that works end to end.

**To build**
- Every board of this sprint compared by CI (`docs/screens/index.json`), with a demo state each; the remaining
  differences are drifts with a follow-up ticket.
- An end-to-end journey against the real API: Koklo's proposal reviewed (one accepted, one modified, a group accepted),
  Functional frozen, version submitted, Marie validates a group, asks for a change, Awa answers, Marie validates.
- The roadmap's states updated.

**Acceptance criteria**
- Given CI, then every board of the sprint is compared or declared as a drift with its ticket, and the journey passes.
