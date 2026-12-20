/**
 * The idea's pages. Every project starts with the same five; only the need is required (the others are optional and
 * can be dismissed). A page's title and help text are catalog messages, found by the page's `id`.
 */
export const IDEA_PAGE_IDS = [
  "besoin",
  "pour-qui",
  "objectifs",
  "perimetre",
  "concurrence",
] as const;
export type IdeaPageId = (typeof IDEA_PAGE_IDS)[number];

/** The spec element kind that stores a page: one Markdown file per page (`idea/<id>.md`). */
export const IDEA_PAGE_KIND = "idea-page";

export const REQUIRED_PAGE: IdeaPageId = "besoin";

export const isIdeaPageId = (value: string): value is IdeaPageId =>
  (IDEA_PAGE_IDS as readonly string[]).includes(value);

/** The route of a page in the window (`/` is the need, the first page). */
export const routeOfPage = (id: IdeaPageId): string => (id === IDEA_PAGE_IDS[0] ? "/" : `/${id}`);

export type IdeaPageStatus = "empty" | "draft" | "review" | "stable";

/** What the spec holds for a page, as far as the window needs it. */
export interface StoredPage {
  readonly status: IdeaPageStatus;
  readonly contentMd: string;
}

export interface IdeaPageState {
  readonly id: IdeaPageId;
  readonly required: boolean;
  readonly status: IdeaPageStatus;
  readonly contentMd: string;
  /** The page's version in the spec; null while nothing was ever written (a new project). */
  readonly version: number | null;
}

/** The five pages, in order, merged with what the spec holds. A page nobody wrote yet is empty. */
export function pagesOf(
  stored: ReadonlyMap<string, StoredPage & { readonly version: number }>,
): IdeaPageState[] {
  return IDEA_PAGE_IDS.map((id) => {
    const found = stored.get(id);
    return {
      id,
      required: id === REQUIRED_PAGE,
      status: found?.status ?? "empty",
      contentMd: found?.contentMd ?? "",
      version: found?.version ?? null,
    };
  });
}
