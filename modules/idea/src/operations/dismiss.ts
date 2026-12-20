import { defineOperation, Invalid, z } from "@koklo/kit";
import { IDEA_PAGE_IDS, IDEA_PAGE_KIND, pageMessageKey, REQUIRED_PAGE } from "../domain/pages.ts";
import { message } from "../messages.ts";
import {
  createPage,
  PageOut,
  type StoredIdeaPage,
  storedPages,
  templateData,
  today,
} from "./shared.ts";

/** The data of a page with `dismissed` set or cleared; the rest stays as it is. */
function withDismissed(data: Readonly<Record<string, unknown>>, dismissed: boolean) {
  const { dismissed: _before, ...rest } = data;
  return { ...rest, updatedAt: today(), ...(dismissed ? { dismissed: true as const } : {}) };
}

async function setDismissed(
  ctx: Parameters<typeof storedPages>[0],
  id: (typeof IDEA_PAGE_IDS)[number],
  dismissed: boolean,
) {
  const current: StoredIdeaPage | undefined = (await storedPages(ctx)).get(id);
  const page = (status: string, contentMd: string, version: number | null) => ({
    id,
    required: id === REQUIRED_PAGE,
    status: status as "empty" | "draft" | "review" | "stable",
    contentMd,
    dismissed,
    version,
  });
  // Already as asked: nothing to write, nothing in the log's way.
  if (current && current.dismissed === dismissed) {
    return { changed: false, page: page(current.status, current.contentMd, current.version) };
  }
  if (!current) {
    // Restoring a page nobody wrote, or setting one aside before its first word: only the second writes.
    if (!dismissed) return { changed: false, page: page("empty", "", null) };
    const { version } = await createPage(ctx, { ...templateData(id), dismissed: true });
    return { changed: true, page: page("empty", "", version) };
  }
  const { version } = await ctx.spec.write({
    op: "update",
    kind: IDEA_PAGE_KIND,
    key: id,
    baseVersion: current.version,
    data: withDismissed(current.data, dismissed),
  });
  return { changed: true, page: page(current.status, current.contentMd, version) };
}

export const dismissPage = defineOperation({
  id: "idea.dismissPage",
  summary:
    "Sets an optional page of the idea aside: it stays in the project, shown as dismissed to the team, hidden from the client side and left out when the idea is published. The need page is required and cannot be dismissed. Calling it on a dismissed page changes nothing.",
  permission: "idea.write",
  input: z.object({ projectId: z.uuid(), page: z.enum(IDEA_PAGE_IDS) }),
  output: z.object({ page: PageOut, changed: z.boolean() }),
  effect: "write",
  async run({ input, ctx }) {
    if (input.page === REQUIRED_PAGE) {
      throw new Invalid({ key: "idea.error.requiredPage", message: "The need page is required" });
    }
    const { page, changed } = await setDismissed(ctx, input.page, true);
    return { page, changed };
  },
  // A call that changed nothing has no line in the log.
  log: ({ input, output }) =>
    output.changed ? message("idea.log.pageDismissed", { page: pageMessageKey(input.page) }) : null,
});

export const restorePage = defineOperation({
  id: "idea.restorePage",
  summary:
    "Brings a dismissed page of the idea back, with the text it had. Calling it on a page that is not dismissed changes nothing.",
  permission: "idea.write",
  input: z.object({ projectId: z.uuid(), page: z.enum(IDEA_PAGE_IDS) }),
  output: z.object({ page: PageOut, changed: z.boolean() }),
  effect: "write",
  async run({ input, ctx }) {
    const { page, changed } = await setDismissed(ctx, input.page, false);
    return { page, changed };
  },
  log: ({ input, output }) =>
    output.changed ? message("idea.log.pageRestored", { page: pageMessageKey(input.page) }) : null,
});
