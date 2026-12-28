import type { ReviewableDeliverable } from "@koklo/kit";
import { REVIEW_DELIVERABLES } from "../../domain/cards.ts";

/**
 * The Review's addresses, like the Functional window's: the home `/`, a deliverable's page `/deliverable/<id>`. KO-502
 * adds a group under it (`/deliverable/<id>/group/<group>`) and KO-503 a proposal; what follows "?" (a page, a search)
 * stays the screen's own.
 */
export const HOME = "/";

export const deliverableRoute = (id: ReviewableDeliverable) => `/deliverable/${id}`;

/** The deliverable a route names; undefined for a hand-typed name that is none. */
export const deliverableOf = (value: string | undefined): ReviewableDeliverable | undefined =>
  REVIEW_DELIVERABLES.find((id) => id === value);
