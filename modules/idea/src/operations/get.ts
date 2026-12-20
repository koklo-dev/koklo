import { defineOperation, z } from "@koklo/kit";
import { IDEA_PAGE_IDS, IDEA_PAGE_KIND, pagesOf, type StoredPage } from "../domain/pages.ts";

const Page = z.object({
  id: z.enum(IDEA_PAGE_IDS),
  required: z.boolean(),
  status: z.enum(["empty", "draft", "review", "stable"]),
  contentMd: z.string(),
  version: z.number().int().nullable(),
});

const Stored = z.object({
  status: z.enum(["empty", "draft", "review", "stable"]),
  contentMd: z.string(),
});

export const getIdea = defineOperation({
  id: "idea.get",
  summary:
    "Gives the project's idea: its five pages (need, who it is for, goals, scope, competition) in order, each with its status and its Markdown text. A page nobody wrote yet is empty.",
  permission: "idea.read",
  input: z.object({ projectId: z.uuid() }),
  output: z.object({ pages: z.array(Page) }),
  effect: "read",
  async run({ ctx }) {
    const items = await ctx.spec.list(IDEA_PAGE_KIND);
    const stored = new Map<string, StoredPage & { version: number }>();
    for (const item of items) {
      const page = Stored.safeParse(item.data);
      if (page.success) stored.set(item.key, { ...page.data, version: item.version });
    }
    return { pages: pagesOf(stored) };
  },
});
