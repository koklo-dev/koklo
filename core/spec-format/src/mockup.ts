/**
 * A screen's mockup (sprint 8, KO-801): `design/mockups/S-05.yaml`, next to the screen it draws. KO-801 only opens the
 * Mockups app, so this is the least the kind needs to exist: which screen, its revision, the supports drawn, who drew
 * it and when. The format proper (the html document per support `design/mockups/S-05/<support>.html`, the check's
 * result, `pushed_by`, `planned_for`, `spec_version: 5` and its migration) is KO-802's and extends this schema.
 */
import { z } from "zod";
import { DESIGN_SCREEN_ID, DESIGN_SUPPORTS, emitYaml, readYaml } from "./design.ts";

/** Who drew a revision: a local agent (named after its token), Koklo, or a person who retouched it. */
export const MOCKUP_DRAWERS = ["agent", "koklo", "person"] as const;
export type MockupDrawer = (typeof MOCKUP_DRAWERS)[number];

/** `design/mockups/S-05.yaml`: the current revision of a screen's mockup. */
export const MockupSchema = z.strictObject({
  /** The screen it draws (`S-05`): the file's name. */
  screen: z.string().regex(DESIGN_SCREEN_ID),
  /** 1 for the first drawing, then one more for every push, drawing by Koklo or retouch. */
  revision: z.number().int().min(1).max(100_000),
  /** The supports drawn in this revision, each once, in the boards' order. */
  supports: z
    .array(z.enum(DESIGN_SUPPORTS))
    .min(1)
    .max(DESIGN_SUPPORTS.length)
    .refine((ids) => new Set(ids).size === ids.length, "a support is listed twice"),
  drawnBy: z.strictObject({
    kind: z.enum(MOCKUP_DRAWERS),
    /** "Claude Code · poste de Léa", "Koklo", a person's display name when she retouched it. */
    name: z.string().trim().min(1).max(120),
  }),
  /** When this revision was written. */
  at: z.iso.datetime({ offset: true }),
});
export type Mockup = z.infer<typeof MockupSchema>;

/** The file of a screen's mockup. */
export const mockupPathOf = (screen: string): string => `design/mockups/${screen}.yaml`;

/** The files the mockup kind reads: `design/mockups/S-05.yaml` (the html documents are KO-802's). */
export const MOCKUP_FILE = /^design\/mockups\/S-\d{2,4}\.yaml$/;

export const emitMockup = (mockup: Mockup): string => emitYaml(MockupSchema.parse(mockup));
export const parseMockup = (path: string, content: string) => readYaml(MockupSchema, path, content);
