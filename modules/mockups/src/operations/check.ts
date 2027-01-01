import { defineOperation, NotFound, z } from "@koklo/kit";
import type { StoredCheck } from "../domain/save.ts";
import { SUPPORT_IDS } from "../domain/screens.ts";
import { mockupAt, VersionId } from "../domain/stored.ts";
import { refuseClient } from "./screens.ts";

const SCREEN_ID = /^S-\d{2,4}$/;

/** A line of Koklo's check as it is stored with a revision (KO-803). */
export const CheckLineOut = z.object({
  /** `charte` (or `nocharte`), `criteria:F-007` per feature, `texts`, `states`. */
  id: z.string(),
  status: z.enum(["passed", "warning"]),
  /** The line in English. */
  detail: z.string().optional(),
  /** How many of the line's things are there: criteria, texts, states. */
  count: z.object({ done: z.number().int(), total: z.number().int() }).optional(),
  /** What the line names: a colour or a font outside the charte and where, a missing criterion, text or state. */
  items: z
    .array(
      z.object({
        value: z.string(),
        kind: z.enum(["color", "font", "criterion", "text", "message", "state"]).optional(),
        support: z.enum(SUPPORT_IDS).optional(),
        where: z.string().optional(),
      }),
    )
    .optional(),
});

export const CheckOut = z.object({
  screen: z.string(),
  /** The revision read: the current one. */
  revision: z.number().int(),
  /** The stored check; null for a revision written before Koklo checked mockups. */
  check: z.object({ lines: z.array(CheckLineOut) }).nullable(),
});
export type CheckRead = z.infer<typeof CheckOut>;

/** A stored check as the operations give it. */
export function checkOut(check: StoredCheck | undefined): CheckRead["check"] {
  if (!check) return null;
  return {
    lines: check.lines.map((line) => ({
      id: line.id,
      status: line.status,
      ...(line.detail !== undefined ? { detail: line.detail } : {}),
      ...(line.count ? { count: { done: line.count.done, total: line.count.total } } : {}),
      ...(line.items ? { items: line.items.map((item) => ({ ...item })) } : {}),
    })),
  };
}

export const readCheck = defineOperation({
  id: "mockups.check",
  summary:
    "Reads Koklo's check of a screen's mockup (KO-803), computed when the revision was saved and stored with it: one line per rule, `passed` or `warning` (a warning never blocks sending the screen to the client). `charte`: every colour is one of the charte's or derived from one (lighter, darker, see-through, a grey) and every font a charte font or its fallback; a warning lists each colour (#rrggbb) or font with the CSS selector that uses it and the support. `nocharte`: the Design has no charte to compare with. `criteria:F-007`, one per feature of the screen: each acceptance criterion has an element marked data-criterion=\"F-007.2\" (its position in the feature), with the count and the missing ones. `texts` (when the sheet says its exact texts): the missing texts. `states` (when the sheet lists states to code): the states not drawn with data-state (`message` for a message the screen shows). Whether a text is cut or overlaps another is measured by the browser that renders the mockup, not stored. `versionId` (0.2.0) reads the mockup that version holds (KO-810). `revision` defaults to the current one; earlier revisions are in the spec's history. `check` is null for a revision saved before the check existed. The agency's: the client is refused.",
  permission: "design.read",
  effect: "read",
  input: z.object({
    projectId: z.uuid(),
    screenId: z.string().trim().toUpperCase().regex(SCREEN_ID),
    /** The revision whose check to read; left out, the current one (the only one the spec holds outside its history). */
    revision: z.number().int().min(1).optional(),
    /** The version whose mockup to read (`0.2.0`, KO-810); left out, the screen's own. */
    versionId: VersionId.optional(),
  }),
  output: CheckOut,
  async run({ input, ctx }) {
    await refuseClient(ctx);
    const data = (await mockupAt(ctx, input.screenId, input.versionId)).data;
    if (!data) {
      throw new NotFound({
        key: "mockups.error.notDrawn",
        params: { id: input.screenId },
        message: `${input.screenId} is not drawn yet.`,
      });
    }
    if (input.revision !== undefined && input.revision !== data.revision) {
      throw new NotFound({
        key: "mockups.error.noRevision",
        params: { id: input.screenId, revision: input.revision, current: data.revision },
        message: `${input.screenId} is at revision ${data.revision}: earlier revisions are in the spec's history.`,
      });
    }
    return {
      screen: input.screenId,
      revision: data.revision,
      check: checkOut(data.check),
    };
  },
});
