import type { ReviewableDeliverable } from "@koklo/kit";
import { REVIEW_DELIVERABLES } from "../../domain/cards.ts";

/**
 * The Review's addresses, like the Functional window's: the home `/`, a deliverable's page `/deliverable/<id>`, one
 * of its groups `/deliverable/<id>/group/<group>` (KO-502) and one proposal `/deliverable/<id>/proposal/<number>`
 * (KO-503). What follows "?" is the screen's own: the page of the list (`page`) and the words searched (`q`).
 */
export const HOME = "/";

export const deliverableRoute = (id: ReviewableDeliverable) => `/deliverable/${id}`;

export const groupRoute = (id: ReviewableDeliverable, group: string) =>
  `/deliverable/${id}/group/${encodeURIComponent(group)}`;

export const proposalRoute = (id: ReviewableDeliverable, proposal: string) =>
  `/deliverable/${id}/proposal/${encodeURIComponent(proposal)}`;

/** The deliverable a route names; undefined for a hand-typed name that is none. */
export const deliverableOf = (value: string | undefined): ReviewableDeliverable | undefined =>
  REVIEW_DELIVERABLES.find((id) => id === value);

export interface ListAddress {
  readonly page: number;
  /** The words searched; empty when nothing is. */
  readonly query: string;
}

/** What a hand-typed address holds that is not a page or words is ignored. */
export function readAddress(path: string): ListAddress {
  const search = new URLSearchParams(path.split("?")[1] ?? "");
  const page = Math.floor(Number(search.get("page")));
  return {
    page: Number.isSafeInteger(page) && page > 1 ? page : 1,
    query: (search.get("q") ?? "").trim().slice(0, 200),
  };
}

export function withAddress(route: string, { page, query }: ListAddress): string {
  const search = new URLSearchParams();
  if (query) search.set("q", query);
  if (page > 1) search.set("page", String(page));
  const text = search.toString();
  return text ? `${route}?${text}` : route;
}
