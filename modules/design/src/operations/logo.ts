import { defineOperation, z } from "@koklo/kit";
import { designLogos } from "../db/tables.ts";
import { message } from "../messages.ts";

/** The most characters a logo may take: the organization's rule (KO-103, `LOGO_MAX_LENGTH`). */
export const LOGO_MAX_LENGTH = 80_000;

/** A small PNG, JPEG or WebP picture as a data URL, never a link (the screen shrinks it first). */
export const Logo = z
  .string()
  .max(LOGO_MAX_LENGTH)
  .regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/);

export const setLogo = defineOperation({
  id: "design.setLogo",
  summary:
    "Sets the client's logo for the project, which Koklo reads when it proposes a design system: a small PNG, JPEG or WebP picture as a data URL (80,000 characters at most). `logo: null` removes it.",
  permission: "design.write",
  effect: "write",
  input: z.object({ projectId: z.uuid(), logo: Logo.nullable() }),
  output: z.object({ logo: z.string().nullable() }),
  async run({ input, ctx }) {
    const [held] = await ctx.db.select(designLogos, {
      where: { projectId: input.projectId },
      limit: 1,
    });
    if (input.logo === null) {
      if (held) await ctx.db.delete(designLogos, { id: held.id });
    } else if (held) {
      await ctx.db.update(designLogos, { id: held.id }, { logo: input.logo });
    } else {
      await ctx.db.insert(designLogos, { projectId: input.projectId, logo: input.logo });
    }
    return { logo: input.logo };
  },
  log: ({ output }) =>
    message(output.logo === null ? "design.log.logoRemoved" : "design.log.logoSet", {}),
});
