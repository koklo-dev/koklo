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

The Review reads the declared modules only: Data, Security… join it later without `review` changing. Startup refuses a
`review` that names no read operation of the module made with `defineReviewSummary`, and two modules answering for one
deliverable. Only the Functional spec takes part in sprint 5.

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
- `/deliverable/<id>`: a deliverable's page, the counts for now; KO-502 adds its groups.
