import { Conflict, defineOperation, Forbidden, Invalid, NotFound, z } from "@koklo/kit";
import { editedSystem, editIssues, HEX, type SystemEdit, unchanged } from "../domain/edit.ts";
import { FREE_FONTS } from "../domain/fonts.ts";
import { type DesignSystem, SYSTEM_KIND } from "../domain/spec.ts";
import { message } from "../messages.ts";
import { refuseFrozen } from "./frozen.ts";
import { held } from "./held.ts";
import { refuseClient, SystemOut, systemOut } from "./read.ts";

const oneLine = (max: number) =>
  z
    .string()
    .max(max)
    .refine((value) => !/[\p{Cc}\u2028\u2029]/u.test(value), "must stay on one line");
const name = (max: number) => oneLine(max).pipe(z.string().trim().min(1));
const px = (min: number, max: number) => z.number().int().min(min).max(max);

const TypefaceIn = z.object({
  font: z
    .string()
    .describe(
      `One of the free fonts the client's site serves itself: ${FREE_FONTS.map((font) => font.name).join(", ")}.`,
    ),
  fallback: oneLine(80),
  weight: z.number().int().min(100).max(900),
  sizes: z
    .object({
      phone: px(8, 200).optional(),
      desktop: px(8, 200).optional(),
      tablet: px(8, 200).optional(),
    })
    .describe("The size in px on each support."),
  lineHeight: z.number().min(0.8).max(3),
});

const LookIn = z
  .object({
    fill: name(60).optional().describe("The name of the charte's colour it is filled with."),
    text: z
      .object({
        color: name(60).describe("The name of the charte's colour of its text."),
        size: px(8, 96),
        weight: z.number().int().min(100).max(900),
      })
      .optional(),
    radius: px(0, 100).optional(),
    height: px(16, 200).optional(),
    padding: px(0, 100).optional().describe("Its inline padding, in px."),
  })
  .describe(
    "How it is drawn, set by hand; what is left out comes from its tokens. Null, as design.system gives it, when nothing is set.",
  );

export const UpdateSystemInput = z.object({
  projectId: z.uuid(),
  baseRevision: z
    .number()
    .int()
    .min(1)
    .describe(
      "The revision of the design system you read: if it was saved since, nothing is written.",
    ),
  colors: z
    .array(
      z.object({
        name: name(60),
        value: z.string().regex(HEX).describe("#rrggbb"),
        usage: oneLine(200),
      }),
    )
    .min(1)
    .max(16),
  typography: z.object({ titles: TypefaceIn, text: TypefaceIn }),
  components: z
    .array(
      z.object({
        name: name(80),
        role: oneLine(200),
        tokens: z.array(name(80)).max(20),
        states: z.array(name(40)).max(10),
        look: LookIn.nullable().optional(),
      }),
    )
    .max(40),
});

export type UpdateSystemInput = z.infer<typeof UpdateSystemInput>;

/** Strips the keys a door may send as undefined, so the spec keeps only what is set. */
function editFrom(input: z.infer<typeof UpdateSystemInput>): SystemEdit {
  return {
    colors: input.colors,
    typography: input.typography,
    components: input.components.map(({ look, ...component }) => ({
      ...component,
      ...(look ? { look } : {}),
    })),
  };
}

export const updateSystem = defineOperation({
  id: "design.updateSystem",
  summary:
    'Saves the design system edited by hand ("Modifier la charte", KO-705): the whole list of colours (name, #rrggbb value, usage; renaming a colour means renaming it in the components too), the two typefaces (titles and text: a free font, its fallback, weight, size in px per support, line height) and the components (name, role, the colour names they use, their states, and optionally how they are drawn: fill and text colour by name, text size and weight, radius, height, inline padding in px). Give everything as design.system gives it, changed where you want. It writes the next revision of design/system.yaml (revision n+1), accepted by you; a system the client had validated, or had with her, goes back to accepted and is to send to her again (design.sendSystem). baseRevision is the revision you read: if it was saved since, nothing is written. An edit that changes nothing is refused, and so is any edit while the Design is frozen for its version (KO-711).',
  permission: "design.write",
  effect: "write",
  input: UpdateSystemInput,
  output: z.object({
    system: SystemOut,
    /** The client had validated it, or had it to validate: it is to send to her again. */
    backToClient: z.boolean(),
  }),
  async run({ input, ctx }) {
    await refuseClient(ctx);
    if (ctx.actor.kind === "system") {
      throw new Forbidden({ message: "Editing the design system is done by a person." });
    }
    await refuseFrozen(ctx);
    const current = await held<DesignSystem>(ctx, SYSTEM_KIND);
    if (!current) throw new NotFound({ key: "design.error.noSystem", message: "No design system" });
    if (current.data.revision !== input.baseRevision) {
      throw new Conflict({
        key: "design.error.systemChanged",
        message: `The design system was saved since: it is at revision ${current.data.revision}.`,
      });
    }
    const edit = editFrom(input);
    const issues = editIssues(edit);
    if (issues.length > 0) {
      throw new Invalid({
        key: "design.error.editInvalid",
        message: `The edit does not hold: ${issues.map((issue) => issue.key.split(".").at(-1)).join(", ")}.`,
      });
    }
    if (unchanged(edit, current.data)) {
      throw new Invalid({
        key: "design.error.unchanged",
        message: "Nothing changed: no revision is written.",
      });
    }
    const system = editedSystem(current.data, edit, {
      by: ctx.actor.userId,
      at: new Date().toISOString(),
    });
    await ctx.spec.write({
      op: "update",
      kind: SYSTEM_KIND,
      key: current.key,
      baseVersion: current.version,
      data: system as unknown as Record<string, unknown>,
    });
    return {
      system: await systemOut(ctx, system),
      backToClient: current.data.state === "validated" || current.data.sent !== undefined,
    };
  },
  log: ({ output }) => message("design.log.systemUpdated", { revision: output.system.revision }),
});
