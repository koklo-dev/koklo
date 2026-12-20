import { defineOperation, z } from "@koklo/kit";
import { CLIENT_PAGES, type IdeaPageState, pagesOf, REQUIRED_PAGE } from "../domain/pages.ts";
import { latestVersion, PageOut, storedPages } from "./shared.ts";

export const getIdea = defineOperation({
  id: "idea.get",
  summary:
    "Gives the project's idea. For the team (who can write it): its five pages (need, who it is for, goals, scope, competition) in order, each with its status, its Markdown text, its version and whether the team set it aside (dismissed); a page nobody wrote yet is empty. For the client side: nothing until the idea is published, then only the pages the team published among the need, who it is for and the goals, as they were frozen: the scope, the competition and the dismissed pages are not given. published is the frozen version (null while the idea is a draft). canWrite says whether the caller can write; canPublish whether they can publish.",
  permission: "idea.read",
  input: z.object({ projectId: z.uuid() }),
  output: z.object({
    pages: z.array(PageOut),
    /** Whether the caller can write the idea: the screen shows the editing controls only then. */
    canWrite: z.boolean(),
    /** The latest frozen version of the idea; null while it was never published. */
    published: z.object({ version: z.number().int(), publishedAt: z.string() }).nullable(),
    /** Whether the caller can publish the idea: the screen shows the button only then. */
    canPublish: z.boolean(),
  }),
  effect: "read",
  async run({ ctx }) {
    const [canWrite, canPublish] = await Promise.all([
      ctx.can("idea.write"),
      ctx.can("idea.publish"),
    ]);
    const frozen = await latestVersion(ctx);
    const published = frozen ? { version: frozen.number, publishedAt: frozen.publishedAt } : null;
    if (canWrite)
      return { pages: pagesOf(await storedPages(ctx)), canWrite, published, canPublish };
    // The client side is given the frozen pages it may read, and nothing else: what is not given cannot leak.
    const shared: IdeaPageState[] = (frozen?.pages ?? [])
      .filter((page) => (CLIENT_PAGES as readonly string[]).includes(page.id))
      .map((page) => ({
        id: page.id as IdeaPageState["id"],
        required: page.id === REQUIRED_PAGE,
        status: "stable" as const,
        contentMd: page.contentMd,
        dismissed: false,
        version: page.version,
      }));
    return { pages: shared, canWrite, published, canPublish };
  },
});
