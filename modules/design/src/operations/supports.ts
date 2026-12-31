import { defineOperation, Invalid, z } from "@koklo/kit";
import {
  SUPPORT_IDS,
  SUPPORT_PRIORITIES,
  SUPPORTS_KIND,
  type Support,
  sameSupports,
  supportsAfter,
} from "../domain/spec.ts";
import { message } from "../messages.ts";
import { refuseFrozen } from "./frozen.ts";
import { held } from "./held.ts";
import { refuseClient, SupportOut } from "./read.ts";

export const SetSupportsInput = z.object({
  projectId: z.uuid(),
  supports: z
    .array(
      z.object({
        id: z.enum(SUPPORT_IDS),
        priority: z
          .enum(SUPPORT_PRIORITIES)
          .describe("first: drawn first; then: drawn next; excluded: not in the version."),
        clientValidates: z
          .boolean()
          .describe("The client validates every screen on it (always false for an excluded one)."),
        width: z
          .number()
          .int()
          .min(240)
          .max(3840)
          .optional()
          .describe("The width it is drawn at, in px; kept (or 390, 1440, 768) when left out."),
      }),
    )
    .min(1)
    .max(SUPPORT_IDS.length)
    .refine(
      (supports) => new Set(supports.map((support) => support.id)).size === supports.length,
      "a support is named twice",
    ),
});

export const setSupports = defineOperation({
  id: "design.setSupports",
  summary:
    "Sets the supports the screens are drawn and validated on (design/supports.yaml, KO-706): for each support named (phone, desktop, tablet), its priority (first, then, or excluded from the version), whether the client validates every screen on it, and optionally its width in px. The supports not named stay as they are. Only one support comes first: setting one first puts the previous first one next; when none is first any more, the first one kept becomes first. The client validates on no excluded support. Refused when no support would be kept, when nothing changes, and while the Design is frozen for its version (KO-711). Gives the supports in order.",
  permission: "design.write",
  effect: "write",
  input: SetSupportsInput,
  output: z.object({ supports: z.array(SupportOut) }),
  async run({ input, ctx }) {
    await refuseClient(ctx);
    await refuseFrozen(ctx);
    const current = await held<{ supports: Support[] }>(ctx, SUPPORTS_KIND);
    const before = current?.data.supports ?? [];
    const supports = supportsAfter(before, input.supports);
    if (!supports) {
      throw new Invalid({
        key: "design.error.supportsNoneKept",
        message: "The screens need at least one support that is not excluded.",
      });
    }
    if (current && sameSupports(supports, before)) {
      throw new Invalid({
        key: "design.error.supportsUnchanged",
        message: "Nothing changed: the supports are already so.",
      });
    }
    const data = { supports } as unknown as Record<string, unknown>;
    await ctx.spec.write(
      current
        ? {
            op: "update",
            kind: SUPPORTS_KIND,
            key: current.key,
            baseVersion: current.version,
            data,
          }
        : { op: "create", kind: SUPPORTS_KIND, data },
    );
    return { supports };
  },
  log: () => message("design.log.supportsSet", {}),
});
