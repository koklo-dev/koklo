import { Conflict, defineOperation, Invalid, z } from "@koklo/kit";
import { IDEA_PAGE_IDS, IDEA_VERSION_KIND, REQUIRED_PAGE } from "../domain/pages.ts";
import { message } from "../messages.ts";
import { latestVersion, storedPages } from "./shared.ts";

/** What the event `idea.published` carries: the project and the number of the version that was frozen. */
export const IdeaPublished = z.object({ projectId: z.uuid(), version: z.number().int().min(1) });

const alreadyPublished = () =>
  new Conflict({ key: "idea.error.alreadyPublished", message: "The idea is already published" });

/** PostgreSQL's unique violation (23505), possibly wrapped by the driver or the ORM: the other click's insert won. */
function isUniqueViolation(error: unknown): boolean {
  for (let cause = error, depth = 0; cause instanceof Error && depth < 5; depth++) {
    if ((cause as { code?: unknown }).code === "23505") return true;
    cause = cause.cause;
  }
  return false;
}

export const publishIdea = defineOperation({
  id: "idea.publish",
  summary:
    "Publishes the idea: freezes the pages the team kept (the dismissed and the empty ones are left out) as version 1, opens the framing, and makes the need, who it is for and the goals visible to the client side; the scope and the competition stay internal to the team. The need page must be filled first. An idea that is already published cannot be published again.",
  permission: "idea.publish",
  input: z.object({ projectId: z.uuid() }),
  output: z.object({ version: z.number().int(), publishedAt: z.string() }),
  effect: "write",
  async run({ input, ctx }) {
    const stored = await storedPages(ctx);
    if ((stored.get(REQUIRED_PAGE)?.contentMd ?? "").trim() === "") {
      throw new Invalid({ key: "idea.error.needRequired", message: "The need page is empty" });
    }
    if (await latestVersion(ctx)) throw alreadyPublished();
    const publishedAt = new Date().toISOString();
    const pages = IDEA_PAGE_IDS.flatMap((id) => {
      const page = stored.get(id);
      return page && !page.dismissed && page.contentMd.trim() !== ""
        ? [{ id, version: page.version, contentMd: page.contentMd }]
        : [];
    });
    const number = 1;
    try {
      await ctx.spec.write({
        op: "create",
        kind: IDEA_VERSION_KIND,
        data: { number, publishedAt, pages },
      });
    } catch (error) {
      // Two people publishing at the same moment: the second finds version 1 already there.
      if (
        (error instanceof Conflict && error.messageKey === "kit.error.alreadyExists") ||
        isUniqueViolation(error)
      ) {
        throw alreadyPublished();
      }
      throw error;
    }
    // Written with the action: the framing opens (the project's stage follows this event) or nothing happened.
    await ctx.emit("idea.published", { projectId: input.projectId, version: number });
    return { version: number, publishedAt };
  },
  log: ({ output }) => message("idea.log.published", { version: String(output.version) }),
});
