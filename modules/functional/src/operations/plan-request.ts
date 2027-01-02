/**
 * A change the client asked for while trying the built version (sprint 10, KO-1007): the Acceptance app's return the
 * team classified as a change request is planned in the next version as an answered change is (`planIn` of
 * `functional.answerChange`), or in "Later" when no version waits. Called by `acceptance.classify`, never imported.
 */
import { defineOperation, Forbidden, Invalid, NotFound, z } from "@koklo/kit";
import { functionalChangeRequests } from "../db/tables.ts";
import { cleanChangeText } from "../domain/client.ts";
import { message } from "../messages.ts";
import { Planned, planChange, requestedFeature, requestsOf } from "./changes.ts";
import { worksOnIt } from "./read.ts";
import { GroupId, groupOf, lockSpec } from "./shared.ts";
import { projectOf } from "./validation-store.ts";

/** A version of the project (`0.2.0`, or `v0.2.0`). */
const VersionNumber = z
  .string()
  .regex(/^v?\d+\.\d+\.\d+$/)
  .transform((value) => value.replace(/^v/, ""));

export const planRequest = defineOperation({
  id: "functional.planRequest",
  summary:
    "Plans a change the client asked for while trying the built version (KO-1007; acceptance.classify calls it for a return classified as a change request): her words (plain text up to 2000 characters) on a group of the signed version she tried (`version`, such as 0.1.0; `group`, its folder), and who asked (`by`, the client's person id). With `planIn` (an unsigned version above the signed one, such as 0.2.0) the change is planned there as functional.answerChange plans an answered change: a new feature of the group titled after her words; with `planIn` null, a new feature of the group is planned for Later. The request is recorded as asked during her trials and answered with `answer` (the team's note to her; a short default when left out), so the version lists it as asked for by her. The agency's (functional.write).",
  permission: "functional.write",
  effect: "write",
  input: z.object({
    projectId: z.uuid(),
    version: VersionNumber,
    group: GroupId,
    text: z.string().max(2000),
    by: z.string().min(1).max(100).nullable().optional(),
    answer: z.string().max(2000).optional(),
    planIn: VersionNumber.nullable(),
  }),
  output: z.object({
    id: z.uuid(),
    /** Where it was planned; `version` null for Later. */
    planned: Planned.extend({ version: z.string().nullable() }),
  }),
  async run({ input, ctx }) {
    if (ctx.actor.kind === "system") {
      throw new Forbidden({ message: "A change request is planned by a person." });
    }
    if (!(await worksOnIt(ctx))) throw new NotFound();
    const text = cleanChangeText(input.text);
    if (text === "") {
      throw new Invalid({ key: "functional.error.changeEmpty", message: "The request is empty" });
    }
    const group = await groupOf(ctx, input.group);
    const { organizationId, projectId } = projectOf(ctx);
    const answer =
      cleanChangeText(input.answer ?? "") ||
      ctx.t(
        input.planIn
          ? message("functional.change.plannedIn", { version: input.planIn })
          : message("functional.change.plannedLater", {}),
      );
    if (ctx.spaceId === null)
      throw new Error("A change request is written in the project's space.");
    const row = await requestsOf(ctx).insert(functionalChangeRequests, {
      organizationId,
      spaceId: ctx.spaceId,
      projectId,
      version: input.version,
      groupId: group.id,
      userId: input.by ?? null,
      text,
      answer,
      answeredByUserId: ctx.actor.userId,
      answeredAt: new Date(),
      origin: "acceptance",
    });
    let planned: {
      version: string | null;
      feature: string;
      title: string;
      change: "new" | "modified";
    };
    if (input.planIn) {
      planned = await planChange(ctx, row, { version: input.planIn });
    } else {
      await lockSpec(ctx, projectId);
      const versions = await ctx.spec.versions();
      planned = {
        version: null,
        ...(await requestedFeature(ctx, row, versions, null)),
        change: "new",
      };
    }
    await requestsOf(ctx).update(
      functionalChangeRequests,
      { id: row.id, organizationId, projectId },
      { plannedVersion: planned.version, plannedFeatureId: planned.feature },
    );
    return { id: row.id, planned };
  },
  log: ({ output }) =>
    message("functional.log.requestPlanned", {
      id: output.planned.feature,
      version: output.planned.version ?? "",
      later: output.planned.version === null ? "yes" : "no",
    }),
});
