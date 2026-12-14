import { defineOperation, z } from "@koklo/kit";
import { message } from "../messages.ts";

export const wave = defineOperation({
  id: "example.wave",
  summary: "Waves at the team of a project, which leaves a line in the activity log.",
  permission: "example.write",
  input: z.object({ projectId: z.uuid(), name: z.string().trim().min(1).max(100) }),
  output: z.object({ waved: z.literal(true) }),
  effect: "write",
  async run({ input, ctx }) {
    await ctx.emit("example.waved", { projectId: input.projectId, name: input.name });
    return { waved: true as const };
  },
  // Names typed by people stay parameters: the entry is rendered in each reader's language.
  log: ({ input }) => message("example.log.waved", { name: input.name }),
});
