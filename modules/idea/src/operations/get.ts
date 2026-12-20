import { defineOperation, z } from "@koklo/kit";
import { pagesOf } from "../domain/pages.ts";

import { PageOut, storedPages } from "./shared.ts";

export const getIdea = defineOperation({
  id: "idea.get",
  summary:
    "Gives the project's idea: its five pages (need, who it is for, goals, scope, competition) in order, each with its status, its Markdown text, its version and whether the team set it aside (dismissed). A page nobody wrote yet is empty. Without the permission to write the idea, a dismissed page comes back empty: its text is not shared. canWrite says whether the caller can write.",
  permission: "idea.read",
  input: z.object({ projectId: z.uuid() }),
  output: z.object({
    pages: z.array(PageOut),
    /** Whether the caller can write the idea: the screen shows the editing controls only then. */
    canWrite: z.boolean(),
  }),
  effect: "read",
  async run({ ctx }) {
    const canWrite = await ctx.can("idea.write");
    const pages = pagesOf(await storedPages(ctx)).map((page) =>
      // A page the team set aside is not for the client side: its text does not leave the server.
      page.dismissed && !canWrite
        ? { ...page, status: "empty" as const, contentMd: "", version: null }
        : page,
    );
    return { pages, canWrite };
  },
});
