import { defineOperation, z } from "@koklo/kit";
import { sanitizeDocument, utf8Bytes } from "../domain/sanitize.ts";
import { SUPPORT_IDS } from "../domain/screens.ts";
import { DOCUMENT_KIND, MOCKUP_KIND } from "../domain/spec.ts";
import { mockupAt, VersionId } from "../domain/stored.ts";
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
      /**
       * The later version it is drawn for (KO-810: the screen changed once its own version was locked); null: the
       * screen's own version.
       */
      versionId: z.string().nullable(),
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
    "Reads the current mockup of a screen (KO-802), the changes the client asked on it with her words (KO-808) and her validation of the current revision: its revision, the supports drawn (phone, desktop, tablet), who drew it (a local agent by its token's name, Koklo, or a person who retouched it) and who sent it, when, the page's address the desktop's browser frame shows, what the sanitizer removed from each document, Koklo's check when there is one, and the plain HTML document of each support drawn, sanitized (no script, no event attribute, no external URL; the charte's fonts are served by Koklo, the elements carry data-k keys, data-criterion, data-state and data-goto). `mockup` is null while the screen is not drawn. A mockup follows its screen's versions (KO-810): `versionId` (0.2.0) reads the mockup that version holds, the one drawn for it or for the highest version below (a screen changed once its own version was signed or its Design frozen), else the screen's own; left out, the screen's own; `mockup.versionId` says which. The agency's: the client reads her screens in her project.",
  permission: "design.read",
  effect: "read",
  input: z.object({
    projectId: z.uuid(),
    screenId: z.string().regex(SCREEN_ID),
    /** The version whose mockup to read (`0.2.0`, KO-810); left out, the screen's own. */
    versionId: VersionId.optional(),
  }),
  output: MockupOut,
  async run({ input, ctx }) {
    await refuseClient(ctx);
    const stored = await mockupAt(ctx, input.screenId, input.versionId);
    const requests = await changeRequestsOf(ctx, input.screenId);
    const data = stored.data;
    if (!data) return { screen: input.screenId, requests, validated: null, mockup: null };
    const validation =
      data.validated && data.validated.revision === data.revision ? data.validated : undefined;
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
        versionId: stored.evolution,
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
          const held = stored.documents.get(support);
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

/** One side of a screen's mockup in the Changes tab: its main support's document at a version. */
const CompareSide = z.object({
  /** The later version it was drawn for; null: the screen's own mockup. */
  versionId: z.string().nullable(),
  revision: z.number().int(),
  support: Support,
  /** Its HTML, sanitized; null when it is too large to show. */
  html: z.string().nullable(),
  address: z.string().nullable(),
});

export const compareMockups = defineOperation({
  id: "mockups.compare",
  summary:
    "Compares screens' mockups between two versions (KO-810, the before and after of the Versions app's Changes tab, read by design.diff): for each screen asked (`screenIds`), the mockup each version holds (the one drawn for it or for the highest version below, else the screen's own; see mockups.mockup with versionId), on its main support (the first support kept that it draws), its revision and its sanitized HTML, null on a side where it is not drawn, and whether the two differ. The agency's.",
  permission: "design.read",
  effect: "read",
  input: z.object({
    projectId: z.uuid(),
    from: VersionId,
    to: VersionId,
    screenIds: z.array(z.string().regex(SCREEN_ID)).max(500),
  }),
  output: z.object({
    screens: z.array(
      z.object({
        screen: z.string(),
        changed: z.boolean(),
        before: CompareSide.nullable(),
        after: CompareSide.nullable(),
      }),
    ),
  }),
  async run({ input, ctx }) {
    await refuseClient(ctx);
    const [mockups, documents, kept] = await Promise.all([
      ctx.spec.list(MOCKUP_KIND),
      ctx.spec.list(DOCUMENT_KIND),
      ctx
        .call<{ supports: { id: (typeof SUPPORT_IDS)[number]; priority: string }[] }>(
          "design.supports",
          { projectId: input.projectId },
        )
        .then((read) => {
          const order = ["first", "then"];
          return read.supports
            .filter((support) => order.includes(support.priority))
            .sort((a, b) => order.indexOf(a.priority) - order.indexOf(b.priority))
            .map((support) => support.id);
        })
        .catch(() => [] as (typeof SUPPORT_IDS)[number][]),
    ]);
    const spec = { mockups, documents };
    const sideOf = async (screen: string, version: string) => {
      const held = await mockupAt(ctx, screen, version, spec);
      if (!held.data) return null;
      const drawn = held.data.supports;
      const support =
        kept.find((id) => drawn.includes(id)) ?? SUPPORT_IDS.find((id) => drawn.includes(id));
      if (!support) return null;
      const clean = sanitizeDocument(String(held.documents.get(support)?.data.html ?? ""));
      return {
        key: held.item?.key ?? "",
        side: {
          versionId: held.evolution,
          revision: held.data.revision,
          support,
          html: clean.ok ? clean.html : null,
          address: held.data.address ?? null,
        },
      };
    };
    const screens = await Promise.all(
      [...new Set(input.screenIds)].map(async (screen) => {
        const [before, after] = await Promise.all([
          sideOf(screen, input.from),
          sideOf(screen, input.to),
        ]);
        return {
          screen,
          changed:
            before?.key !== after?.key || before?.side.revision !== after?.side.revision,
          before: before?.side ?? null,
          after: after?.side ?? null,
        };
      }),
    );
    return { screens };
  },
});
