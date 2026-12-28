import type { bindMessages, ReviewableDeliverable } from "@koklo/kit";
import type { reviewMessages } from "../../messages.ts";

export type Messages = ReturnType<typeof bindMessages<typeof reviewMessages>>;

/** A deliverable's name, in the reader's language. */
export const nameOf = (m: Messages, id: ReviewableDeliverable): string =>
  m[`review.deliverable.${id}`]();
