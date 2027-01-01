/**
 * A screen's mockup (sprint 8, KO-801, KO-802): `design/mockups/S-05.yaml` describes the current revision of the screen's
 * mockup, and one plain HTML document per support drawn sits beside it (`design/mockups/S-05/phone.html`,
 * `desktop.html`, `tablet.html`). Both are elements of the spec: the yaml is the kind `mockups.mockup`, each document
 * the kind `mockups.document`, written together by the Mockups module in one spec transaction. The format is
 * `spec_version: 5` (format 4 plus these files: nothing moves). The guide is `docs/guides/mockup-format.md`.
 */
import { z } from "zod";
import {
  DESIGN_SCREEN_ID,
  DESIGN_SUPPORTS,
  type DesignSupportId,
  emitYaml,
  readYaml,
} from "./design.ts";

/** Who drew a revision: a local agent (named after its token), Koklo, or a person who retouched it. */
export const MOCKUP_DRAWERS = ["agent", "koklo", "person"] as const;
export type MockupDrawer = (typeof MOCKUP_DRAWERS)[number];

/** The most a support's document may weigh, in bytes of UTF-8 (512 KB): above, it is refused. */
export const MOCKUP_DOCUMENT_MAX_BYTES = 512 * 1024;

/** The size of a text in bytes of UTF-8. */
export const utf8Bytes = (text: string): number => new TextEncoder().encode(text).length;

/** A version a mockup's change is drawn for, without its `v` (`0.2.0`). */
const MockupVersion = z.string().regex(/^\d{1,4}\.\d{1,4}\.\d{1,4}$/);

/** The key of a screen's mockup: `S-05`, or `v0.2.0/S-14` for its change drawn for a later version (KO-810). */
export const mockupKeyOf = (screen: string, evolution?: string | null): string =>
  evolution ? `v${evolution}/${screen}` : screen;

const supportList = z
  .array(z.enum(DESIGN_SUPPORTS))
  .min(1)
  .max(DESIGN_SUPPORTS.length)
  .refine((ids) => new Set(ids).size === ids.length, "a support is listed twice");

/** What the sanitizer removed from each support's document when the revision was written (`script`, `onclick`…). */
const Removed = z.strictObject({
  phone: z.array(z.string().min(1).max(200)).max(200).optional(),
  desktop: z.array(z.string().min(1).max(200)).max(200).optional(),
  tablet: z.array(z.string().min(1).max(200)).max(200).optional(),
});

/**
 * What a line of the check names (KO-803): a colour or a font outside the charte and where it is used (a CSS selector,
 * on a support), a criterion without its element (`F-007.4`), a text of the sheet not found, a state not drawn.
 */
const CheckItem = z.strictObject({
  value: z.string().min(1).max(300),
  /** `color`, `font` (the charte), `message` or `state` (the states to code). */
  kind: z.enum(["color", "font", "criterion", "text", "message", "state"]).optional(),
  support: z.enum(DESIGN_SUPPORTS).optional(),
  /** Where it is used: a CSS selector (`.cta`, `[data-k="title"]`). */
  where: z.string().min(1).max(300).optional(),
});

/**
 * Koklo's check of the revision (KO-803): one line per rule (`charte`, `criteria:F-007` per feature, `texts`, `states`),
 * passed or a warning, with what it names, a count (`3` criteria of `4`) and its detail in English for the agents.
 */
const Check = z.strictObject({
  lines: z
    .array(
      z.strictObject({
        id: z.string().min(1).max(80),
        status: z.enum(["passed", "warning"]),
        detail: z.string().max(1000).optional(),
        count: z
          .strictObject({
            done: z.number().int().min(0).max(10_000),
            total: z.number().int().min(0).max(10_000),
          })
          .optional(),
        items: z.array(CheckItem).max(50).optional(),
      }),
    )
    .max(50),
});
export type MockupCheck = z.infer<typeof Check>;

/** `design/mockups/S-05.yaml`: the current revision of a screen's mockup. */
export const MockupSchema = z.strictObject({
  /** The screen it draws (`S-05`): the file's name. */
  screen: z.string().regex(DESIGN_SCREEN_ID),
  /**
   * The later version this mockup is drawn for (`0.2.0`, KO-810, ADR 0003): a screen's mockup is of its screen's own
   * version, and its change for a later version (the Design frozen or the version signed) is a mockup of its own, in
   * that version's folder (`design/mockups/v0.2.0/S-14.yaml`). Left out: the screen's own version.
   */
  evolution: MockupVersion.optional(),
  /** 1 for the first drawing, then one more for every push, drawing by Koklo or retouch. */
  revision: z.number().int().min(1).max(100_000),
  /** The supports drawn in this revision, each once, in the boards' order: one document each. */
  supports: supportList,
  drawnBy: z.strictObject({
    kind: z.enum(MOCKUP_DRAWERS),
    /** "Claude Code · poste de Léa", "Koklo", a person's display name when she retouched it. */
    name: z.string().trim().min(1).max(120),
  }),
  /** Who sent the revision to Koklo: a person's id (the one whose token pushed it, or who retouched it), or `koklo`. */
  pushedBy: z.string().min(1).max(80).optional(),
  /** When this revision was written. */
  at: z.iso.datetime({ offset: true }),
  /**
   * The page's address as a browser bar shows it, without its scheme (`reserver.salon-lumiere.fr/coordonnees`): the
   * desktop frame writes it. Left out, the frame shows none.
   */
  address: z
    .string()
    .trim()
    .min(1)
    .max(200)
    .regex(/^[^\s:/]+(?:\/\S*)?$/, "an address without its scheme")
    .optional(),
  /** What the sanitizer removed, per support; left out when it removed nothing. */
  removed: Removed.optional(),
  /** Koklo's check (KO-803); left out while none was computed. */
  check: Check.optional(),
  /**
   * The client's last validation of the screen (KO-808, "Valider l'écran"): who (a person's id), when, the revision she
   * validated and the supports she saw it on. It stays when a later revision is written: the screen is validated only
   * while `revision` is the current one; the spec's history keeps every validation.
   */
  validated: z
    .strictObject({
      by: z.string().min(1).max(80),
      at: z.iso.datetime({ offset: true }),
      revision: z.number().int().min(1).max(100_000),
      supports: supportList,
    })
    .optional(),
});
export type Mockup = z.infer<typeof MockupSchema>;

/** The file of a screen's mockup, by its key (`S-05`, `v0.2.0/S-14`). */
export const mockupPathOf = (key: string): string => `design/mockups/${key}.yaml`;

/** The files the mockup kind reads: `design/mockups/S-05.yaml`, and `design/mockups/v0.2.0/S-14.yaml` (KO-810). */
export const MOCKUP_FILE = /^design\/mockups\/(?:v\d{1,4}\.\d{1,4}\.\d{1,4}\/)?S-\d{2,4}\.yaml$/;

export const emitMockup = (mockup: Mockup): string => emitYaml(MockupSchema.parse(mockup));
export const parseMockup = (path: string, content: string) => readYaml(MockupSchema, path, content);

/** `design/mockups/S-05/phone.html`: the document of one support, as the sanitizer left it. */
export const MockupDocumentSchema = z.strictObject({
  screen: z.string().regex(DESIGN_SCREEN_ID),
  /** The later version its mockup is drawn for (KO-810): the folder it sits in. Left out: the screen's own version. */
  evolution: MockupVersion.optional(),
  support: z.enum(DESIGN_SUPPORTS),
  html: z
    .string()
    .min(1)
    .refine((html) => utf8Bytes(html) <= MOCKUP_DOCUMENT_MAX_BYTES, "the document is above 512 KB"),
});
export type MockupDocument = z.infer<typeof MockupDocumentSchema>;

/** A document's key: `S-05/phone`, or `v0.2.0/S-14/phone` for a mockup drawn for a later version (KO-810). */
export const mockupDocumentKeyOf = (
  screen: string,
  support: DesignSupportId,
  evolution?: string | null,
): string => `${mockupKeyOf(screen, evolution)}/${support}`;

export const mockupDocumentPathOf = (key: string): string => `design/mockups/${key}.html`;

/** The files the document kind reads: `design/mockups/S-05/phone.html`, `design/mockups/v0.2.0/S-14/phone.html`. */
export const MOCKUP_DOCUMENT_FILE =
  /^design\/mockups\/(?:v(\d{1,4}\.\d{1,4}\.\d{1,4})\/)?(S-\d{2,4})\/(phone|desktop|tablet)\.html$/;

/** A document is its HTML, as it is: the screen and the support are its path. */
export const emitMockupDocument = (document: MockupDocument): string =>
  MockupDocumentSchema.parse(document).html;

export function parseMockupDocument(
  path: string,
  content: string,
):
  | { readonly ok: true; readonly key: string; readonly value: MockupDocument }
  | { readonly ok: false; readonly message: string } {
  const match = MOCKUP_DOCUMENT_FILE.exec(path);
  if (!match) return { ok: false, message: `${path}: not a mockup document` };
  const parsed = MockupDocumentSchema.safeParse({
    screen: match[2],
    ...(match[1] ? { evolution: match[1] } : {}),
    support: match[3],
    html: content,
  });
  if (!parsed.success) {
    return { ok: false, message: `${path}: ${parsed.error.issues[0]?.message ?? "invalid"}` };
  }
  return {
    ok: true,
    key: mockupDocumentKeyOf(parsed.data.screen, parsed.data.support, parsed.data.evolution),
    value: parsed.data,
  };
}
