import { defineOperation, z } from "@koklo/kit";
import { sanitizeDocument, utf8Bytes } from "../domain/sanitize.ts";
import type { MockupData } from "../domain/save.ts";
import { SUPPORT_IDS } from "../domain/screens.ts";
import { DOCUMENT_KIND, documentKeyOf, MOCKUP_KIND } from "../domain/spec.ts";
import { CheckLineOut, checkOut } from "./check.ts";
import { changeRequestsOf } from "./client.ts";
import { refuseClient } from "./screens.ts";

const SCREEN_ID = /^S-\d{2,4}$/;
const Support = z.enum(SUPPORT_IDS);

export const MockupOut = z.object({
  screen: z.string(),
  /**
   * The changes the client asked on the screen (KO-808, "Demander un changement"), newest first: her words, the revision
   * she read, when, and who (a display name; null for a former member).
   */
  requests: z.array(
    z.object({
      id: z.uuid(),
      revision: z.number().int(),
      text: z.string(),
      at: z.string(),
      author: z.string().nullable(),
    }),
  ),
  /**
   * The client's validation of the current revision (KO-808): when, on which supports, and who (a display name; null
   * for a former member). Null while she has not validated this revision.
   */
  validated: z
    .object({ at: z.string(), supports: z.array(Support), by: z.string().nullable() })
    .nullable(),
  /** The current revision; null while the screen is not drawn. */
  mockup: z
    .object({
      revision: z.number().int(),
      supports: z.array(Support),
      drawnBy: z.object({ kind: z.enum(["agent", "koklo", "person"]), name: z.string() }),
      /** Who sent it: a person (her name, null for a former member) or Koklo; null when the file does not say. */
      pushedBy: z
        .object({ kind: z.enum(["person", "koklo"]), name: z.string().nullable() })
        .nullable(),
      at: z.string(),
      /** The page's address the desktop frame shows (`reserver.salon-lumiere.fr`); null when none was given. */
      address: z.string().nullable(),
      /** What the sanitizer removed from each support's document when the revision was written. */
      removed: z.object({
        phone: z.array(z.string()).optional(),
        desktop: z.array(z.string()).optional(),
        tablet: z.array(z.string()).optional(),
      }),
      /** Koklo's check of the revision (KO-803); null while none was computed. */
      check: z.object({ lines: z.array(CheckLineOut) }).nullable(),
      /** One per support drawn, in order: its HTML as the sanitizer leaves it, or `tooLarge` without it. */
      documents: z.array(
        z.object({
          support: Support,
          state: z.enum(["drawn", "tooLarge"]),
          html: z.string().nullable(),
          bytes: z.number().int(),
        }),
      ),
    })
    .nullable(),
});
export type MockupRead = z.infer<typeof MockupOut>;

export const readMockup = defineOperation({
  id: "mockups.mockup",
  summary:
    "Reads the current mockup of a screen (KO-802), the changes the client asked on it with her words (KO-808) and her validation of the current revision: its revision, the supports drawn (phone, desktop, tablet), who drew it (a local agent by its token's name, Koklo, or a person who retouched it) and who sent it, when, the page's address the desktop's browser frame shows, what the sanitizer removed from each document, Koklo's check when there is one, and the plain HTML document of each support drawn, sanitized (no script, no event attribute, no external URL; the charte's fonts are served by Koklo, the elements carry data-k keys, data-criterion, data-state and data-goto). `mockup` is null while the screen is not drawn. The agency's: the client reads her screens in her project.",
  permission: "design.read",
  effect: "read",
  input: z.object({ projectId: z.uuid(), screenId: z.string().regex(SCREEN_ID) }),
  output: MockupOut,
  async run({ input, ctx }) {
    await refuseClient(ctx);
    const stored = (await ctx.spec.list(MOCKUP_KIND)).find((item) => item.key === input.screenId);
    const requests = await changeRequestsOf(ctx, input.screenId);
    if (!stored) return { screen: input.screenId, requests, validated: null, mockup: null };
    const data = stored.data as unknown as MockupData;
    const validation =
      data.validated && data.validated.revision === data.revision ? data.validated : undefined;
    const keys = new Set(data.supports.map((support) => documentKeyOf(input.screenId, support)));
    const documents = (await ctx.spec.list(DOCUMENT_KIND)).filter((item) => keys.has(item.key));
    const pushed = data.pushedBy;
    const people = [
      ...(pushed && pushed !== "koklo" ? [pushed] : []),
      ...(validation ? [validation.by] : []),
    ];
    const names = people.length > 0 ? await ctx.people.names(people) : new Map<string, string>();
    return {
      screen: input.screenId,
      requests,
      validated: validation
        ? {
            at: validation.at,
            supports: SUPPORT_IDS.filter((id) => validation.supports.includes(id)),
            by: names.get(validation.by) ?? null,
          }
        : null,
      mockup: {
        revision: data.revision,
        supports: SUPPORT_IDS.filter((id) => data.supports.includes(id)),
        drawnBy: data.drawnBy,
        pushedBy: !pushed
          ? null
          : pushed === "koklo"
            ? { kind: "koklo" as const, name: null }
            : { kind: "person" as const, name: names.get(pushed) ?? null },
        at: data.at,
        address: data.address ?? null,
        removed: Object.fromEntries(
          Object.entries(data.removed ?? {}).map(([support, list]) => [support, [...(list ?? [])]]),
        ),
        check: checkOut(data.check),
        documents: SUPPORT_IDS.filter((id) => data.supports.includes(id)).flatMap((support) => {
          const held = documents.find(
            (item) => item.key === documentKeyOf(input.screenId, support),
          );
          if (!held) return [];
          const html = String(held.data.html ?? "");
          // Cleaned again on the way out: a document pushed through git was read as it is.
          const clean = sanitizeDocument(html);
          return [
            clean.ok
              ? { support, state: "drawn" as const, html: clean.html, bytes: utf8Bytes(html) }
              : { support, state: "tooLarge" as const, html: null, bytes: clean.bytes },
          ];
        }),
      },
    };
  },
});
