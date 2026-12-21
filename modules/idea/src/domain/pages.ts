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

/** The spec element kind of a frozen version of the idea: one YAML file per number (`idea/versions/<n>.yaml`). */
export const IDEA_VERSION_KIND = "idea-version";

/**
 * The pages the client side reads once the idea is published. The scope and the competition stay internal to the team:
 * they are never in what the client side is given, whatever the door.
 */
export const CLIENT_PAGES = [
  "besoin",
  "pour-qui",
  "objectifs",
] as const satisfies readonly IdeaPageId[];

export const isIdeaPageId = (value: string): value is IdeaPageId =>
  (IDEA_PAGE_IDS as readonly string[]).includes(value);

/** The route of a page in the window (`/` is the need, the first page). */
export const routeOfPage = (id: IdeaPageId): string => (id === IDEA_PAGE_IDS[0] ? "/" : `/${id}`);

/**
 * The title a page's file carries (`idea/<id>.md`), the same five the project's creation writes into the index. It is
 * the spec's own text, in the project's language; the screen shows the catalog's title instead.
 */
export const PAGE_FILE_TITLES: Readonly<Record<IdeaPageId, string>> = {
  besoin: "Le besoin",
  "pour-qui": "Pour qui",
  objectifs: "Ce qui doit changer",
  perimetre: "Ce qui attendra",
  concurrence: "Concurrence",
};

/** The longest text a page keeps (the spec's own limit). */
export const MAX_PAGE_TEXT = 50_000;

export type IdeaPageStatus = "empty" | "draft" | "review" | "stable";

/** What the spec holds for a page, as far as the window needs it. */
export interface StoredPage {
  readonly status: IdeaPageStatus;
  readonly contentMd: string;
  /** Set aside by the team: it stays in the spec and can be restored, but does not go with the idea. */
  readonly dismissed?: boolean;
}

export interface IdeaPageState {
  readonly id: IdeaPageId;
  readonly required: boolean;
  readonly status: IdeaPageStatus;
  readonly contentMd: string;
  readonly dismissed: boolean;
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
      dismissed: found?.dismissed === true,
      version: found?.version ?? null,
    };
  });
}

/** What the client side shows: the pages the team has not set aside. */
export const keptPages = <Page extends { readonly dismissed: boolean }>(
  pages: readonly Page[],
): Page[] => pages.filter((page) => !page.dismissed);

/** The status a saved text gives the page: nothing written is empty, anything else is a draft until it is reviewed. */
export const statusOfText = (contentMd: string): IdeaPageStatus =>
  contentMd.trim() === "" ? "empty" : "draft";

/** A page as the log's messages name it (`select` cases cannot hold a hyphen): `pour-qui` is `pourQui`. */
export const pageMessageKey = (id: IdeaPageId): string =>
  id.replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase());
