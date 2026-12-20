import { defineOperation, Invalid, NotFound, z } from "@koklo/kit";
import {
  IDEA_PAGE_IDS,
  IDEA_PAGE_KIND,
  MAX_PAGE_TEXT,
  pageMessageKey,
  REQUIRED_PAGE,
  statusOfText,
} from "../domain/pages.ts";
import { message } from "../messages.ts";
import {
  createPage,
  editedMeanwhile,
  PageOut,
  storedPages,
  templateData,
  today,
} from "./shared.ts";

export const updatePage = defineOperation({
  id: "idea.updatePage",
  summary:
    "Saves the text of one page of the idea (Markdown). baseVersion is the page's version you read (null for a page nobody wrote yet): if the page was saved by someone else since, nothing is written and the call fails with a conflict, so read the page again and decide between the two texts.",
  permission: "idea.write",
  input: z.object({
    projectId: z.uuid(),
    page: z.enum(IDEA_PAGE_IDS),
    contentMd: z.string().max(MAX_PAGE_TEXT),
    baseVersion: z.number().int().min(1).nullable(),
    /**
     * Set by the card of an accepted proposal (`idea.propose`): the text is Koklo's, kept by the person. The page must
     * be one of the optional pages with no text yet (Koklo's text never replaces what a person wrote), and the log says
     * the page was proposed by Koklo. The person stays the author.
     */
    proposedByKoklo: z.boolean().optional(),
  }),
  output: z.object({ page: PageOut, changed: z.boolean() }),
  effect: "write",
  async run({ input, ctx }) {
    const current = (await storedPages(ctx)).get(input.page);
    if (input.proposedByKoklo) {
      // Enforced here, where the write happens, so no door can use a proposal to overwrite a page.
      if (input.page === REQUIRED_PAGE || current?.dismissed || input.contentMd.trim() === "") {
        throw new Invalid({
          key: "idea.error.proposalPage",
          message: "Koklo cannot fill this page",
        });
      }
      if ((current?.contentMd ?? "").trim() !== "") {
        throw new Invalid({ key: "idea.error.pageNotEmpty", message: "The page already has text" });
      }
    }
    const status = statusOfText(input.contentMd);
    const page = (version: number | null, dismissed: boolean) => ({
      id: input.page,
      required: input.page === REQUIRED_PAGE,
      status,
      contentMd: input.contentMd,
      dismissed,
      version,
    });
    // The same words as the stored ones: nothing to write, whatever version the caller saw. The answer carries the
    // current version and state, so a caller whose view was stale catches up without a conflict.
    if ((current?.contentMd ?? "") === input.contentMd && (current || input.baseVersion === null)) {
      return {
        page: {
          ...page(current?.version ?? null, current?.dismissed ?? false),
          status: current?.status ?? status,
        },
        changed: false,
      };
    }
    let version: number;
    let dismissed = false;
    if (input.baseVersion === null) {
      // The person saw an empty page: someone writing it first is a conflict like any other.
      if (current) throw editedMeanwhile(current.version);
      ({ version } = await createPage(ctx, {
        ...templateData(input.page),
        origin: "user",
        status,
        contentMd: input.contentMd,
      }));
    } else {
      if (!current) throw new NotFound({ message: `Idea page ${input.page} was never written` });
      dismissed = current.dismissed;
      const origin = current.data.origin === "template" ? "user" : current.data.origin;
      ({ version } = await ctx.spec.write({
        op: "update",
        kind: IDEA_PAGE_KIND,
        key: input.page,
        baseVersion: input.baseVersion,
        data: { ...current.data, origin, status, contentMd: input.contentMd, updatedAt: today() },
      }));
    }
    return { page: page(version, dismissed), changed: true };
  },
  // An unchanged text has no line; the autosave of one person on one page leaves one line per ten minutes. A proposal
  // kept by a person is its own line (another message): the autosaves that follow do not hide it, nor it them.
  log: ({ input, output }) =>
    !output.changed
      ? null
      : message(input.proposedByKoklo ? "idea.log.pageProposed" : "idea.log.pageSaved", {
          page: pageMessageKey(input.page),
        }),
  logWindowMinutes: 10,
});
