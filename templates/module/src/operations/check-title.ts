import { defineOperation, z } from "@koklo/kit";
import { cleanTitle, TITLE_MAX_LENGTH, titleIssue } from "../domain/title.ts";

/**
 * The module's first operation, served on the three doors once the module is enabled: the screen
 * (`/rpc/module-template/checkTitle`), MCP and Koklo. A read: it changes nothing, so it needs no log entry.
 */
export const checkTitle = defineOperation({
  id: "module-template.checkTitle",
  summary: "Checks a title before it is used in the project, and says what is wrong with it.",
  permission: "module-template.read",
  input: z.object({ projectId: z.uuid(), title: z.string().max(1000) }),
  output: z.object({ title: z.string(), valid: z.boolean(), hint: z.string() }),
  effect: "read",
  async run({ input, ctx }) {
    const title = cleanTitle(input.title);
    const issue = titleIssue(title);
    const hint =
      issue === "empty"
        ? ctx.t("moduleTemplate.title.empty")
        : issue === "tooLong"
          ? ctx.t("moduleTemplate.title.tooLong", { max: TITLE_MAX_LENGTH })
          : ctx.t("moduleTemplate.title.ok");
    return { title, valid: issue === undefined, hint };
  },
});
