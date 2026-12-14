import { defineOperation, z } from "@koklo/kit";

export const sayHello = defineOperation({
  id: "example.hello",
  summary: "Says hello to someone, from a project, in the reader's language.",
  permission: "example.read",
  input: z.object({ projectId: z.uuid(), name: z.string().trim().min(1).max(100) }),
  output: z.object({ projectId: z.uuid(), greeting: z.string() }),
  effect: "read",
  async run({ input, ctx }) {
    return {
      projectId: input.projectId,
      greeting: ctx.t("example.hello.greeting", { name: input.name }),
    };
  },
});
