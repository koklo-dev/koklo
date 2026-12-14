import { defineOperation, z } from "@koklo/kit";
import { message } from "../messages.ts";

/**
 * An irreversible operation reserved to the owner and admins (the core's `project.manage`), so platform tests can
 * check what every door does with both: an agent's call waits for its person's confirmation in Koklo (KO-004).
 */
export const seal = defineOperation({
  id: "example.seal",
  summary:
    "Seals the greetings of a project for good: an irreversible action, reserved to owners and admins.",
  permission: "project.manage",
  input: z.object({ projectId: z.uuid(), name: z.string().trim().min(1).max(100) }),
  output: z.object({ sealed: z.literal(true) }),
  effect: "irreversible",
  async run() {
    return { sealed: true as const };
  },
  log: ({ input }) => message("example.log.sealed", { name: input.name }),
});
