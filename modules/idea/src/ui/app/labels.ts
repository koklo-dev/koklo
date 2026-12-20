import type { bindMessages } from "@koklo/kit";
import {
  IDEA_PAGE_IDS,
  type IdeaPageId,
  type IdeaPageStatus,
  routeOfPage,
} from "../../domain/pages.ts";
import type { ideaMessages } from "../../messages.ts";

export type Messages = ReturnType<typeof bindMessages<typeof ideaMessages>>;

/** The page a window path shows; the need, the first page, when the path is none of the five. */
export function pageOfPath(path: string): IdeaPageId {
  return IDEA_PAGE_IDS.find((id) => routeOfPage(id) === path) ?? IDEA_PAGE_IDS[0];
}

export const TITLES = {
  besoin: "idea.page.besoinTitle",
  "pour-qui": "idea.page.pourQuiTitle",
  objectifs: "idea.page.objectifsTitle",
  perimetre: "idea.page.perimetreTitle",
  concurrence: "idea.page.concurrenceTitle",
} as const satisfies Record<IdeaPageId, keyof Messages>;

export const HELP_KEYS = {
  besoin: "idea.help.besoin",
  "pour-qui": "idea.help.pourQui",
  objectifs: "idea.help.objectifs",
  perimetre: "idea.help.perimetre",
  concurrence: "idea.help.concurrence",
} as const satisfies Record<IdeaPageId, keyof Messages>;

export const STATUSES = {
  empty: "idea.status.empty",
  draft: "idea.status.draft",
  review: "idea.status.review",
  stable: "idea.status.stable",
} as const satisfies Record<IdeaPageStatus, keyof Messages>;
