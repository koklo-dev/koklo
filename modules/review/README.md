# Review

The `review` module of Koklo (KO-501): Koklo proposes, the team decides. The Review app ("Relecture · Ce que Koklo
propose") lists what Koklo proposed that waits for the team, one card per deliverable of the framing folder (all of them
but Versions), so nothing is frozen without being read. It is a preview module, off unless the instance lists it in
`KOKLO_PREVIEW_MODULES`, with `framing` (see [preview modules](../../docs/guides/preview-modules.md)).

## Taking part in the review

A module whose deliverable Koklo writes proposals for declares `review` in its manifest: its deliverable and the read
operation that counts its proposals for a version, made with `defineReviewSummary` from the Kit (shared input
`{ projectId, version? }`, output `{ version, toReview, reviewed, total, proposedAt }`):

```ts
export const reviewSummary = defineReviewSummary({
  module: "functional",
  permission: "functional.read",
  async run({ input, ctx }) {
    /* count what Koklo proposed for the version */
  },
});
// koklo.module.ts
review: { deliverable: "functional", summary: "functional.reviewSummary" },
```

To open the deliverable's page with its groups (KO-502), the module also names `groups`, a read made with
`defineReviewGroups` (shared input `{ projectId, version?, group?, query?, page? }`; output: the counts, accepted and
modified, whether the person may accept, the groups holding a proposal with their counts, and the proposals of one group
or those the words find, ten a page, each with its optional `reason`), and `acceptGroup`, a logged write made with `defineReviewAcceptGroup` (input
`{ projectId, group, version? }`, output `{ group, accepted }`). `review.overview` gives each deliverable the names of
these operations, and the screen calls them through the module host.

To give each proposal its page (KO-503), the module also names `proposal`, a read made with `defineReviewProposal`
(input `{ projectId, proposal, version? }`; output: the proposal whole with its criteria, planned version, state,
`reason` (why Koklo proposed it, null for older proposals) and `baseVersion`, its group, the group's proposals in order,
and the versions it may enter), `acceptProposal`, a logged write made with `defineReviewAcceptProposal` (input
`{ projectId, proposal, baseVersion, plannedFor?, title?, summary?, criteria? }`: with changes it counts as modified)
and `dismissProposal`, a logged write made with `defineReviewDismissProposal` (input `{ projectId, proposal,
baseVersion }`). The Functional module names `functional.reviewProposal`, `functional.acceptProposed` and
`functional.dismissProposed`.

The Review reads the declared modules only: Data, Security… join it later without `review` changing. Startup refuses a
`review` that names no read operation of the module made with `defineReviewSummary`, and two modules answering for one
deliverable. Only the Functional spec takes part in sprint 5.

## Koklo beside the Review

The Review takes Koklo beside it like any window (KO-209, the purple light: "À côté de Relecture"). Its screen tells
Koklo what it shows with `useKokloPage` (KO-505): the page's title and the ids of the deliverable, group and proposal
(`pageForKoklo`), so "why these?" means the group open. Koklo reads them with the deliverable's review operations
(`functional.reviewGroups` gives each proposal's `reason`, `functional.reviewProposal` one proposal whole) and may
suggest chips (`koklo.suggest`), such as "Accepter les 7": a change it prepares that runs only when the person confirms
its card. The window then reads its counts again (the host's `changed()`, which the Koklo panel calls too).

## Operations

| Operation         | Permission    | What it gives                                                                                        |
| ----------------- | ------------- | ---------------------------------------------------------------------------------------------------- |
| `review.overview` | `review.read` | Each deliverable of a version (current by default): takes part or not, set aside or not, its counts. |

`review.read` is held by the agency's roles (Owner, Admin, Developer, Designer), not by the client side. The
operation asks every taking-part module's summary through the operations pipeline (each one checks its own permission;
a refusal leaves that card closed) and `framing.overview` for what is set aside, so the API implements it
(`apps/api/src/operations/review.ts`).

## Screens

- `FinRelecture`, `FinRelectureAccueilMilieu`: the home (`src/ui/app/home.tsx`): the cards, each with its state ("N à
  relire", "Tout est relu", "Rien à relire", "Pas dans v0.1.0"); a card of a deliverable that does not take part yet
  opens nothing. The window's sidebar lists the deliverables with their count to review.
- `FinRelectureFonctionnel`, `FinRelectureFin` (`/deliverable/<id>`, `src/ui/app/deliverable.tsx`): back, the title,
  "8 relues sur 28 · proposées par Koklo ce matin" (when, in the reader's day), the green bar, the search (proposals
  only, `?q=`), and the groups ten a page (`?page=`) with "3 sur 3" and "Relu" / "En cours" / "À relire". Once nothing is
  left, the green banner says how many were accepted as they were and modified, with "Ouvrir le Fonctionnel" (the
  module's app). Koklo having proposed nothing, the page says so. The sidebar lists the groups under the deliverable,
  with their count to review or "relu".
- `FinRelectureGroupe` (`/deliverable/<id>/group/<group>`, `src/ui/app/group.tsx`): the group's proposals ten a page
  (N°, Proposition, Type "Nouvelle", État "Acceptée" / "Modifiée" / "À relire"), "Accepter les N" for those still to
  review; a refusal (frozen, signed) is said in place. A row opens the proposal's page (or, for a module that names no
  `proposal`, the feature in its own window). After accepting, `changed()` of the module host reads again every window that listens
  (this one, the Functional window, the desktop).
- A deliverable whose module names no `groups` shows its counts only.
- `FinRelectureProposition`, `FinRelectureSombre` (`/deliverable/<id>/proposal/<number>`, `src/ui/app/proposal.tsx`):
  back, "1 sur 4 dans <group>", "Écarter" (asks first), "Modifier", "Accepter", and the previous and next proposals of
  the group (keys `k` and `j`); the number, the group and the state ("Nouvelle · à relire" amber, "Acceptée" or
  "Modifiée" green), title, summary, "Prévu pour" (the open versions and "Plus tard", sent with the acceptance), the
  criteria, and "Pourquoi Koklo la propose" when Koklo gave a reason. Accepting or setting aside opens the next proposal
  still to review in the group, or goes back to the group once none is left. "Modifier" opens the proposal's form in the
  page (`src/ui/app/proposal-form.tsx`: title, summary, criteria); saving accepts it with the changes, as modified.
  Someone changed it meanwhile: the page says so and reloads it. A proposal already reviewed shows its state only.

Each board of this module (`FinRelecture*`, `FinKokloACoteRelecture`, and `FinParRelecture`, a proposal's "Prévu pour"
among v0.1.0, v0.2.0 and "Plus tard", KO-609) is compared by `pnpm e2e:screens` in its demo state
(regions and declared drifts in `docs/screens/index.json`, follow-ups in KO-1211); `e2e/journey/validation.spec.ts`
runs the review and validation journey against the real API (KO-509).
